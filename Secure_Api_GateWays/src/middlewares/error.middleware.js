const logger = require("../utils/logger");
const AppError = require("../utils/AppError");

function publicMessage(err, statusCode) {
    // The JSON parser quotes part of the body in its message, which could be a password.
    if (err.type === "entity.parse.failed") return "Request body is not valid JSON";
    // AppError messages are written by us for the client; any other 5xx message may leak internals.
    if (statusCode < 500 || err instanceof AppError) return err.message;
    return "Internal Server Error";
}

function errorMiddleware(err, req, res, next) {
    const statusCode = Number(err.statusCode) || 500;

    // The client never sees the details of a 5xx, so the real reason has to be logged here.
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
        message: publicMessage(err, statusCode),
        requestId: req.requestId,
    });
}

module.exports = errorMiddleware;
