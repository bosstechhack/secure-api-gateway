const jwt = require("jsonwebtoken");
const config = require("../config/env");

function generateAccessToken(user) {
    return jwt.sign(
        {
            id: user.id,
            email: user.email,
            role: user.role,
        },
        config.jwtSecret,
        {
            expiresIn: config.jwtExpiresIn,
        }
    );
}

function generateRefreshToken(user) {
    return jwt.sign(
        {
            id: user.id,
        },
        config.jwtRefreshSecret,
        {
            expiresIn: config.jwtRefreshExpiresIn,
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