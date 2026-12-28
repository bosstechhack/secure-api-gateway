const config = require("../config/env");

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

async function request(path, { method = "GET", body, headers = {}, requestId } = {}) {
    const requestHeaders = { ...headers };
    if (requestId) requestHeaders["X-Request-ID"] = requestId;
    if (body !== undefined) requestHeaders["Content-Type"] = "application/json";
    const idToken = await getIdToken();
    if (idToken) requestHeaders["X-Serverless-Authorization"] = `Bearer ${idToken}`;
    if (config.userServiceAuth === "shared-secret") requestHeaders["X-Internal-Token"] = config.internalServiceToken;

    const response = await fetch(new URL(path, `${config.userServiceUrl}/`), {
        method,
        headers: requestHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(config.userServiceTimeoutMs),
    });
    const responseBody = await response.json().catch(() => ({}));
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
