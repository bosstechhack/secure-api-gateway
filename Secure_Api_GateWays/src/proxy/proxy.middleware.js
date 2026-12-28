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

// Answers from Redis when possible. Otherwise it leaves req.cacheKey for sendWhole() to fill.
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

// An outside service must not see the user's token, cookies or IP, so only these headers go to it.
const OUTSIDE_HEADERS = ["host", "connection", "accept", "content-type", "x-request-id"];

function removePrivateHeaders(proxyReq, req) {
    for (const name of proxyReq.getHeaderNames()) {
        if (!OUTSIDE_HEADERS.includes(name)) proxyReq.removeHeader(name);
    }
    proxyReq.setHeader("x-request-id", req.requestId);
}

// Without this, a frozen service keeps the client waiting forever. The limit covers connecting,
// waiting and reading the answer. sendStream() restarts the timer each time a piece arrives.
function startTimeout(proxyReq, req, timeoutMs) {
    req.proxyTimer = setTimeout(() => {
        req.proxyTimedOut = true;
        proxyReq.destroy(new Error(`The service was too slow (limit ${timeoutMs}ms)`));
    }, timeoutMs);
    proxyReq.once("close", () => clearTimeout(req.proxyTimer));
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
    // Once part of a stream is sent, the status can no longer change. Then the last function runs
    // and cuts the connection, so the client can tell that the answer is incomplete.
    errorMiddleware(failure, req, res, () => res.destroy());
}

// These describe one connection, not the response, so they are not passed on.
const CONNECTION_HEADERS = ["connection", "keep-alive", "transfer-encoding", "trailer"];

function copyStatusAndHeaders(proxyRes, res) {
    res.statusCode = proxyRes.statusCode;
    for (const [name, value] of Object.entries(proxyRes.headers)) {
        if (!CONNECTION_HEADERS.includes(name)) res.setHeader(name, value);
    }
}

// The service answered, but with an error such as "model not found". That is our problem, not the
// client's: passing on a 401 for a wrong API key would look like the user's login had failed.
async function sendServiceError(proxyRes, req, res) {
    let reason = "";
    try {
        for await (const chunk of proxyRes) reason += chunk;
    } catch {
        return; // the connection broke, and the "error" listener has already answered
    }
    sendProxyError(new Error(`The service answered ${proxyRes.statusCode}: ${reason.slice(0, 500)}`), req, res);
}

// Sends each piece as soon as it arrives. pipe() also slows the service down when the client
// reads slowly, so a long answer never piles up in memory.
function sendStream(proxyRes, req, res) {
    if (proxyRes.statusCode !== 200) return sendServiceError(proxyRes, req, res);

    res.setHeader("content-type", "text/event-stream");
    res.setHeader("cache-control", "no-cache");
    res.flushHeaders(); // the client learns at once that the answer has started
    proxyRes.on("data", () => req.proxyTimer.refresh());
    proxyRes.pipe(res);
}

// Nothing is sent to the client until the whole response has arrived. If the service
// dies halfway, the client gets a clean 502/504 instead of a 200 with a broken body.
function sendWhole(proxyRes, req, res, route) {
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
        copyStatusAndHeaders(proxyRes, res);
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
                if (!route.internal) removePrivateHeaders(proxyReq, req);
                if (route.apiKey) proxyReq.setHeader("authorization", `Bearer ${route.apiKey}`);
                // Ask for plain text: it can be cached as text, and compression would delay a stream.
                proxyReq.setHeader("accept-encoding", "identity");
                forwardParsedBody(proxyReq, req);
            },
            proxyRes: (proxyRes, req, res) => {
                // Keep this listener here: the proxy library adds its own right after this function
                // and closes the client connection in it, so the error has to be answered first.
                proxyRes.on("error", (error) => sendProxyError(error, req, res));
                if (route.stream) sendStream(proxyRes, req, res);
                else sendWhole(proxyRes, req, res, route);
            },
            error: (error, req, res) => sendProxyError(error, req, res),
        },
    });
}

function registerProxy(app) {
    for (const route of routes) {
        if (!route.target) continue;

        const steps = [
            authenticate,
            authorize(...route.roles),
            // The body is read after the login check, so strangers cannot make us read big bodies.
            // Every body is treated as JSON; otherwise another content type would skip the limit.
            express.json({ limit: route.bodyLimit, type: () => true }),
            ...(route.prepare || []),
            useCache(route),
        ];
        if (route.internal) steps.push(addIdentity);
        steps.push(forwardTo(route));

        app[route.method.toLowerCase()](route.path, ...steps);
    }
}

module.exports = registerProxy;
