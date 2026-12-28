const redisClient = require("../config/redis");
const { redisTimeoutMs } = require("../config/env");
const withTimeout = require("../utils/withTimeout");

const WINDOW_SIZE = Number(process.env.RATE_LIMIT_WINDOW_SECONDS) || 60;
const MAX_REQUESTS = Number(process.env.RATE_LIMIT_MAX) || 100;

// Counting and setting the expiry must be one step. If the expiry is ever missed, the counter
// never resets and that IP stays blocked. TTL is negative when a key has no expiry, so this
// also repairs a counter that is already stuck.
const COUNT_REQUEST = `
local count = redis.call("INCR", KEYS[1])
if redis.call("TTL", KEYS[1]) < 0 then
    redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return count
`;

async function rateLimiter(req, res, next) {

    const key = `rate_limit:${req.ip}`;

    // The Redis client waits forever for a reply once a command is sent. Every API request
    // passes through here first, so this one limit stops them all from hanging.
    const count = await withTimeout(
        redisClient.eval(COUNT_REQUEST, { keys: [key], arguments: [String(WINDOW_SIZE)] }),
        redisTimeoutMs,
        "Redis"
    );

    if (count > MAX_REQUESTS) {
        return res.status(429).json({
            success: false,
            message: "Too many requests. Please try again later.",
            requestId: req.requestId,
        });
    }

    next();
}

module.exports = rateLimiter;
