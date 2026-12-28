// Checks the rules in routes.config.js and the streaming of AI answers.
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");
const request = require("supertest");
const { startStack, startFakeAiService } = require("./helpers/stack");

jest.setTimeout(20000);

const AI_TIMEOUT_MS = 500;
const CHAT = { messages: [{ role: "user", content: "hi" }] };
const INTERNAL_TOKEN = "test-internal-token-test-internal-token";
let ai;
let stack;
let api;
let token;

beforeAll(async () => {
    ai = await startFakeAiService();
    stack = await startStack({
        AI_SERVICE_URL: ai.url,
        AI_MODEL: "test-model",
        AI_DAILY_TOKEN_LIMIT: "10000000",
        AI_TIMEOUT_MS: String(AI_TIMEOUT_MS),
        AI_FIRST_PIECE_TIMEOUT_MS: String(AI_TIMEOUT_MS),
        USER_SERVICE_AUTH: "shared-secret",
        INTERNAL_SERVICE_TOKEN: INTERNAL_TOKEN,
    });
    api = request(stack.url);
});

afterAll(async () => {
    await stack?.stop();
    ai?.stop();
});

beforeEach(async () => {
    stack.userService.user.role = "USER";
    ai.answer = (res) => res.end("ok");
    token = await login();
});

async function login() {
    const res = await api
        .post("/api/v1/auth/login")
        .send({ email: "test@example.com", password: "password123" })
        .expect(200);
    return res.body.data.accessToken;
}

function call(method, path) {
    return api[method](path).auth(token, { type: "bearer" });
}

// supertest waits for the whole answer, so the streaming tests use fetch.
function chat(options = {}) {
    return fetch(`${stack.url}/api/ai/chat`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(CHAT),
        ...options,
    });
}

describe("Route table", () => {
    test("an endpoint that is not listed is never forwarded", async () => {
        const before = stack.userService.requests.length;
        await call("get", "/api/users/someone-else").expect(404);
        await call("delete", "/api/users/me").expect(404);
        await call("post", "/api/ai/delete").expect(404);
        expect(stack.userService.requests).toHaveLength(before);
    });

    test("only an ADMIN can list users", async () => {
        await call("get", "/api/users").expect(403);
        stack.userService.user.role = "ADMIN";
        token = await login();
        await call("get", "/api/users?page=2").expect(200);
        expect(stack.userService.requests.at(-1).url).toBe("/users?page=2");
    });

    test("the profile is cached until it is changed", async () => {
        const cacheHeader = async (path) => (await call("get", path).expect(200)).headers["x-cache"];

        await call("patch", "/api/users/me").send({ name: "A" }).expect(200);
        expect(await cacheHeader("/api/users/me")).toBe("MISS");
        expect(await cacheHeader("/api/users/me")).toBe("HIT");
        expect(await cacheHeader("/api/users/me?x=1")).toBeUndefined();
        await call("patch", "/api/users/me").send({ name: "B" }).expect(200);
        expect(await cacheHeader("/api/users/me")).toBe("MISS");
    });

    test("/api/ai/chat needs a login", async () => {
        const before = ai.requests.length;
        await api.post("/api/ai/chat").send(CHAT).expect(401);
        expect(ai.requests).toHaveLength(before);
    });

    test("/api/ai/chat does not exist when AI_SERVICE_URL is not set", async () => {
        const withoutAi = await startStack();
        try {
            await request(withoutAi.url).post("/api/ai/chat").send(CHAT).expect(404);
        } finally {
            await withoutAi.stop();
        }
    });
});

describe("Body size", () => {
    const bodyOfKb = (kb) => JSON.stringify({ messages: [{ role: "user", content: "x".repeat(kb * 1024) }] });
    const send = (method, path, kb, type = "application/json") =>
        call(method, path).set("Content-Type", type).send(bodyOfKb(kb));

    test("the AI route accepts 200 KB and rejects 300 KB", async () => {
        await send("post", "/api/ai/chat", 200).expect(200);
        expect(JSON.parse(ai.requests.at(-1).body)).toMatchObject(JSON.parse(bodyOfKb(200)));
        await send("post", "/api/ai/chat", 300).expect(413);
    });

    test("other routes keep the 32 KB limit", async () => {
        await send("patch", "/api/users/me", 40).expect(413);
        await send("post", "/api/v1/auth/login", 40).expect(413);
    });

    test("another content type does not get around the limit", async () => {
        await send("post", "/api/ai/chat", 300, "text/plain").expect(413);
    });
});

