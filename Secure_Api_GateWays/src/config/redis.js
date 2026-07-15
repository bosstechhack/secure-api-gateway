const { createClient } = require("redis");
const config = require("./env");

const redisClient = createClient({
    url: config.redisUrl,
});

redisClient.on("connect", () => {
    console.log("✅ Redis Connected");
});

redisClient.on("error", (err) => {
    console.error("❌ Redis Error:", err);
});

module.exports = redisClient;