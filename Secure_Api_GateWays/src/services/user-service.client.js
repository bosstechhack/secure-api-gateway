const config = require("../config/env");
const AppError = require("../utils/AppError");

let cachedIdToken;
let tokenExpiresAt = 0;

async function getIdToken() {
    if (config.userServiceAuth !== "iam") return null;
    if (cachedIdToken && Date.now() < tokenExpiresAt) return cachedIdToken;

    const metadataUrl = new URL("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity");
    metadataUrl.searchParams.set("audience", config.userServiceUrl);
    const response = await fetch(metadataUrl, {
        headers: { "Metadata-Flavor": "Google" },
        signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Could not obtain Cloud Run identity token (${response.status})`);

    cachedIdToken = await response.text();
    tokenExpiresAt = Date.now() + 50 * 60 * 1000;
    return cachedIdToken;
}

// Returns the response together with its body. If the service cannot be reached, breaks off or is
// too slow, the client gets the same 502/504 as on the proxied routes.
async function send(url, options) {
    try {
        const response = await fetch(url, {
            ...options,
            signal: AbortSignal.timeout(config.userServiceTimeoutMs), // also covers reading the body
        });
        const text = await response.text();
        // An error page may not be JSON; its status code is enough. A success has to be readable.
        const body = response.ok ? JSON.parse(text) : parseOrEmpty(text);
        return { response, body };
    } catch (error) {
        if (error.name === "TimeoutError") {
            throw new AppError("Service took too long to respond", 504, { cause: error });
        }
        throw new AppError("Service unavailable", 502, { cause: error });
    }
}

function parseOrEmpty(text) {
    try {
        return JSON.parse(text) || {};
    } catch {
        return {};
    }
}

async function request(path, { method = "GET", body, headers = {}, requestId } = {}) {
    const requestHeaders = { ...headers };
    if (requestId) requestHeaders["X-Request-ID"] = requestId;
    if (body !== undefined) requestHeaders["Content-Type"] = "application/json";
    const idToken = await getIdToken();
    if (idToken) requestHeaders["X-Serverless-Authorization"] = `Bearer ${idToken}`;
    if (config.userServiceAuth === "shared-secret") requestHeaders["X-Internal-Token"] = config.internalServiceToken;

    const { response, body: responseBody } = await send(new URL(path, `${config.userServiceUrl}/`), {
        method,
        headers: requestHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (responseBody.code === "INVALID_INTERNAL_TOKEN") {
        throw new AppError("Service unavailable", 502, {
            cause: new Error("The User Service rejected INTERNAL_SERVICE_TOKEN; it must be the same in both services"),
        });
    }
    if (!response.ok) {
        const error = new Error(responseBody.message || "User Service request failed");
        error.statusCode = response.status;
        throw error;
    }
    return responseBody.data;
}

function attachInvocationIdentity(req) {
    return getIdToken().then((idToken) => {
        delete req.headers["x-serverless-authorization"];
        delete req.headers["x-authenticated-user-id"];
        delete req.headers["x-authenticated-user-role"];
        delete req.headers["x-internal-token"];
        req.headers["x-request-id"] = req.requestId;
        if (idToken) req.headers["x-serverless-authorization"] = `Bearer ${idToken}`;
        if (config.userServiceAuth === "shared-secret") req.headers["x-internal-token"] = config.internalServiceToken;
        req.headers["x-authenticated-user-id"] = req.user.id;
        req.headers["x-authenticated-user-role"] = req.user.role;
    });
}

module.exports = { request, attachInvocationIdentity };
