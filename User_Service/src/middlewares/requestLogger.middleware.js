const { randomUUID } = require("node:crypto");

function log(level, fields) {
    const line = JSON.stringify({ level, timestamp: new Date().toISOString(), service: "user-service", ...fields });
    if (level === "error") console.error(line);
    else console.log(line);
}

// Reuses the gateway's request ID so one ID can be searched in the logs of both services.
function requestLogger(req, res, next) {
    const start = Date.now();
    req.requestId = req.get("x-request-id") || randomUUID();

    res.on("finish", () => {
        if (/^(\/internal)?\/health\//.test(req.originalUrl)) return; // container healthchecks run every few seconds
        log("info", {
            requestId: req.requestId,
            method: req.method,
            path: req.originalUrl,
            statusCode: res.statusCode,
            durationMs: Date.now() - start,
        });
    });

    next();
}

module.exports = { requestLogger, log };
