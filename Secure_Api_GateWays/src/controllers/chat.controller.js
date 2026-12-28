const { once } = require("node:events");
const { ai } = require("../config/services");
const llm = require("../services/llm.client");
const tokenLimit = require("../services/tokenLimit.service");
const AnswerMeter = require("../utils/answerMeter");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const maskPii = require("../utils/maskPii");

// Sends the headers. After this the answer has started, and we can no longer change our mind.
function startStream(res, model) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("X-AI-Model", model.name);
    res.flushHeaders();
}

async function chat(req, res) {
    // Copy only the fields we know, so the client cannot switch on other options. From here on
    // there is only the masked text, so no model and no log can see the hidden values.
    const messages = req.body.messages.map(({ role, content }) => ({ role, content: maskPii(content).text }));

    const reservation = await tokenLimit.reserve(req.user.id, messages);
    if (!reservation) {
        res.setHeader("Retry-After", tokenLimit.secondsUntilReset());
        throw new AppError("Not enough AI tokens left today. The limit resets at 00:00 UTC.", 429);
    }

    const meter = new AnswerMeter();
    try {
        await sendAnswer(req, res, messages, meter);
    } finally {
        await chargeTokens(req, res, reservation, meter);
    }
}

async function chargeTokens(req, res, reservation, meter) {
    let used = 0; // no model answered, so the user pays nothing
    if (meter.reported !== null) {
        used = meter.reported;
    } else if (meter.chunks > 0 || res.destroyed) {
        // The answer was cut off before the report, for example because the user left.
        used = reservation.promptTokens + meter.chunks;
    }

    try {
        await tokenLimit.settle(reservation, used);
        logger.info("AI tokens used", { requestId: req.requestId, userId: req.user.id, tokens: used });
    } catch (error) {
        // The user already has the answer. The higher reserved number stays until tomorrow.
        logger.error("Could not correct the token count", { requestId: req.requestId, error: error.stack });
    }
}

// Tries the models in order until one answers.
async function sendAnswer(req, res, messages, meter) {
    const client = new AbortController();
    res.on("close", () => client.abort()); // the user left, so the model can stop too
    if (res.destroyed) client.abort(); // already gone before we started listening

    let failure;
    for (const model of ai.models) {
        try {
            const answer = llm.streamAnswer(model, messages, { requestId: req.requestId, clientLeft: client.signal });
            for await (const piece of answer) {
                if (!res.headersSent) startStream(res, model);
                meter.read(piece);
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
