const config = require("./env");

module.exports = {
    user: {
        url: config.userServiceUrl,
        timeoutMs: config.userServiceTimeoutMs,
    },
    ai: {
        // Tried in this order. An empty AI_SERVICE_URL switches chat off, whatever the backup is.
        models: config.aiServiceUrl
            ? [
                  { url: config.aiServiceUrl, name: config.aiModel, apiKey: config.aiApiKey },
                  { url: config.aiBackupServiceUrl, name: config.aiBackupModel, apiKey: config.aiBackupApiKey },
              ].filter((model) => model.url)
            : [],
        firstPieceTimeoutMs: config.aiFirstPieceTimeoutMs,
        timeoutMs: config.aiTimeoutMs,
        dailyTokenLimit: config.aiDailyTokenLimit,
        maxAnswerTokens: config.aiMaxAnswerTokens,
    },
};
