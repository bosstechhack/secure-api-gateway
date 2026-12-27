const cacheService = require("../services/cache.service");
const { createProxyMiddleware } = require("http-proxy-middleware");
const authenticate = require("../middlewares/auth.middleware");
const errorMiddleware = require("../middlewares/error.middleware");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const userServiceClient = require("../services/user-service.client");
const { userServiceTimeoutMs } = require("../config/env");
const routes = require("./routes.config");

function cacheKey(req) {
    return `cache:user:${req.user.id}:${req.originalUrl}`;
}

// Without this, a frozen service keeps the client waiting forever.
// The limit covers the whole exchange: connecting, waiting and reading the response.
function limitDuration(proxyReq, req) {
    const timer = setTimeout(() => {
        req.proxyTimedOut = true;
        proxyReq.destroy(new Error(`No complete response within ${userServiceTimeoutMs}ms`));
    }, userServiceTimeoutMs);
    proxyReq.once("close", () => clearTimeout(timer));
}

// express.json() has already read the request stream, so the body has to be written again.
// Check for undefined, not for an empty object: the client's Content-Length is forwarded
// even for {}, and the service would wait forever for bytes that never arrive.
function forwardParsedBody(proxyReq, req) {
    if (req.body === undefined) return;
    const body = JSON.stringify(req.body);
    proxyReq.removeHeader("transfer-encoding");
    proxyReq.removeHeader("content-encoding"); // express.json() already decompressed it
    proxyReq.setHeader("content-length", Buffer.byteLength(body));
    proxyReq.write(body);
}

// Gives proxy failures the same JSON shape (and logging) as every other gateway error.
function sendProxyError(error, req, res) {
    if (res.destroyed || res.headersSent) return; // client gone, or this failure was already answered
    const failure = req.proxyTimedOut
        ? new AppError("Service took too long to respond", 504, { cause: error })
        : new AppError("Service unavailable", 502, { cause: error });
    errorMiddleware(failure, req, res);
}

// These describe one connection, not the response, so they are not passed on.
const CONNECTION_HEADERS = ["connection", "keep-alive", "transfer-encoding", "trailer"];

// Nothing is sent to the client until the whole response has arrived. If the service
// dies halfway, the client gets a clean 502/504 instead of a 200 with a broken body.
function sendResponse(proxyRes, req, res, config) {
    const chunks = [];
    proxyRes.on("data", (chunk) => chunks.push(chunk));

    // Keep this listener here: the proxy library adds its own right after this function
    // and closes the client connection in it, so the error has to be answered first.
    proxyRes.on("error", (error) => sendProxyError(error, req, res));

    proxyRes.on("end", async () => {
        const body = Buffer.concat(chunks);
        try {
            // The proxy rewrites req.url, so we use the key saved before forwarding.
            if (req.cacheKey && proxyRes.statusCode >= 200 && proxyRes.statusCode < 300) {
                await cacheService.set(req.cacheKey, body.toString("utf8"), config.cacheTTL);
            }
        } catch (error) {
            // The answer itself is fine, so a failed cache write must not turn it into an error.
            logger.warn("Could not cache response", { requestId: req.requestId, error: error.stack });
        }

        res.statusCode = proxyRes.statusCode;
        for (const [name, value] of Object.entries(proxyRes.headers)) {
            if (!CONNECTION_HEADERS.includes(name)) res.setHeader(name, value);
        }
        res.end(body);
    });
}

function registerProxy(app) {
    for (const [path, config] of Object.entries(routes)) {
        app.use(path, authenticate, async (req, res, next) => {
            try {
                if (req.method === "GET" && req.path === "/") {
                    if (req.user.role !== "ADMIN") {
                        const error = new Error("Forbidden");
                        error.statusCode = 403;
                        return next(error);
                    }
                }
                await userServiceClient.attachInvocationIdentity(req);
                if (config.cache && req.method === "GET" && req.path === "/me") {
                    req.cacheKey = cacheKey(req);
                    const cached = await cacheService.get(req.cacheKey);
                    if (cached) {
                        res.set("X-Cache", "HIT").type("application/json").send(cached);
                        return;
                    }
                    res.set("X-Cache", "MISS");
                } else if (req.method !== "GET" && req.path === "/me") {
                    await cacheService.remove(cacheKey(req));
                }
                next();
            } catch (error) {
                next(error);
            }
        });

        app.use(path, createProxyMiddleware({
            target: config.target,
            changeOrigin: true,
            pathRewrite: (requestPath) => `${config.rewrite}${requestPath === "/" ? "" : requestPath}`,
            selfHandleResponse: true,
            on: {
                proxyReq: (proxyReq, req) => {
                    limitDuration(proxyReq, req);
                    // Ask for plain text, because the response is cached as text.
                    proxyReq.setHeader("accept-encoding", "identity");
                    forwardParsedBody(proxyReq, req);
                },
                proxyRes: (proxyRes, req, res) => sendResponse(proxyRes, req, res, config),
                error: (error, req, res) => sendProxyError(error, req, res),
            },
        }));
    }
}

module.exports = registerProxy;
