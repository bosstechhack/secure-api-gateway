const redisClient = require("../config/redis");
const config = require("../config/env");

function durationInSeconds(value) {
    const match = /^(\d+)(s|m|h|d)$/.exec(value || "7d");
    if (!match) throw new Error("REFRESH_TOKEN_EXPIRES_IN must use s, m, h, or d (for example 7d)");
    const units = { s: 1, m: 60, h: 3600, d: 86400 };
    return Number(match[1]) * units[match[2]];
}

async function storeSession(userId, sessionId, refreshToken) {
    const ttl = durationInSeconds(config.refreshTokenExpiresIn);
    await redisClient.multi()
        .set(`session:${userId}`, sessionId, { EX: ttl })
        .set(`refresh:${userId}`, refreshToken, { EX: ttl })
        .exec();
}

// Redis runs a script as one uninterrupted step, so when several requests arrive with the
// same refresh token, the first one replaces it and all the others no longer match.
const ROTATE_REFRESH_TOKEN = `
if redis.call("GET", KEYS[1]) ~= ARGV[1] or redis.call("GET", KEYS[2]) ~= ARGV[2] then
    return 0
end
redis.call("SET", KEYS[1], ARGV[1], "EX", ARGV[4])
redis.call("SET", KEYS[2], ARGV[3], "EX", ARGV[4])
return 1
`;

// Returns false if the session ended or the old token was already used.
async function rotateRefreshToken(userId, sessionId, oldToken, newToken) {
    const ttl = durationInSeconds(config.refreshTokenExpiresIn);
    const rotated = await redisClient.eval(ROTATE_REFRESH_TOKEN, {
        keys: [`session:${userId}`, `refresh:${userId}`],
        arguments: [sessionId, oldToken, newToken, String(ttl)],
    });
    return rotated === 1;
}

async function getRefreshToken(userId) {
    return await redisClient.get(`refresh:${userId}`);
}

async function isSessionActive(userId, sessionId) {
    if (!sessionId) return false;
    return (await redisClient.get(`session:${userId}`)) === sessionId;
}

async function revokeSession(userId, sessionId) {
    const activeSessionId = await redisClient.get(`session:${userId}`);
    if (!activeSessionId || activeSessionId !== sessionId) return false;

    await redisClient.multi()
        .del(`session:${userId}`)
        .del(`refresh:${userId}`)
        .exec();
    return true;
}

module.exports = { storeSession, rotateRefreshToken, getRefreshToken, isSessionActive, revokeSession };
