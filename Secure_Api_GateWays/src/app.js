const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");
const redisClient = require("./config/redis");
const config = require("./config/env");
const rateLimiter = require("./middlewares/rateLimit.middleware");
const registerProxy = require("./proxy/proxy.middleware");
const requestId = require("./middlewares/requestId.middleware");
const loggerMiddleware = require("./middlewares/logger.middleware");
const errorMiddleware = require("./middlewares/error.middleware");
const authRoutes = require("./routes/auth.routes");
const userService = require("./services/user-service.client");

const app = express();
const allowedOrigins = config.clientOrigin.split(",").map((origin) => origin.trim());

app.set("trust proxy", config.trustProxyHops);
app.use(helmet());
app.use(cors({ origin: allowedOrigins.includes("*") ? "*" : allowedOrigins }));
app.use(express.json({ limit: "32kb" }));
app.use(requestId);
app.use(morgan("combined"));
app.use(loggerMiddleware);

app.get("/health/live", (req, res) => res.status(200).json({ status: "ok" }));
app.get("/health/ready", async (req, res, next) => {
    try {
        await redisClient.ping();
        await userService.request("health/ready");
        res.status(200).json({ status: "ready" });
    } catch (error) {
        next(error);
    }
});

app.use(rateLimiter);
app.use("/api/v1/auth", authRoutes);
registerProxy(app);

app.use((req, res) => res.status(404).json({ success: false, message: "Route not found" }));
app.use(errorMiddleware);

module.exports = app;
