const logger = require("../utils/logger");

function errorMiddleware(err, req, res, next) {
    const statusCode = Number(err.statusCode) || 500;

    // The client only sees a generic message for 5xx, so the real reason has to be logged here.
    if (statusCode >= 500) {
        logger.error("Request failed", {
            requestId: req.requestId,
            method: req.method,
            path: req.originalUrl,
            statusCode,
            error: err.stack || String(err),
            // fetch() only says "fetch failed"; the useful part (e.g. ECONNREFUSED) is in the cause.
            cause: err.cause && (err.cause.stack || String(err.cause)),
        });
    }

    if (res.headersSent) return next(err);
    res.status(statusCode).json({
        success: false,
        message: statusCode < 500 ? err.message : "Internal Server Error",
        requestId: req.requestId,
    });
}

module.exports = errorMiddleware;
