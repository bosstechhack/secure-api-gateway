const express = require("express");
const pool = require("./src/config/db");
const userRoutes = require("./routes/user.routes");
const internalUserRoutes = require("./routes/internal-user.routes");
const { requestLogger, log } = require("./src/middlewares/requestLogger.middleware");
const requireInternalToken = require("./src/middlewares/internalAuth.middleware");

const app = express();

app.use(requestLogger);
app.use(express.json({ limit: "32kb" }));
app.use("/users", requireInternalToken, userRoutes);
app.use("/internal/users", requireInternalToken, internalUserRoutes);

app.get("/health/live", (req, res) => res.status(200).json({ status: "ok" }));
async function readiness(req, res) {
    try {
        const result = await pool.query("SELECT to_regclass('public.users') AS users");
        if (!result.rows[0].users) return res.status(503).json({ status: "schema_not_ready" });
        res.status(200).json({ status: "ready" });
    } catch (error) {
        res.status(503).json({ status: "not_ready" });
    }
}
app.get("/health/ready", readiness);
// The same check behind the shared secret, so the gateway also finds out if its secret is wrong.
app.get("/internal/health/ready", requireInternalToken, readiness);

app.use((error, req, res, next) => {
    const statusCode = Number(error.statusCode) || 500;
    // Log the stack only: body-parser errors also carry the raw request body, which can hold a password.
    if (statusCode >= 500) {
        log("error", {
            requestId: req.requestId,
            method: req.method,
            path: req.originalUrl,
            statusCode,
            error: error.stack || String(error),
        });
    }
    res.status(statusCode).json({
        success: false,
        message: statusCode < 500 ? error.message : "Internal server error",
    });
});

const port = Number(process.env.PORT) || 5001;
let server;

async function startServer() {
    const result = await pool.query("SELECT to_regclass('public.users') AS users");
    if (!result.rows[0].users) throw new Error("Database schema is missing; apply User_Service/sql/schema.sql");
    server = app.listen(port, "0.0.0.0", () => console.log(`User Service running on port ${port}`));
}

async function shutdown(signal) {
    console.log(`${signal} received; closing User Service`);
    if (!server) {
        await pool.end();
        process.exit(0);
    }
    server.close(async () => {
        try {
            await pool.end();
            process.exit(0);
        } catch (error) {
            console.error("Could not close PostgreSQL pool cleanly:", error);
            process.exit(1);
        }
    });
    setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

startServer().catch((error) => {
    console.error("User Service startup failed:", error);
    process.exit(1);
});
