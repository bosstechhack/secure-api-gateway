const fs = require("fs");
const path = require("path");
const express = require("express");
const swaggerUi = require("swagger-ui-express");
const YAML = require("yaml");
const helmet = require("helmet");
const cors = require("cors");
const redisClient = require("./config/redis");
const config = require("./config/env");
const rateLimiter = require("./middlewares/rateLimit.middleware");
const registerProxy = require("./proxy/proxy.middleware");
const requestId = require("./middlewares/requestId.middleware");
const loggerMiddleware = require("./middlewares/logger.middleware");
const errorMiddleware = require("./middlewares/error.middleware");
const authRoutes = require("./routes/auth.routes");
const AppError = require("./utils/AppError");
const withTimeout = require("./utils/withTimeout");
const userService = require("./services/user-service.client");

const app = express();
const allowedOrigins = config.clientOrigin.split(",").map((origin) => origin.trim());

app.set("trust proxy", config.trustProxyHops);

// API docs. Mounted above helmet because Swagger UI needs inline scripts that helmet blocks.
const apiSpec = YAML.parse(fs.readFileSync(path.join(__dirname, "openapi.yaml"), "utf8"));
app.use("/docs", swaggerUi.serve, swaggerUi.setup(apiSpec));

app.use(helmet());
app.use(cors({ origin: allowedOrigins.includes("*") ? "*" : allowedOrigins }));
app.use(requestId);
app.use(loggerMiddleware);
app.use(express.json({ limit: "32kb" }));
app.use("/demo", express.static(path.join(__dirname, "../public"), { index: "demo.html" }));

app.get("/health/live", (req, res) => res.status(200).json({ status: "ok" }));
app.get("/health/ready", async (req, res, next) => {
    try {
        await withTimeout(redisClient.ping(), config.redisTimeoutMs, "Redis");
        await userService.request("internal/health/ready", { requestId: req.requestId });
        res.status(200).json({ status: "ready" });
    } catch (error) {
        next(new AppError("Not ready", 503, { cause: error }));
    }
});

app.use(rateLimiter);
app.use("/api/v1/auth", authRoutes);
registerProxy(app);

app.use((req, res) => res.status(404).json({ success: false, message: "Route not found", requestId: req.requestId }));
app.use(errorMiddleware);

module.exports = app;
