let accessToken = null;
let refreshToken = null;
let savedToken = null; // kept to show that a token dies after logout

const $ = (id) => document.getElementById(id);
$("email").value = `demo${Date.now()}@example.com`;

// Call the gateway and print what came back.
async function call(label, method, url, { body, token = accessToken, headers = {} } = {}) {
    const options = { method, headers: { ...headers } };
    if (body) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }
    if (token) options.headers.Authorization = `Bearer ${token}`;

    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    const cache = res.headers.get("X-Cache");
    $("out").textContent =
        `${label}\n${method} ${url} -> ${res.status}\n` +
        (cache ? `X-Cache: ${cache}\n` : "") +
        `X-Request-ID: ${res.headers.get("X-Request-ID")}\n\n${JSON.stringify(data, null, 2)}`;
    return { res, data };
}

function setTokens(data) {
    accessToken = data?.accessToken || null;
    refreshToken = data?.refreshToken || null;
    $("token").textContent = accessToken ? accessToken.slice(0, 40) + "..." : "(not logged in)";
}

const credentials = () => ({ email: $("email").value, password: $("password").value });

$("register").onclick = () => call("Register", "POST", "/api/v1/auth/register", { body: { name: $("name").value, ...credentials() } });

$("login").onclick = async () => {
    const { data } = await call("Log in", "POST", "/api/v1/auth/login", { body: credentials(), token: null });
    setTokens(data.data);
};

$("refresh").onclick = async () => {
    const { data } = await call("Refresh token", "POST", "/api/v1/auth/refresh", { body: { refreshToken }, token: null });
    setTokens(data.data);
};

$("logout").onclick = async () => {
    savedToken = accessToken;
    await call("Log out", "POST", "/api/v1/auth/logout");
    setTokens(null);
};

$("profile").onclick = () => call("My profile", "GET", "/api/users/me");

let currentChat = null; // lets the Stop button end the running chat

$("ask").onclick = async () => {
    currentChat?.abort();
    const chat = new AbortController();
    currentChat = chat;
    $("answer").textContent = "";
    $("model").textContent = "...";

    try {
        const res = await fetch("/api/ai/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({ messages: [{ role: "user", content: $("question").value }] }),
            signal: chat.signal,
        });
        $("model").textContent = res.headers.get("X-AI-Model") || "-";
        if (!res.ok) {
            $("answer").textContent = `${res.status}: ${(await res.json()).message}`;
            return;
        }
        await showAnswer(res.body);
    } catch (error) {
        if (chat !== currentChat) return; // a newer question has taken over the box
        $("answer").textContent += error.name === "AbortError" ? "\n(stopped)" : "\n(the answer was cut off)";
    }
};

$("stop").onclick = () => currentChat?.abort();

// The answer is a stream of lines like: data: {"choices":[{"delta":{"content":"Hello"}}]}
async function showAnswer(stream) {
    const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
    let unfinishedLine = "";
    while (true) {
        const { done, value } = await reader.read();
        if (done) return;
        const lines = (unfinishedLine + value).split("\n");
        unfinishedLine = lines.pop(); // the rest of this line comes with the next piece
        for (const line of lines) {
            if (!line.startsWith("data: {")) continue;
            const { choices } = JSON.parse(line.slice("data: ".length));
            $("answer").textContent += choices[0]?.delta.content || "";
        }
    }
}

$("noToken").onclick = () => call("No token", "GET", "/api/users/me", { token: null });

$("fakeAdmin").onclick = () =>
    call("Fake ADMIN header (the gateway ignores it)", "GET", "/api/users", { headers: { "x-authenticated-user-role": "ADMIN" } });

$("oldToken").onclick = () => call("Token used after logout", "GET", "/api/users/me", { token: savedToken });

$("burst").onclick = async () => {
    const results = await Promise.all(Array.from({ length: 120 }, () => fetch("/api/v1/auth/me").then((r) => r.status)));
    const count = (code) => results.filter((status) => status === code).length;
    $("out").textContent = `120 quick requests\n\n401 (no token): ${count(401)}\n429 (rate limited): ${count(429)}`;
};
