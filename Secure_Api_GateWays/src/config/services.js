const config = require("./env");

module.exports = {
    user: {
        url: config.userServiceUrl,
        timeoutMs: config.userServiceTimeoutMs,
    },
    ai: {
        url: config.aiServiceUrl,
        timeoutMs: config.aiTimeoutMs,
    },
};
