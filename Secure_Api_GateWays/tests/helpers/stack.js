// Runs the real gateway process between a fake User Service and a real Redis,
// so the tests can break either side and watch how the gateway reacts.
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { spawn } = require("node:child_process");
const { once } = require("node:events");

const REDIS_URL = new URL(process.env.TEST_REDIS_URL || "redis://localhost:6379");
const USER_SERVICE_TIMEOUT_MS = 500;

async function listen(server) {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return server.address().port;
}

async function freePort() {
    const server = net.createServer();
    const port = await listen(server);
    server.close();
    await once(server, "close");
    return port;
}

// mode: "ok" | "freeze" (never answers) | "stall" (stops halfway) | "drop" (dies halfway)
//     | "garbage" (answers with text that is not JSON)
//     | "wrong-secret" (rejects INTERNAL_SERVICE_TOKEN, like internalAuth.middleware.js)
async function startFakeUserService() {
    const user = { id: randomUUID(), name: "Test", email: "test@example.com", role: "USER", is_active: true };
    const service = { mode: "ok", requests: [], user };

    const server = http.createServer(async (req, res) => {
        let body = "";
        for await (const chunk of req) body += chunk;
        service.requests.push({ method: req.method, url: req.url, headers: req.headers, body });

        if (service.mode === "freeze") return;
        res.setHeader("Content-Type", "application/json");
        if (service.mode === "stall" || service.mode === "drop") {
            res.write('{"success":true,');
            if (service.mode === "drop") setTimeout(() => res.destroy(), 50);
            return;
        }
        if (service.mode === "wrong-secret") {
            res.statusCode = 401;
            return res.end('{"success":false,"message":"Unauthorized","code":"INVALID_INTERNAL_TOKEN"}');
        }
        if (service.mode === "garbage") return res.end("<html>oops</html>");
        res.end(JSON.stringify({ success: true, data: user }));
    });

    service.port = await listen(server);
    service.stop = () => {
        server.closeAllConnections();
        server.close();
    };
    return service;
}

// Each test sets ai.answer to decide how the service replies.
async function startFakeAiService() {
    const ai = { requests: [], answer: null };

    const server = http.createServer(async (req, res) => {
        let body = "";
        for await (const chunk of req) body += chunk;
        ai.requests.push({ method: req.method, url: req.url, headers: req.headers, body });
        res.setHeader("Content-Type", "text/event-stream");
        ai.answer(res);
    });

    ai.url = `http://127.0.0.1:${await listen(server)}`;
    ai.stop = () => {
        server.closeAllConnections();
        server.close();
    };
    return ai;
}

// A small TCP relay in front of Redis. Breaking the relay looks like Redis breaking,
// without having to stop the Redis server itself.
async function startRedisRelay() {
    const sockets = new Set();
    const relay = { state: "up" };

    const server = net.createServer((client) => {
        const upstream = net.connect(Number(REDIS_URL.port) || 6379, REDIS_URL.hostname);
        for (const socket of [client, upstream]) {
            sockets.add(socket);
            socket.on("error", () => {});
            socket.on("close", () => {
                sockets.delete(socket);
                client.destroy();
                upstream.destroy();
            });
        }
        client.on("data", (data) => relay.state !== "frozen" && upstream.write(data));
        upstream.on("data", (data) => relay.state !== "frozen" && client.write(data));
    });

    relay.port = await listen(server);
    relay.setState = (state) => {
        relay.state = state;
        if (state === "up" && !server.listening) server.listen(relay.port, "127.0.0.1");
        if (state === "down") server.close(); // new connections are refused, like a stopped server
        if (state !== "frozen") sockets.forEach((socket) => socket.destroy());
    };
    relay.stop = () => {
        relay.setState("down");
    };
    return relay;
}

async function startStack(extraEnv = {}) {
    const userService = await startFakeUserService();
    const redis = await startRedisRelay();
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    let output = "";

    const gateway = spawn(process.execPath, ["src/server.js"], {
        cwd: path.join(__dirname, "../.."),
        env: {
            PATH: process.env.PATH,
            PORT: String(port),
            REDIS_URL: `redis://127.0.0.1:${redis.port}`,
            JWT_SECRET: "test-access-secret-test-access-secret",
            JWT_REFRESH_SECRET: "test-refresh-secret-test-refresh-secret",
            USER_SERVICE_URL: `http://127.0.0.1:${userService.port}`,
            USER_SERVICE_AUTH: "none",
            USER_SERVICE_TIMEOUT_MS: String(USER_SERVICE_TIMEOUT_MS),
            REDIS_TIMEOUT_MS: "1000",
            RATE_LIMIT_MAX: "100000",
            ...extraEnv,
        },
    });
    gateway.stdout.on("data", (data) => (output += data));
    gateway.stderr.on("data", (data) => (output += data));

    async function waitUntil(check, what, timeoutMs = 10000) {
        const deadline = Date.now() + timeoutMs;
        while (!(await check())) {
            if (Date.now() > deadline || gateway.exitCode !== null) {
                throw new Error(`Timed out waiting for ${what}. Gateway output:\n${output}`);
            }
            await new Promise((resolve) => setTimeout(resolve, 50));
        }
    }

    async function stop() {
        if (gateway.exitCode === null) {
            gateway.kill("SIGKILL");
            await once(gateway, "exit");
        }
        userService.stop();
        redis.stop();
    }

    function findLog(level, requestId) {
        return output
            .split("\n")
            .filter((line) => line.startsWith("{"))
            .map((line) => JSON.parse(line))
            .find((entry) => entry.level === level && entry.requestId === requestId);
    }

    try {
        await waitUntil(() => output.includes("listening on port"), "the gateway to start (is Redis running?)");
    } catch (error) {
        await stop();
        throw error;
    }

    return {
        url,
        userService,
        redis,
        waitUntil,
        stop,
        gatewayIsRunning: () => gateway.exitCode === null,
        findErrorLog: (requestId) => findLog("error", requestId), // a request that failed with a 5xx
        findWarning: (requestId) => findLog("warn", requestId),
    };
}

module.exports = { startStack, startFakeAiService, freePort, REDIS_URL };
