const redisClient = require("../config/redis");
const { redisTimeoutMs } = require("../config/env");
const withTimeout = require("../utils/withTimeout");

const WINDOW_SIZE = Number(process.env.RATE_LIMIT_WINDOW_SECONDS) || 60;
const MAX_REQUESTS = Number(process.env.RATE_LIMIT_MAX) || 100;

async function rateLimiter(req, res, next) {

    const key = `rate_limit:${req.ip}`;

    // The Redis client waits forever for a reply once a command is sent. Every API request
    // passes through here first, so this one limit stops them all from hanging.
    const count = await withTimeout(redisClient.incr(key), redisTimeoutMs, "Redis");

    if (count === 1) {
        await redisClient.expire(key, WINDOW_SIZE);
    }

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
