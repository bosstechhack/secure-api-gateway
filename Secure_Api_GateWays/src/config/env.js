require("dotenv").config();

module.exports = {
    port: Number(process.env.PORT) || 3000,
    nodeEnv: process.env.NODE_ENV || "development",
    redisUrl: process.env.REDIS_URL,
    jwtSecret: process.env.JWT_SECRET,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || "15m",
    refreshTokenExpiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN || "7d",
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
    userServiceUrl: (process.env.USER_SERVICE_URL || "http://user-service:5001").replace(/\/+$/, ""),
    // "none" (local dev), "shared-secret" (VM / Docker Compose) or "iam" (Google Cloud Run)
    userServiceAuth: process.env.USER_SERVICE_AUTH || "none",
    internalServiceToken: process.env.INTERNAL_SERVICE_TOKEN,
    userServiceTimeoutMs: Number(process.env.USER_SERVICE_TIMEOUT_MS) || 5000,
    // Any LLM service that speaks the OpenAI chat format. Empty means /api/ai/chat is switched off.
    aiServiceUrl: (process.env.AI_SERVICE_URL || "").replace(/\/+$/, ""),
    aiModel: process.env.AI_MODEL || "mock",
    aiApiKey: process.env.AI_API_KEY, // only hosted services need one
    aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS) || 60000,
    redisTimeoutMs: Number(process.env.REDIS_TIMEOUT_MS) || 3000,
    clientOrigin: process.env.CLIENT_ORIGIN || "*",
    // How many proxies (such as Caddy) sit in front of the gateway. With 0, X-Forwarded-For is
    // ignored; otherwise any client could invent a new IP per request and dodge the rate limit.
    trustProxyHops: Number(process.env.TRUST_PROXY_HOPS || 0),
};
