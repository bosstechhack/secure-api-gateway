// Checks what each chat costs the user, and that the daily limit holds.
const request = require("supertest");
const { createClient } = require("redis");
const { startStack, startFakeAiService, REDIS_URL } = require("./helpers/stack");

jest.setTimeout(20000);

const LIMIT = 1000;
const MAX_ANSWER = 100;
const CHAT = { messages: [{ role: "user", content: "hi" }] };
const PROMPT_ESTIMATE = Math.ceil(JSON.stringify(CHAT.messages).length / 4);
let ai;
let stack;
let redis;
let token;

beforeAll(async () => {
    ai = await startFakeAiService();
    stack = await startStack({
        AI_SERVICE_URL: ai.url,
        AI_DAILY_TOKEN_LIMIT: String(LIMIT),
        AI_MAX_ANSWER_TOKENS: String(MAX_ANSWER),
        AI_FIRST_PIECE_TIMEOUT_MS: "500",
    });
    redis = createClient({ url: REDIS_URL.href });
    await redis.connect();
    const res = await request(stack.url)
        .post("/api/v1/auth/login")
        .send({ email: "test@example.com", password: "password123" })
        .expect(200);
    token = res.body.data.accessToken;
});

afterAll(async () => {
    await redis?.close();
    await stack?.stop();
    ai?.stop();
});

beforeEach(async () => {
    ai.requests.length = 0;
    await redis.del(key());
});

const key = (date = new Date()) => `ai_tokens:${stack.userService.user.id}:${date.toISOString().slice(0, 10)}`;
const used = async () => Number(await redis.get(key()));
const expectUsed = (tokens) => stack.waitUntil(async () => (await used()) === tokens, `${tokens} used tokens`, 3000);

function chat(options = {}) {
    return fetch(`${stack.url}/api/ai/chat`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(CHAT),
        ...options,
    });
}

const word = 'data: {"choices":[{"delta":{"content":"नमस्ते "}}]}\n\n';
const report = (total) => `data: {"choices":[],"usage":{"total_tokens":${total}}}\n\ndata: [DONE]\n\n`;

test("the user is charged the number that the model reports", async () => {
    ai.answer = (res) => res.end(word + word + report(42));
    await (await chat()).text();
    await expectUsed(42);
    await (await chat()).text();
    await expectUsed(84);
    expect(await redis.ttl(key())).toBeGreaterThan(0);
});

test("the report is found even if the network splits it", async () => {
    const answer = Buffer.from(word + report(42));
    ai.answer = async (res) => {
        for (let i = 0; i < answer.length; i += 7) {
            res.write(answer.subarray(i, i + 7));
            await new Promise((resolve) => setTimeout(resolve, 2));
        }
        res.end();
    };
    expect(await (await chat()).text()).toBe(answer.toString());
    await expectUsed(42);
});

test("the highest possible cost is reserved while the model is answering", async () => {
    let service;
    ai.answer = (res) => {
        service = res;
        res.write(word);
    };
    const res = await chat();
    expect(await used()).toBe(PROMPT_ESTIMATE + MAX_ANSWER);
    service.end(report(42));
    await res.text();
    await expectUsed(42);
});

test("a user without enough tokens gets a 429 and the model is not called", async () => {
    await redis.set(key(), LIMIT - MAX_ANSWER);

    const res = await chat();

    expect(res.status).toBe(429);
    expect((await res.json()).message).toContain("Not enough AI tokens left today");
    const retryAfter = Number(res.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(24 * 60 * 60);
    expect(ai.requests).toHaveLength(0);
    expect(await used()).toBe(LIMIT - MAX_ANSWER); // a rejected request costs nothing
});

test("many requests at once cannot get past the limit", async () => {
    ai.answer = (res) => setTimeout(() => res.end(word + report(PROMPT_ESTIMATE + MAX_ANSWER)), 200);

    const statuses = await Promise.all(Array.from({ length: 30 }, async () => {
        const res = await chat();
        await res.text();
        return res.status;
    }));

    const possible = Math.floor(LIMIT / (PROMPT_ESTIMATE + MAX_ANSWER));
    expect(statuses.filter((status) => status === 200)).toHaveLength(possible);
    expect(statuses.filter((status) => status === 429)).toHaveLength(30 - possible);
    await expectUsed(possible * (PROMPT_ESTIMATE + MAX_ANSWER));
});

test("leaving in the middle of an answer still costs an estimate", async () => {
    ai.answer = (res) => res.write(word + word + word);
    const client = new AbortController();
    const res = await chat({ signal: client.signal });
    await res.body.getReader().read();
    client.abort();
    await expectUsed(PROMPT_ESTIMATE + 3);
});

test("a chat that no model could answer costs nothing", async () => {
    ai.answer = (res) => {
        res.statusCode = 500;
        res.end();
    };
    expect((await chat()).status).toBe(502);
    await expectUsed(0);
});

test("yesterday's tokens do not count today", async () => {
    const yesterday = key(new Date(Date.now() - 24 * 60 * 60 * 1000));
    await redis.set(yesterday, LIMIT, { EX: 60 });
    ai.answer = (res) => res.end(word + report(42));
    expect((await chat()).status).toBe(200);
    await expectUsed(42);
});
