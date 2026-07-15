const redisClient = require("../config/redis");

const WINDOW_SIZE = 60;      // seconds
const MAX_REQUESTS = 5;

async function rateLimiter(req, res, next) {

    const key = `rate_limit:${req.ip}`;

    const count = await redisClient.incr(key);

    if (count === 1) {
        await redisClient.expire(key, WINDOW_SIZE);
    }

    if (count > MAX_REQUESTS) {
        return res.status(429).json({
            success: false,
            message: "Too many requests. Please try again later.",
        });
    }

    next();
}

module.exports = rateLimiter;