describe("Streaming", () => {
    test("each piece reaches the client before the next one is sent", async () => {
        let service;
        ai.answer = (res) => {
            service = res;
            res.write("one");
        };

        const res = await chat();
        const reader = res.body.getReader();
        const readText = async () => Buffer.from((await reader.read()).value).toString();

        expect(res.headers.get("content-type")).toBe("text/event-stream");
        expect(await readText()).toBe("one");
        service.write("two"); // sent only after "one" has arrived at the client
        expect(await readText()).toBe("two");
        service.end();
        expect((await reader.read()).done).toBe(true);
    });

    test("an answer may take longer than the timeout while pieces keep coming", async () => {
        ai.answer = async (res) => {
            for (let i = 0; i < 6; i++) {
                res.write(String(i));
                await sleep(AI_TIMEOUT_MS / 2);
            }
            res.end();
        };
        expect(await (await chat()).text()).toBe("012345");
    });

    test("a service that never starts answering gives a 504", async () => {
        ai.answer = () => {};
        const res = await chat();
        expect(res.status).toBe(504);
        expect(await res.json()).toMatchObject({ success: false, message: "Service took too long to respond" });
    });

    test.each([
        ["goes silent", () => {}, 504],
        ["dies", (res) => setTimeout(() => res.destroy(), 50), 502],
    ])("the client can tell the answer is incomplete when the service %s halfway", async (_name, fail, status) => {
        ai.answer = (res) => {
            res.write("half");
            fail(res);
        };

        const res = await chat();
        let received = "";
        const readAll = async () => {
            for await (const chunk of res.body) received += Buffer.from(chunk);
        };

        await expect(readAll()).rejects.toThrow("terminated");
        expect(received).toBe("half");
        const requestId = res.headers.get("x-request-id");
        await stack.waitUntil(() => stack.findErrorLog(requestId), "the error log");
        expect(stack.findErrorLog(requestId).statusCode).toBe(status);
    });

    test("the call to the service is stopped when the client leaves", async () => {
        let closed;
        ai.answer = (res) => {
            closed = once(res, "close");
            // Keeps talking, so only the client leaving can end this answer.
            const timer = setInterval(() => res.write("more"), 50);
            res.on("close", () => clearInterval(timer));
        };

        const client = new AbortController();
        await chat({ signal: client.signal });
        client.abort();

        await closed;
    });
});

describe("Chat requests", () => {
    test("the gateway chooses the model and drops unknown fields", async () => {
        await call("post", "/api/ai/chat")
            .send({ model: "expensive", n: 100, messages: [{ role: "user", content: "hi", extra: 1 }] })
            .expect(200);

        expect(JSON.parse(ai.requests.at(-1).body)).toEqual({
            model: "test-model",
            stream: true,
            stream_options: { include_usage: true },
            max_tokens: 1000,
            ...CHAT,
        });
    });

    test.each([
        ["no body", undefined],
        ["no messages", {}],
        ["an empty list", { messages: [] }],
        ["a message that is not an object", { messages: ["hi"] }],
        ["a system message", { messages: [{ role: "system", content: "hi" }] }],
        ["empty content", { messages: [{ role: "user", content: " " }] }],
        ["content that is not text", { messages: [{ role: "user", content: ["hi"] }] }],
        ["too many messages", { messages: Array(51).fill(CHAT.messages[0]) }],
    ])("%s is rejected before it reaches the model", async (_name, body) => {
        const before = ai.requests.length;
        const res = await call("post", "/api/ai/chat").send(body).expect(400);
        expect(res.body.message).toBe("Validation failed");
        expect(ai.requests).toHaveLength(before);
    });

    test.each([401, 404, 500])("a %i from the model service becomes a 502 with the reason in the log", async (status) => {
        ai.answer = (res) => {
            res.statusCode = status;
            res.end("model not found");
        };

        const res = await call("post", "/api/ai/chat").send(CHAT).expect(502);

        expect(res.body.message).toBe("Service unavailable");
        expect(stack.findErrorLog(res.body.requestId).cause).toContain(`test-model answered ${status}: model not found`);
    });

    test("the API key is sent to the model service instead of the user's token", async () => {
        const withKey = await startStack({ AI_SERVICE_URL: ai.url, AI_API_KEY: "secret-key" });
        try {
            const login = await request(withKey.url)
                .post("/api/v1/auth/login")
                .send({ email: "test@example.com", password: "password123" });
            await request(withKey.url)
                .post("/api/ai/chat")
                .auth(login.body.data.accessToken, { type: "bearer" })
                .send(CHAT)
                .expect(200);
            expect(ai.requests.at(-1).headers.authorization).toBe("Bearer secret-key");
        } finally {
            await withKey.stop();
        }
    });
});

describe("Private data", () => {
    test("the AI service gets no token, cookie, IP or identity", async () => {
        await call("post", "/api/ai/chat")
            .set({ Cookie: "a=b", "X-Forwarded-For": "203.0.113.1", "X-Internal-Token": "x" })
            .send(CHAT)
            .expect(200);

        const { url, headers } = ai.requests.at(-1);
        expect(url).toBe("/chat/completions");
        const names = Object.keys(headers);
        for (const name of ["authorization", "cookie", "x-forwarded-for", "x-internal-token"]) {
            expect(names).not.toContain(name);
        }
        expect(names.filter((name) => name.startsWith("x-authenticated"))).toEqual([]);
    });

    test("emails and phone numbers are hidden from the model in every message", async () => {
        await call("post", "/api/ai/chat")
            .send({
                messages: [
                    { role: "user", content: "I am asha@example.com" },
                    { role: "assistant", content: "Hello asha@example.com" },
                    { role: "user", content: "Call +91 98765 43210 on 2026-12-28" },
                ],
            })
            .expect(200);

        expect(JSON.parse(ai.requests.at(-1).body).messages).toEqual([
            { role: "user", content: "I am [EMAIL]" },
            { role: "assistant", content: "Hello [EMAIL]" },
            { role: "user", content: "Call [PHONE] on 2026-12-28" },
        ]);
    });

    test("the User Service still gets the shared secret and the user", async () => {
        await call("get", "/api/users/me?fresh").set("X-Authenticated-User-Role", "ADMIN").expect(200);

        expect(stack.userService.requests.at(-1).headers).toMatchObject({
            "x-internal-token": INTERNAL_TOKEN,
            "x-authenticated-user-id": stack.userService.user.id,
            "x-authenticated-user-role": "USER",
        });
    });
});
