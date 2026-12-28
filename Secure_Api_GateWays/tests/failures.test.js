const request = require("supertest");
const { createClient } = require("redis");
const { startStack, freePort, REDIS_URL } = require("./helpers/stack");

jest.setTimeout(20000);

const CREDENTIALS = { email: "test@example.com", password: "password123" };
let stack;
let api;

beforeAll(async () => {
    stack = await startStack();
    api = request(stack.url);
});

afterAll(() => stack?.stop());

afterEach(async () => {
    stack.userService.mode = "ok";
    if (stack.redis.state !== "up") {
        stack.redis.setState("up");
        await stack.waitUntil(async () => (await api.get("/health/ready")).status === 200, "Redis to reconnect");
    }
});

async function login() {
    const res = await api.post("/api/v1/auth/login").send(CREDENTIALS).expect(200);
    return res.body.data;
}

function getProfile(token) {
    // The unique query string keeps the answer from coming out of the cache.
    return api.get(`/api/users/me?t=${Math.random()}`).auth(token, { type: "bearer" });
}

function expectErrorShape(res, status) {
    expect(res.status).toBe(status);
    expect(res.body).toMatchObject({ success: false, message: expect.any(String) });
    expect(res.body.requestId).toBe(res.headers["x-request-id"]);
}

describe("User Service failures", () => {
    test.each([
        ["never answers", "freeze", 504],
        ["stops halfway through its answer", "stall", 504],
        ["dies halfway through its answer", "drop", 502],
    ])("proxy returns a JSON error when the service %s", async (_name, mode, status) => {
        const { accessToken } = await login();
        stack.userService.mode = mode;

        const res = await getProfile(accessToken).timeout(3000);

        expectErrorShape(res, status);
        expect(stack.findErrorLog(res.body.requestId)).toBeDefined();
    });

    describe.each([
        ["never answers", "freeze", 504, "TimeoutError"],
        ["stops halfway through its answer", "stall", 504, "TimeoutError"],
        ["dies halfway through its answer", "drop", 502, "terminated"],
        ["answers with something that is not JSON", "garbage", 502, "SyntaxError"],
    ])("when the service %s", (_name, mode, status, reason) => {
        test.each(["login", "register", "refresh"])("%s returns a clear error and logs the reason", async (action) => {
            const { refreshToken } = await login();
            stack.userService.mode = mode;

            const res = await api
                .post(`/api/v1/auth/${action}`)
                .send({ name: "Test", ...CREDENTIALS, refreshToken })
                .timeout(3000);

            expectErrorShape(res, status);
            expect(stack.findErrorLog(res.body.requestId).cause).toContain(reason);
        });
    });

    test("login returns 502 when nothing is listening at the service address", async () => {
        const alone = await startStack({ USER_SERVICE_URL: `http://127.0.0.1:${await freePort()}` });
        try {
            const res = await request(alone.url).post("/api/v1/auth/login").send(CREDENTIALS);
            expectErrorShape(res, 502);
            expect(alone.findErrorLog(res.body.requestId).cause).toContain("ECONNREFUSED");
        } finally {
            await alone.stop();
        }
    });

    test("the gateway recovers once the service answers again", async () => {
        const { accessToken } = await login();
        stack.userService.mode = "freeze";
        await getProfile(accessToken).expect(504);
        stack.userService.mode = "ok";
        await getProfile(accessToken).expect(200);
    });
});

describe("Wrong shared secret between the services", () => {
    test("login does not blame the user's password", async () => {
        stack.userService.mode = "wrong-secret";

        const res = await api.post("/api/v1/auth/login").send(CREDENTIALS);

        expectErrorShape(res, 502);
        expect(stack.findErrorLog(res.body.requestId).cause).toContain("INTERNAL_SERVICE_TOKEN");
    });
});

describe("Readiness", () => {
    test("asks the User Service through the route that checks the shared secret", async () => {
        await api.get("/health/ready").expect(200, { status: "ready" });
        expect(stack.userService.requests.at(-1).url).toBe("/internal/health/ready");
    });

    test.each([
        ["the shared secret is wrong", "wrong-secret", "INTERNAL_SERVICE_TOKEN"],
        ["the User Service never answers", "freeze", "TimeoutError"],
        ["the User Service crashes", "drop", "terminated"],
    ])("returns 503 and logs why when %s", async (_name, mode, reason) => {
        stack.userService.mode = mode;

        const res = await api.get("/health/ready").timeout(3000);

        expectErrorShape(res, 503);
        expect(stack.findErrorLog(res.body.requestId).cause).toContain(reason);
    });

    test("returns 503 when Redis is down", async () => {
        stack.redis.setState("down");
        expectErrorShape(await api.get("/health/ready").timeout(3000), 503);
    });
});

describe("Redis failures", () => {
    test.each([
        ["is down", "down"],
        ["stops answering", "frozen"],
    ])("requests fail with a logged error when Redis %s", async (_name, state) => {
        const { accessToken } = await login();
        stack.redis.setState(state);

        const res = await getProfile(accessToken).timeout(8000);

        expectErrorShape(res, 500);
        expect(stack.findErrorLog(res.body.requestId)).toBeDefined();
        expect(stack.gatewayIsRunning()).toBe(true);
        await api.get("/health/live").expect(200);
    });
});

