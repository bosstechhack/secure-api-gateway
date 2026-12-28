const services = require("../config/services");

// Every endpoint the gateway forwards. Anything that is not listed here gets a 404.
//
//   method, path   what the client calls
//   target         address of the service; an empty address switches the route off
//   targetPath     path on that service
//   internal       true only for our own services: they receive the shared secret and the user's id and role
//   roles          who may call it
//   bodyLimit      largest request body
//   timeoutMs      time allowed for the whole answer; with stream, the longest wait for the next piece
//   stream         true sends each piece to the client as it arrives
//   cacheSeconds   how long each user's answer is kept in Redis
//   clearsCache    path whose cached answer is outdated after this call
module.exports = [
    {
        method: "GET",
        path: "/api/users",
        target: services.user.url,
        targetPath: "/users",
        internal: true,
        roles: ["ADMIN"],
        bodyLimit: "32kb",
        timeoutMs: services.user.timeoutMs,
    },
    {
        method: "GET",
        path: "/api/users/me",
        target: services.user.url,
        targetPath: "/users/me",
        internal: true,
        roles: ["USER", "ADMIN"],
        bodyLimit: "32kb",
        timeoutMs: services.user.timeoutMs,
        cacheSeconds: 30,
    },
    {
        method: "PATCH",
        path: "/api/users/me",
        target: services.user.url,
        targetPath: "/users/me",
        internal: true,
        roles: ["USER", "ADMIN"],
        bodyLimit: "32kb",
        timeoutMs: services.user.timeoutMs,
        clearsCache: "/api/users/me",
    },
    {
        method: "POST",
        path: "/api/ai/chat",
        target: services.ai.url,
        targetPath: "/chat",
        roles: ["USER", "ADMIN"],
        bodyLimit: "256kb", // a chat sends its earlier messages again every time
        timeoutMs: services.ai.timeoutMs,
        stream: true,
    },
];
