// Gives each user a number of AI tokens per day. The real cost of an answer is only known at the
// end, so the highest possible cost is reserved first and corrected afterwards.
const redisClient = require("../config/redis");
const { redisTimeoutMs } = require("../config/env");
const { ai } = require("../config/services");
const withTimeout = require("../utils/withTimeout");

const TWO_DAYS_IN_SECONDS = 2 * 24 * 60 * 60;

// Checking and adding must be one step. Otherwise many requests sent at the same moment
// would all see the old number and all get through.
const RESERVE = `
local used = tonumber(redis.call("GET", KEYS[1]) or "0")
if used + tonumber(ARGV[1]) > tonumber(ARGV[2]) then
    return 0
end
redis.call("INCRBY", KEYS[1], ARGV[1])
redis.call("EXPIRE", KEYS[1], ARGV[3])
return 1
`;

// A token is about 4 bytes of text. This is only a guess; the model reports the real number.
function estimateTokens(messages) {
    return Math.ceil(Buffer.byteLength(JSON.stringify(messages)) / 4);
}

// Returns null if the user does not have enough tokens left today.
async function reserve(userId, messages) {
    const today = new Date().toISOString().slice(0, 10); // for example 2026-12-28, in UTC
    const key = `ai_tokens:${userId}:${today}`; // a new day has a new key, so it starts at 0
    const promptTokens = estimateTokens(messages);
    const reserved = promptTokens + ai.maxAnswerTokens;

    const allowed = await redisClient.eval(RESERVE, {
        keys: [key],
        arguments: [String(reserved), String(ai.dailyTokenLimit), String(TWO_DAYS_IN_SECONDS)],
    });
    return allowed ? { key, reserved, promptTokens } : null;
}

// Replaces the reserved number with the real one. An answer can take minutes, so Redis may have
// stopped answering since the start of the request; do not wait for it forever.
async function settle({ key, reserved }, used) {
    await withTimeout(redisClient.incrBy(key, used - reserved), redisTimeoutMs, "Redis");
}

function secondsUntilReset() {
    const now = new Date();
    const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    return Math.ceil((midnight - now) / 1000);
}

module.exports = { reserve, settle, secondsUntilReset };
