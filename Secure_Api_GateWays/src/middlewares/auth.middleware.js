const jwt = require("jsonwebtoken");
const config = require("../config/env");
const AppError = require("../utils/AppError");

function authenticate(req, res, next) {

    const authHeader = req.headers.authorization;

    if (!authHeader) {
        return next(new AppError("Access token required", 401));
    }

    if (!authHeader.startsWith("Bearer ")) {
        return next(new AppError("Invalid token format", 401));
    }

    const token = authHeader.split(" ")[1];

    try {

        const decoded = jwt.verify(token, config.jwtSecret);

        req.user = decoded;

        next();

    } catch (error) {
        next(new AppError("Invalid or expired token", 401));
    }
}

module.exports = authenticate;