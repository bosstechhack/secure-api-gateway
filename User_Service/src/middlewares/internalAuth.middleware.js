const crypto = require("crypto");

const token = process.env.INTERNAL_SERVICE_TOKEN;

if (process.env.NODE_ENV === "production" && !token && process.env.ALLOW_UNAUTHENTICATED_INTERNAL !== "true") {
    // On Cloud Run, IAM protects the service instead; set ALLOW_UNAUTHENTICATED_INTERNAL=true there.
    throw new Error("INTERNAL_SERVICE_TOKEN is required in production");
}
if (token && Buffer.byteLength(token, "utf8") < 32) {
    throw new Error("INTERNAL_SERVICE_TOKEN must contain at least 32 bytes");
}

const expected = token ? crypto.createHash("sha256").update(token).digest() : null;

// Only the gateway knows the shared token. Without this check, anyone who can reach
// this service could send x-authenticated-user-role: ADMIN and act as an admin.
function requireInternalToken(req, res, next) {
    if (!expected) return next();
    const received = crypto.createHash("sha256").update(req.get("x-internal-token") || "").digest();
    if (!crypto.timingSafeEqual(received, expected)) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    next();
}

module.exports = requireInternalToken;
