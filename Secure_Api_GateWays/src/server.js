const app = require("./app");
const config = require("./config/env");
const redisClient = require("./config/redis");

async function startServer() {
    if (!config.redisUrl || !config.jwtSecret || !config.jwtRefreshSecret) {
        throw new Error("REDIS_URL, JWT_SECRET, and JWT_REFRESH_SECRET are required");
    }
    if (Buffer.byteLength(config.jwtSecret, "utf8") < 32 || Buffer.byteLength(config.jwtRefreshSecret, "utf8") < 32) {
        throw new Error("JWT secrets must each contain at least 32 bytes");
    }
    if (config.nodeEnv === "production" && config.userServiceAuth !== "iam") {
        throw new Error("USER_SERVICE_AUTH=iam is required in production");
    }
    if (config.nodeEnv === "production" && config.clientOrigin.split(",").some((origin) => origin.trim() === "*")) {
        throw new Error("Set CLIENT_ORIGIN to the allowed client origin(s) in production");
    }
    if (config.nodeEnv === "production" && !config.userServiceUrl.startsWith("https://")) {
        throw new Error("USER_SERVICE_URL must be the HTTPS Cloud Run URL in production");
    }

    await redisClient.connect();
    const server = app.listen(config.port, "0.0.0.0", () => {
        console.log(`API Gateway listening on port ${config.port}`);
    });

    let closing = false;
    async function shutdown(signal) {
        if (closing) return;
        closing = true;
        console.log(`${signal} received; shutting down API Gateway`);
        server.close(async (error) => {
            try {
                await redisClient.quit();
            } finally {
                process.exit(error ? 1 : 0);
            }
        });
        setTimeout(() => process.exit(1), 10000).unref();
    }

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
}

startServer().catch((error) => {
    console.error("API Gateway startup failed:", error);
    process.exit(1);
});
