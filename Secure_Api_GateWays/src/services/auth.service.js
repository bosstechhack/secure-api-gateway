const bcrypt = require("bcrypt");
const userRepository = require("../repositories/user.repository");
const AppError = require("../utils/AppError");
const tokenService = require("./token.service");
const {
    generateAccessToken,
    generateRefreshToken,
    verifyRefreshToken,
    
} = require("../utils/jwt");

const SALT_ROUNDS = 12;

async function registerUser({ name, email, password }) {
    // Check if user already exists
    const existingUser = await userRepository.findUserByEmail(email);

    if (existingUser) {
        throw new AppError("Email already registered", 409);
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    // Store user
    const user = await userRepository.createUser({
        name,
        email,
        passwordHash,
    });

    return user;
}
async function loginUser({ email, password }) {

    const user = await userRepository.findUserByEmail(email);

    if (!user) {
        throw new AppError("Invalid email or password", 401);
    }

    if (!user.is_active) {
        throw new AppError("Account is disabled", 403);
    }

    const isPasswordCorrect = await bcrypt.compare(
        password,
        user.password_hash
    );

    if (!isPasswordCorrect) {
        throw new AppError("Invalid email or password", 401);
    }
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);
    await tokenService.storeRefreshToken(
    user.id,
    refreshToken
);

    return {
        user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
        },
        accessToken,
        refreshToken,

    };
}
async function refreshToken(refreshToken) {

    // Verify refresh JWT
    const decoded = verifyRefreshToken(refreshToken);

    // Check Redis
    const storedToken = await tokenService.getRefreshToken(decoded.id);

    if (!storedToken || storedToken !== refreshToken) {
        throw new AppError("Invalid refresh token", 401);
    }

    // Get latest user
    const user = await userRepository.findUserById(decoded.id);

    if (!user) {
        throw new AppError("User not found", 404);
    }

    if (!user.is_active) {
        throw new AppError("Account disabled", 403);
    }

    // Generate new tokens
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);

    // Refresh Token Rotation
    await tokenService.storeRefreshToken(
        user.id,
        newRefreshToken
    );

    return {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,

    };
}

async function logout(userId) {

    await tokenService.deleteRefreshToken(userId);

}


module.exports = {
    registerUser,
    loginUser,
    refreshToken,
    logout,
};