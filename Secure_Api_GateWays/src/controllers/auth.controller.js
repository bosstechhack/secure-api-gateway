const authService = require("../services/auth.service");
const asyncHandler = require("../utils/asyncHandler");

const register = asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;

    const user = await authService.registerUser({
        name,
        email,
        password,
        requestId: req.requestId,
    });

    return res.status(201).json({
        success: true,
        message: "User registered successfully",
        data: user,
    });


});
const login = asyncHandler(async (req, res) => {

    const { email, password } = req.body;

    const result = await authService.loginUser({
        email,
        password,
        requestId: req.requestId,
    });

    res.status(200).json({
        success: true,
        message: "Login successful",
        data: result,
    });

});

const refresh = asyncHandler(async (req, res) => {

    const { refreshToken } = req.body || {};

    const tokens = await authService.refreshToken(refreshToken, req.requestId);

    res.status(200).json({
        success: true,
        message: "Token refreshed successfully",
        data: tokens,
    });

});
const logout = asyncHandler(async (req, res) => {

    await authService.logout(req.user.id, req.user.sid);

    res.status(200).json({
        success: true,
        message: "Logged out successfully",
    });

});

module.exports = {
    register,
    login,
    refresh,
    logout,
};
