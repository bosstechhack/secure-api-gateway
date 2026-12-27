const AppError = require("../utils/AppError");
const { randomUUID } = require("node:crypto");
const tokenService = require("./token.service");
const userService = require("./user-service.client");
const {
    generateAccessToken,
    generateRefreshToken,
    verifyRefreshToken,
} = require("../utils/jwt");

async function registerUser({ name, email, password, requestId }) {
    try {
        return await userService.request("internal/users/register", {
            method: "POST",
            body: { name, email, password },
            requestId,
        });
    } catch (error) {
        if (error.statusCode === 409) throw new AppError(error.message, 409);
        throw error;
    }
}

async function loginUser({ email, password, requestId }) {
    let user;
    try {
        user = await userService.request("internal/users/authenticate", {
            method: "POST",
            body: { email, password },
            requestId,
        });
    } catch (error) {
        if (error.statusCode === 401) throw new AppError("Invalid email or password", 401);
        throw error;
    }

    const sessionId = randomUUID();
    const accessToken = generateAccessToken(user, sessionId);
    const refreshToken = generateRefreshToken(user, sessionId);
    await tokenService.storeSession(user.id, sessionId, refreshToken);

    return {
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
        accessToken,
        refreshToken,
    };
}

async function refreshToken(refreshTokenValue, requestId) {
    let decoded;
    try {
        decoded = verifyRefreshToken(refreshTokenValue);
    } catch (error) {
        throw new AppError("Invalid or expired refresh token", 401);
    }
    const storedToken = await tokenService.getRefreshToken(decoded.id);
    if (!decoded.sid || !storedToken || storedToken !== refreshTokenValue) {
        throw new AppError("Invalid refresh token", 401);
    }
    if (!(await tokenService.isSessionActive(decoded.id, decoded.sid))) {
        throw new AppError("Invalid refresh token", 401);
    }

    let user;
    try {
        user = await userService.request(`internal/users/${encodeURIComponent(decoded.id)}`, { requestId });
    } catch (error) {
        if (error.statusCode === 404) throw new AppError("User not found", 404);
        throw error;
    }
    if (!user.is_active) throw new AppError("Account disabled", 403);

    const accessToken = generateAccessToken(user, decoded.sid);
    const newRefreshToken = generateRefreshToken(user, decoded.sid);
    // The checks above only reject bad requests early; this atomic step is what makes the token single-use.
    if (!(await tokenService.rotateRefreshToken(user.id, decoded.sid, refreshTokenValue, newRefreshToken))) {
        throw new AppError("Invalid refresh token", 401);
    }
    return { accessToken, refreshToken: newRefreshToken };
}

async function logout(userId, sessionId) {
    await tokenService.revokeSession(userId, sessionId);
}

module.exports = { registerUser, loginUser, refreshToken, logout };
