const express = require("express");
const { createProxyMiddleware } = require("http-proxy-middleware");
const authenticate = require("../middlewares/auth.middleware");
const authorize = require("../middlewares/authorize.middleware");
const errorMiddleware = require("../middlewares/error.middleware");
const cacheService = require("../services/cache.service");
const userServiceClient = require("../services/user-service.client");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const routes = require("./routes.config");

function cacheKey(req, path) {
    return `cache:user:${req.user.id}:${path}`;
}

// Answers from Redis when possible. Otherwise it leaves req.cacheKey for sendResponse() to fill.
function useCache(route) {
    return async (req, res, next) => {
        if (route.clearsCache) await cacheService.remove(cacheKey(req, route.clearsCache));

        // A query string could change the answer, so those requests skip the cache.
        const cacheable = route.cacheSeconds && req.method === "GET" && !req.originalUrl.includes("?");
        if (!cacheable) return next();

        const key = cacheKey(req, route.path);
        const cached = await cacheService.get(key);
        if (cached) return res.set("X-Cache", "HIT").type("application/json").send(cached);

        res.set("X-Cache", "MISS");
        req.cacheKey = key;
        next();
    };
}

async function addIdentity(req, res, next) {
    await userServiceClient.attachInvocationIdentity(req);
    next();
}

// Without this, a frozen service keeps the client waiting forever. The limit covers connecting,
// waiting and reading the whole answer.
function startTimeout(proxyReq, req, timeoutMs) {
    const timer = setTimeout(() => {
        req.proxyTimedOut = true;
        proxyReq.destroy(new Error(`The service was too slow (limit ${timeoutMs}ms)`));
    }, timeoutMs);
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
    if (res.destroyed || res.writableEnded) return; // client gone, or this failure was already answered
    const failure = req.proxyTimedOut
        ? new AppError("Service took too long to respond", 504, { cause: error })
        : new AppError("Service unavailable", 502, { cause: error });
    errorMiddleware(failure, req, res);
}

// These describe one connection, not the response, so they are not passed on.
const CONNECTION_HEADERS = ["connection", "keep-alive", "transfer-encoding", "trailer"];

// Nothing is sent to the client until the whole response has arrived. If the service
// dies halfway, the client gets a clean 502/504 instead of a 200 with a broken body.
function sendResponse(proxyRes, req, res, route) {
    const chunks = [];
    proxyRes.on("data", (chunk) => chunks.push(chunk));
    proxyRes.on("end", async () => {
        const body = Buffer.concat(chunks);
        try {
            if (req.cacheKey && proxyRes.statusCode >= 200 && proxyRes.statusCode < 300) {
                await cacheService.set(req.cacheKey, body.toString("utf8"), route.cacheSeconds);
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

function forwardTo(route) {
    return createProxyMiddleware({
        target: route.target,
        changeOrigin: true,
        // Replace the path and keep the query string.
        pathRewrite: (url) => url.replace(/^[^?]*/, route.targetPath),
        selfHandleResponse: true,
        on: {
            proxyReq: (proxyReq, req) => {
                startTimeout(proxyReq, req, route.timeoutMs);
                // Ask for plain text, because the response is cached as text.
                proxyReq.setHeader("accept-encoding", "identity");
                forwardParsedBody(proxyReq, req);
            },
            proxyRes: (proxyRes, req, res) => {
                // Keep this listener here: the proxy library adds its own right after this function
                // and closes the client connection in it, so the error has to be answered first.
                proxyRes.on("error", (error) => sendProxyError(error, req, res));
                sendResponse(proxyRes, req, res, route);
            },
            error: (error, req, res) => sendProxyError(error, req, res),
        },
    });
}

function registerRoutes(app) {
    for (const route of routes) {
        if (route.enabled === false) continue;

        app[route.method.toLowerCase()](
            route.path,
            authenticate,
            authorize(...route.roles),
            // The body is read after the login check, so strangers cannot make us read big bodies.
            // Every body is treated as JSON; otherwise another content type would skip the limit.
            express.json({ limit: route.bodyLimit, type: () => true }),
            ...(route.steps || [useCache(route), addIdentity, forwardTo(route)])
        );
    }
}

module.exports = registerRoutes;
