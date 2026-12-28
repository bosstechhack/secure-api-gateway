const { once } = require("node:events");
const { ai } = require("../config/services");
const llm = require("../services/llm.client");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");

// Sends the headers. After this the answer has started, and we can no longer change our mind.
function startStream(res, model) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("X-AI-Model", model.name);
    res.flushHeaders();
}

// Tries the models in order until one answers.
async function chat(req, res) {
    // Copy only the fields we know, so the client cannot switch on other options.
    const messages = req.body.messages.map(({ role, content }) => ({ role, content }));

    const client = new AbortController();
    res.on("close", () => client.abort()); // the user left, so the model can stop too

    let failure;
    for (const model of ai.models) {
        try {
            const answer = llm.streamAnswer(model, messages, { requestId: req.requestId, clientLeft: client.signal });
            for await (const piece of answer) {
                if (!res.headersSent) startStream(res, model);
                // write() returns false when the user reads slowly. Then wait, but not forever.
                if (!res.write(piece)) {
                    await once(res, "drain", {
                        signal: AbortSignal.any([client.signal, AbortSignal.timeout(ai.timeoutMs)]),
                    });
                }
            }
            return res.end();
        } catch (error) {
            if (res.destroyed) return; // the user left, so nobody needs an answer
            failure = error;
            // Part of the answer is already with the user. A second model would start a new
            // answer in the middle of the first one, so stop here.
            if (res.headersSent) break;
            logger.warn("Model failed", { requestId: req.requestId, model: model.name, error: error.stack, cause: error.cause?.stack });
        }
    }

    // If the answer had already started, Express cuts the connection instead of sending this error,
    // so the client can tell that the answer is incomplete.
    throw failure.name === "TimeoutError"
        ? new AppError("Service took too long to respond", 504, { cause: failure })
        : new AppError("Service unavailable", 502, { cause: failure });
}

module.exports = { chat };
