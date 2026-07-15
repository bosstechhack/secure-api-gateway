const logger = require("../utils/logger");

function loggerMiddleware(req, res, next) {

    const start = Date.now();

    res.on("finish", () => {

        const duration = Date.now() - start;

        logger.info(
            `[${req.requestId}] ${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms IP:${req.ip}`
        );

    });

    next();
}

module.exports = loggerMiddleware;