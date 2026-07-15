const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");
const rateLimiter = require("./middlewares/rateLimit.middleware");
const registerProxy = require("./proxy/proxy.middleware");
const requestId = require("./middlewares/requestId.middleware");
const loggerMiddleware = require("./middlewares/logger.middleware");

const authRoutes = require("./routes/auth.routes");

const app = express();

app.use(helmet());

app.use(cors());

app.use(express.json());

app.use(morgan("dev"));

app.use(requestId);

app.use(loggerMiddleware);


// Rate Limiter
app.use(rateLimiter);

app.use("/api/v1/auth", authRoutes);
registerProxy(app);

app.get("/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "API Gateway is running"
    });
});
const errorMiddleware = require("./middlewares/error.middleware");
app.use(errorMiddleware);

module.exports = app;

