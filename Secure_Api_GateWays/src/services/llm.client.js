const { ai } = require("../config/services");

// Asks one model and hands over its answer piece by piece. Throws if the model cannot be reached,
// answers with an error, or is silent for too long. The model service only sees what is sent here,
// so it never gets the user's token, cookies or IP.
async function* streamAnswer(model, messages, { requestId, clientLeft }) {
    const tooSlow = new AbortController();
    const startTimer = (ms) =>
        setTimeout(() => tooSlow.abort(new DOMException(`${model.name} was silent for ${ms}ms`, "TimeoutError")), ms);

    let timer = startTimer(ai.firstPieceTimeoutMs);
    try {
        const headers = {
            "Content-Type": "application/json",
            "Accept-Encoding": "identity", // compression could hold pieces back
            "X-Request-ID": requestId,
        };
        if (model.apiKey) headers.Authorization = `Bearer ${model.apiKey}`;

        const response = await fetch(`${model.url}/chat/completions`, {
            method: "POST",
            headers,
            body: JSON.stringify({
                model: model.name,
                messages,
                stream: true,
                stream_options: { include_usage: true }, // report the token count at the end
                max_tokens: ai.maxAnswerTokens,
            }),
            signal: AbortSignal.any([tooSlow.signal, clientLeft]), // either one stops the call
        });
        if (!response.ok) {
            const reason = (await response.text()).slice(0, 500);
            throw new Error(`${model.name} answered ${response.status}: ${reason}`);
        }

        let gotPiece = false;
        for await (const piece of response.body) {
            gotPiece = true;
            clearTimeout(timer); // the time the user needs to read this piece does not count
            yield piece;
            timer = startTimer(ai.timeoutMs);
        }
        if (!gotPiece) throw new Error(`${model.name} sent an empty answer`);
    } finally {
        clearTimeout(timer);
    }
}

module.exports = { streamAnswer };
