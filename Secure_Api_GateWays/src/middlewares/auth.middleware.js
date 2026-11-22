const jwt = require("jsonwebtoken");
const config = require("../config/env");
const AppError = require("../utils/AppError");
const tokenService = require("../services/token.service");

async function authenticate(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader) return next(new AppError("Access token required", 401));
    if (!authHeader.startsWith("Bearer ")) {
        return next(new AppError("Invalid token format", 401));
    }

    let decoded;
    try {
        decoded = jwt.verify(authHeader.slice("Bearer ".length), config.jwtSecret);
    } catch (error) {
        return next(new AppError("Invalid or expired access token", 401));
    }

    if (!decoded.id || !decoded.sid) {
        return next(new AppError("Invalid or expired access token", 401));
    }

    try {
        const active = await tokenService.isSessionActive(decoded.id, decoded.sid);
        if (!active) return next(new AppError("Session has expired or been revoked", 401));
        req.user = decoded;
        return next();
    } catch (error) {
        return next(error);
    }
}

module.exports = authenticate;
