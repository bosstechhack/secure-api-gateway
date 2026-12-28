const { randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const config = require("../config/env");

function generateAccessToken(user, sessionId) {
    return jwt.sign(
        {
            id: user.id,
            email: user.email,
            role: user.role,
            sid: sessionId,
        },
        config.jwtSecret,
        {
            expiresIn: config.jwtExpiresIn,
        }
    );
}

function generateRefreshToken(user, sessionId) {
    return jwt.sign(
        {
            id: user.id,
            sid: sessionId,
        },
        config.jwtRefreshSecret,
        {
            // Without a unique ID, two tokens issued in the same second are identical,
            // so the "new" token would equal the old one and stay reusable.
            jwtid: randomUUID(),
            expiresIn: config.refreshTokenExpiresIn,
        }
    );
}
function verifyRefreshToken(token) {
    return jwt.verify(
        token,
        config.jwtRefreshSecret
    );
}

module.exports = {
    generateAccessToken,
    generateRefreshToken,
    verifyRefreshToken,
};
