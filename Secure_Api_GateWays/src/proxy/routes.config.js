const services = require("../config/services");
const chatController = require("../controllers/chat.controller");
const validate = require("../middlewares/validate.middleware");
const { chatValidation } = require("../validations/chat.validation");

// Every endpoint behind the login, except /api/v1/auth. Anything that is not listed gets a 404.
//
//   method, path   what the client calls
//   roles          who may call it
//   bodyLimit      largest request body
//
// An endpoint that is forwarded to one of our services:
//   target         address of the service
//   targetPath     path on that service
//   timeoutMs      time allowed for the whole answer
//   cacheSeconds   how long each user's answer is kept in Redis
//   clearsCache    path whose cached answer is outdated after this call
//
// An endpoint that the gateway answers itself:
//   steps          the functions that handle it, in order
//   enabled        false switches it off
module.exports = [
    {
        method: "GET",
        path: "/api/users",
        roles: ["ADMIN"],
        bodyLimit: "32kb",
        target: services.user.url,
        targetPath: "/users",
        timeoutMs: services.user.timeoutMs,
    },
    {
        method: "GET",
        path: "/api/users/me",
        roles: ["USER", "ADMIN"],
        bodyLimit: "32kb",
        target: services.user.url,
        targetPath: "/users/me",
        timeoutMs: services.user.timeoutMs,
        cacheSeconds: 30,
    },
    {
        method: "PATCH",
        path: "/api/users/me",
        roles: ["USER", "ADMIN"],
        bodyLimit: "32kb",
        target: services.user.url,
        targetPath: "/users/me",
        timeoutMs: services.user.timeoutMs,
        clearsCache: "/api/users/me",
    },
    {
        method: "POST",
        path: "/api/ai/chat",
        roles: ["USER", "ADMIN"],
        bodyLimit: "256kb", // a chat sends its earlier messages again every time
        steps: [...chatValidation, validate, chatController.chat],
        enabled: services.ai.models.length > 0,
    },
];
