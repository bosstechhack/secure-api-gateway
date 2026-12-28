// Breaks the main model in different ways and checks who answers.
const request = require("supertest");
const { startStack, startFakeAiService, freePort } = require("./helpers/stack");

jest.setTimeout(20000);

const CHAT = { messages: [{ role: "user", content: "hi" }] };
let main;
let backup;
let stack;
let token;

beforeAll(async () => {
    main = await startFakeAiService();
    backup = await startFakeAiService();
    stack = await startStack({
        AI_SERVICE_URL: main.url,
        AI_MODEL: "main",
        AI_API_KEY: "main-key",
        AI_BACKUP_SERVICE_URL: backup.url,
        AI_BACKUP_MODEL: "backup",
        AI_BACKUP_API_KEY: "backup-key",
        AI_FIRST_PIECE_TIMEOUT_MS: "300",
        AI_TIMEOUT_MS: "1000",
    });
    token = await login(stack);
});

afterAll(async () => {
    await stack?.stop();
    main?.stop();
    backup?.stop();
});

beforeEach(() => {
    main.requests.length = 0;
    backup.requests.length = 0;
    main.answer = (res) => res.end("from main");
    backup.answer = (res) => res.end("from backup");
});

async function login({ url }) {
    const res = await request(url)
        .post("/api/v1/auth/login")
        .send({ email: "test@example.com", password: "password123" })
        .expect(200);
    return res.body.data.accessToken;
}

function chat(url = stack.url, accessToken = token) {
    return fetch(`${url}/api/ai/chat`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(CHAT),
    });
}

const never = () => {};
const fail = (res) => {
    res.statusCode = 500;
    res.end("out of memory");
};

test("the backup is not called while the main model works", async () => {
    const res = await chat();
    expect(await res.text()).toBe("from main");
    expect(res.headers.get("x-ai-model")).toBe("main");
    expect(backup.requests).toHaveLength(0);
});

test.each([
    ["answers with an error", fail, "out of memory"],
    ["never answers", never, "silent for 300ms"],
    ["sends headers but no words", (res) => res.flushHeaders(), "silent for 300ms"],
    ["dies before the first word", (res) => { res.flushHeaders(); setTimeout(() => res.destroy(), 50); }, "terminated"],
    ["sends an empty answer", (res) => res.end(), "empty answer"],
])("the backup answers when the main model %s", async (_name, answer, reason) => {
    main.answer = answer;

    const res = await chat();

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("from backup");
    expect(res.headers.get("x-ai-model")).toBe("backup");
    expect(stack.findWarning(res.headers.get("x-request-id"))).toMatchObject({
        model: "main",
        error: expect.stringContaining(reason),
    });
});

test("the backup answers when nothing is listening at the main address", async () => {
    const other = await startStack({
        AI_SERVICE_URL: `http://127.0.0.1:${await freePort()}`,
        AI_BACKUP_SERVICE_URL: backup.url,
    });
    try {
        const res = await chat(other.url, await login(other));
        expect(await res.text()).toBe("from backup");
        expect(other.findWarning(res.headers.get("x-request-id")).cause).toContain("ECONNREFUSED");
    } finally {
        await other.stop();
    }
});

test("each model gets the same messages, but its own name and key", async () => {
    main.answer = fail;
    await (await chat()).text();

    const seen = [main, backup].map(({ requests }) => {
        const { model, messages } = JSON.parse(requests[0].body);
        return [requests[0].headers.authorization, model, messages];
    });
    expect(seen).toEqual([
        ["Bearer main-key", "main", CHAT.messages],
        ["Bearer backup-key", "backup", CHAT.messages],
    ]);
});

test("the backup is not mixed into an answer that has already started", async () => {
    main.answer = (res) => {
        res.write("half");
        setTimeout(() => res.destroy(), 50);
    };

    const res = await chat();

    expect(res.headers.get("x-ai-model")).toBe("main");
    await expect(res.text()).rejects.toThrow("terminated");
    expect(backup.requests).toHaveLength(0);
});

test("the backup is not called when the user leaves", async () => {
    main.answer = never;
    const leaving = request(stack.url).post("/api/ai/chat").auth(token, { type: "bearer" }).send(CHAT).timeout(100);
    await expect(leaving).rejects.toThrow("Timeout");
    await new Promise((resolve) => setTimeout(resolve, 500)); // longer than the first-piece timeout
    expect(main.requests).toHaveLength(1);
    expect(backup.requests).toHaveLength(0);
});

test.each([
    ["answers with an error", fail, 502],
    ["never answers", never, 504],
])("the user gets a clear error when both fail and the backup %s", async (_name, answer, status) => {
    main.answer = fail;
    backup.answer = answer;

    const res = await chat();

    expect(res.status).toBe(status);
    const body = await res.json();
    expect(body).toMatchObject({ success: false, requestId: expect.any(String) });
    expect(stack.findErrorLog(body.requestId)).toBeDefined();
});
