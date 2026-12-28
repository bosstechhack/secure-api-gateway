class AppError extends Error {
    constructor(message, statusCode, options) {
        super(message, options); // options.cause is logged but never sent to the client
        this.statusCode = statusCode;
    }
}

module.exports = AppError;
