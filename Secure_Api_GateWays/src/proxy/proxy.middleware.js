// const { createProxyMiddleware } = require("http-proxy-middleware");
// const routes = require("./routes.config");

// function registerProxy(app) {
//     for (const [path, config] of Object.entries(routes)) {
//         app.use(
//             path,
//             createProxyMiddleware({
//                 target: config.target,
//                 changeOrigin: true,
//             })
//         );
//     }
// }

// module.exports = registerProxy;
const cacheService = require("../services/cache.service");
const { createProxyMiddleware, responseInterceptor, } = require("http-proxy-middleware");
const routes = require("./routes.config");

function registerProxy(app) {

    Object.entries(routes).forEach(([path, config]) => {
        // Cache Check

        app.use(path, async (req, res, next) => {

            if (!config.cache || req.method !== "GET") {
                return next();
            }

            const cacheKey = `cache:${req.originalUrl}`;

            const cachedResponse = await cacheService.get(cacheKey);

            if (cachedResponse) {

                console.log("✅ Cache Hit");

                return res.json(JSON.parse(cachedResponse));

            }

            console.log("❌ Cache Miss");

            next();

        });

        app.use(
            path,

            createProxyMiddleware({
                target: config.target,
                changeOrigin: true,
                pathRewrite: () => config.rewrite,

                selfHandleResponse: true,

                on: {
                    proxyRes: responseInterceptor(
                        async (responseBuffer, proxyRes, req, res) => {

                            if (config.cache && req.method === "GET") {

                                const cacheKey = `cache:${req.originalUrl}`;

                                await cacheService.set(
                                    cacheKey,
                                    responseBuffer.toString("utf8"),
                                    config.cacheTTL
                                );

                                console.log("💾 Response Cached");
                            }

                            return responseBuffer;
                        }
                    ),
                },
            })
        );

    });

}

module.exports = registerProxy;