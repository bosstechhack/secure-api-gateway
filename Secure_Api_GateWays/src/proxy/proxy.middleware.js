const cacheService = require("../services/cache.service");
const { createProxyMiddleware, responseInterceptor } = require("http-proxy-middleware");
const authenticate = require("../middlewares/auth.middleware");
const userServiceClient = require("../services/user-service.client");
const { userServiceTimeoutMs } = require("../config/env");
const routes = require("./routes.config");

function cacheKey(req) {
    return `cache:user:${req.user.id}:${req.originalUrl}`;
}

// Without this, a frozen service keeps the client waiting forever.
// The limit covers the whole exchange: connecting, waiting and reading the response.
function limitDuration(proxyReq) {
    const timer = setTimeout(() => {
        const error = new Error(`No complete response within ${userServiceTimeoutMs}ms`);
        error.code = "ETIMEDOUT";
        proxyReq.destroy(error);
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
                    limitDuration(proxyReq);
                    forwardParsedBody(proxyReq, req);
                },
                proxyRes: responseInterceptor(async (responseBuffer, proxyRes, req) => {
                    // The proxy rewrites req.url, so we use the key saved before forwarding.
                    if (req.cacheKey && proxyRes.statusCode >= 200 && proxyRes.statusCode < 300) {
                        await cacheService.set(req.cacheKey, responseBuffer.toString("utf8"), config.cacheTTL);
                    }
                    return responseBuffer;
                }),
            },
        }));
    }
}

module.exports = registerProxy;
