const redisClient = require("../config/redis");
const config = require("../config/env");

async function storeRefreshToken(userId, refreshToken) {
    await redisClient.set(
        `refresh:${userId}`,
        refreshToken,
        {
            EX: 7 * 24 * 60 * 60 // 7 days
        }
    );
}

async function getRefreshToken(userId) {
    return await redisClient.get(`refresh:${userId}`);
}

async function deleteRefreshToken(userId) {
    await redisClient.del(`refresh:${userId}`);
}

module.exports = {
    storeRefreshToken,
    getRefreshToken,
    deleteRefreshToken,
};