// Watches an answer on its way to the user and works out how many tokens it cost.
class AnswerMeter {
    chunks = 0; // each chunk holds about one token
    reported = null; // the total that the model reports in its last chunk

    #decoder = new TextDecoder();
    #unfinishedLine = "";

    // A piece from the network can end in the middle of a line, so keep the rest for the next one.
    read(piece) {
        const lines = (this.#unfinishedLine + this.#decoder.decode(piece, { stream: true })).split("\n");
        this.#unfinishedLine = lines.pop();
        for (const line of lines) this.#readLine(line);
    }

    #readLine(line) {
        if (!line.startsWith("data: {")) return; // an empty line or "data: [DONE]"
        this.chunks++;
        try {
            const total = JSON.parse(line.slice("data: ".length)).usage?.total_tokens;
            if (Number.isInteger(total)) this.reported = total;
        } catch {
            // The user gets the line as it is. Only our count misses it.
        }
    }
}

module.exports = AnswerMeter;