describe("Rate limit counter", () => {
    test("a counter without an expiry is repaired, so an IP is never blocked for good", async () => {
        const redis = createClient({ url: REDIS_URL.href });
        await redis.connect();
        try {
            await api.get("/nope").expect(404); // makes sure the counter exists
            const [key] = await redis.keys("rate_limit:*127.0.0.1");
            await redis.persist(key);

            await api.get("/nope").expect(404);

            expect(await redis.ttl(key)).toBeGreaterThan(0);
        } finally {
            await redis.close();
        }
    });
});

describe("Rate limit behind a proxy", () => {
    // Sends 4 requests with a limit of 2, each claiming to come from a different client.
    async function statusesFor(env, forwardedFor) {
        const limited = await startStack({ RATE_LIMIT_MAX: "2", ...env });
        const redis = createClient({ url: REDIS_URL.href });
        await redis.connect();
        try {
            const headers = [1, 2, 3, 4].map(forwardedFor);
            const ips = ["127.0.0.1", ...headers.flatMap((header) => header.split(", "))];
            await redis.del(ips.map((ip) => `rate_limit:${ip}`));
            const statuses = [];
            for (const header of headers) {
                statuses.push((await request(limited.url).get("/nope").set("X-Forwarded-For", header)).status);
            }
            await redis.del(ips.map((ip) => `rate_limit:${ip}`));
            return statuses;
        } finally {
            await redis.close();
            await limited.stop();
        }
    }

    test("a made-up X-Forwarded-For does not get around the limit by default", async () => {
        expect(await statusesFor({}, (n) => `203.0.113.${n}`)).toEqual([404, 404, 429, 429]);
    });

    test("with one trusted proxy, each real client has its own limit", async () => {
        expect(await statusesFor({ TRUST_PROXY_HOPS: "1" }, (n) => `203.0.113.${n}`)).toEqual([404, 404, 404, 404]);
    });

    test("with one trusted proxy, only the address added by that proxy counts", async () => {
        const statuses = await statusesFor({ TRUST_PROXY_HOPS: "1" }, (n) => `203.0.113.${n}, 198.51.100.7`);
        expect(statuses).toEqual([404, 404, 429, 429]);
    });

    test("the gateway refuses to start with an invalid TRUST_PROXY_HOPS", async () => {
        await expect(startStack({ TRUST_PROXY_HOPS: "yes" })).rejects.toThrow("TRUST_PROXY_HOPS must be");
    });
});

describe("Request IDs", () => {
    test("login, register, refresh and proxied calls all pass the ID to the User Service", async () => {
        const responses = [
            await api.post("/api/v1/auth/login").send(CREDENTIALS),
            await api.post("/api/v1/auth/register").send({ name: "Test", ...CREDENTIALS }),
        ];
        const session = responses[0].body.data;
        responses.push(await api.post("/api/v1/auth/refresh").send({ refreshToken: session.refreshToken }));
        responses.push(await getProfile(session.accessToken));

        const received = stack.userService.requests.map((req) => req.headers["x-request-id"]);
        for (const res of responses) {
            expect(res.status).toBeLessThan(300);
            expect(received).toContain(res.headers["x-request-id"]);
        }
    });
});

describe("Bad input", () => {
    test("validation errors never contain the submitted password", async () => {
        const password = "x".repeat(80);
        const res = await api.post("/api/v1/auth/register").send({ name: "", email: "nope", password });

        expectErrorShape(res, 400);
        expect(res.body.errors.map((error) => error.path)).toEqual(expect.arrayContaining(["name", "email", "password"]));
        expect(res.text).not.toContain(password);
    });

    test("malformed JSON is rejected without quoting it back", async () => {
        const res = await api
            .post("/api/v1/auth/login")
            .set("Content-Type", "application/json")
            .send('{"password": hunter2}');

        expectErrorShape(res, 400);
        expect(res.text).not.toContain("hunter2");
    });

    test.each(["/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/refresh"])(
        "%s without a body is a client error, not a 500",
        async (path) => {
            const res = await api.post(path);
            expectErrorShape(res, path.endsWith("refresh") ? 401 : 400);
        }
    );

    test.each([[{}], [[]], [{ name: "New name" }]])("PATCH /api/users/me forwards the body %j", async (body) => {
        const { accessToken } = await login();

        await api.patch("/api/users/me").auth(accessToken, { type: "bearer" }).send(body).timeout(3000).expect(200);

        expect(JSON.parse(stack.userService.requests.at(-1).body)).toEqual(body);
    });

    test("unknown routes use the same error shape", async () => {
        expectErrorShape(await api.get("/nope"), 404);
    });
});

describe("Refresh tokens", () => {
    test("only one of many parallel requests can use the same token", async () => {
        const { refreshToken } = await login();

        const responses = await Promise.all(
            Array.from({ length: 10 }, () => api.post("/api/v1/auth/refresh").send({ refreshToken }))
        );

        const winners = responses.filter((res) => res.status === 200);
        const losers = responses.filter((res) => res.status === 401);
        expect([winners.length, losers.length]).toEqual([1, 9]);

        // The new token works once, and the old one stays dead.
        await api.post("/api/v1/auth/refresh").send({ refreshToken: winners[0].body.data.refreshToken }).expect(200);
        await api.post("/api/v1/auth/refresh").send({ refreshToken }).expect(401);
    });

    test("a failed refresh does not burn the token", async () => {
        const { refreshToken } = await login();
        stack.userService.mode = "freeze";
        await api.post("/api/v1/auth/refresh").send({ refreshToken }).expect(504);
        stack.userService.mode = "ok";
        await api.post("/api/v1/auth/refresh").send({ refreshToken }).expect(200);
    });
});
