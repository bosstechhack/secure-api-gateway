const cacheService = require("../services/cache.service");
const { createProxyMiddleware, responseInterceptor } = require("http-proxy-middleware");
const authenticate = require("../middlewares/auth.middleware");
const userServiceClient = require("../services/user-service.client");
const routes = require("./routes.config");

function cacheKey(req) {
    return `cache:user:${req.user.id}:${req.originalUrl}`;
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
                    if (req.body && Object.keys(req.body).length > 0) {
                        const body = JSON.stringify(req.body);
                        proxyReq.removeHeader("content-length");
                        proxyReq.setHeader("content-length", Buffer.byteLength(body));
                        proxyReq.write(body);
                    }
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
