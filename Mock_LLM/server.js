// A pretend LLM for development and tests. It needs no packages, no GPU and no download.
// It speaks the same format as Ollama and OpenAI: POST /v1/chat/completions, streamed as
// lines of "data: {...}" with "data: [DONE]" at the end.
const http = require("node:http");
const { setTimeout: sleep } = require("node:timers/promises");

const port = Number(process.env.PORT) || 8080;
const WORD_DELAY_MS = 100;

const server = http.createServer(async (req, res) => {
    if (req.url === "/health") return res.end("ok");
    if (req.method !== "POST" || req.url !== "/v1/chat/completions") {
        res.statusCode = 404;
        return res.end();
    }

    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) body += chunk;
    const { model, messages, max_tokens: maxTokens } = JSON.parse(body);
    const words = `This is the mock model. You said: ${messages.at(-1).content}`.split(" ").slice(0, maxTokens);

    res.setHeader("Content-Type", "text/event-stream");
    const send = (chunk) => res.write(`data: ${JSON.stringify({ object: "chat.completion.chunk", model, ...chunk })}\n\n`);
    for (const word of words) {
        if (res.destroyed) return; // the client left, so stop "thinking"
        send({ choices: [{ index: 0, delta: { content: `${word} ` } }] });
        await sleep(WORD_DELAY_MS);
    }
    // Real models count tokens. The mock counts words, which is close enough.
    const promptTokens = messages.map((message) => message.content).join(" ").split(" ").length;
    send({
        choices: [],
        usage: { prompt_tokens: promptTokens, completion_tokens: words.length, total_tokens: promptTokens + words.length },
    });
    res.end("data: [DONE]\n\n");
});

server.listen(port, () => console.log(`Mock LLM listening on port ${port}`));
