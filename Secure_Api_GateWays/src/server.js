const app = require("./app");
const config = require("./config/env");
const pool = require("./config/db");
const redisClient = require("./config/redis");


async function startServer() {
    try {
        // PostgreSQL
        await pool.query("SELECT 1");
        console.log("PostgreSQL database connected successfully");
        // Redis
        await redisClient.connect();
        app.listen(config.port, () => {
            const logger = require("./utils/logger");
            logger.info(`Server is running on port ${config.port}`);
        });
    } catch (error) {
        console.error("Application startup failed");
        console.error(error);
        process.exit(1);
    }
}
startServer();

process.on("SIGINT", async () => {

    console.log("\nClosing database connection...");

    await pool.end();
    await redisClient.quit();

    console.log("Resources released");

    process.exit(0);

});