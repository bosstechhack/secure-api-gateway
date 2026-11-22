function errorMiddleware(err, req, res, next) {
    if (res.headersSent) return next(err);
    const statusCode = Number(err.statusCode) || 500;
    res.status(statusCode).json({
        success: false,
        message: statusCode < 500 ? err.message : "Internal Server Error",
        requestId: req.requestId,
    });
}

module.exports = errorMiddleware;
