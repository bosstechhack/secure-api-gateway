// Compares the masker with the 100 labelled sentences. Print the table with: npm run pii-report
const maskPii = require("../../src/utils/maskPii");
const examples = require("../data/pii-examples.json");

// A hit counts only if exactly the labelled text was hidden. Hiding half of a phone number
// counts as one miss and one wrong hit.
function scoreLabel(label, field) {
    const score = { hits: 0, missed: [], wrong: [] };
    for (const example of examples) {
        const expected = [...example[field]];
        for (const { label: foundLabel, value } of maskPii(example.text).found) {
            if (foundLabel !== label) continue;
            const index = expected.indexOf(value);
            if (index === -1) {
                score.wrong.push(value);
            } else {
                score.hits++;
                expected.splice(index, 1);
            }
        }
        score.missed.push(...expected);
    }
    score.precision = score.hits / (score.hits + score.wrong.length); // of what we hid, how much was right
    score.recall = score.hits / (score.hits + score.missed.length); // of what is there, how much we hid
    return score;
}

function scoreMasker() {
    const clean = examples.filter(({ emails, phones }) => emails.length + phones.length === 0);
    return {
        email: scoreLabel("EMAIL", "emails"),
        phone: scoreLabel("PHONE", "phones"),
        clean: clean.length,
        cleanButChanged: clean.map(({ text }) => text).filter((text) => maskPii(text).found.length > 0),
    };
}

function printReport() {
    const { email, phone, clean, cleanButChanged } = scoreMasker();
    const row = ({ hits, missed, wrong, precision, recall }) => ({
        hidden: hits,
        missed: missed.length,
        "wrongly hidden": wrong.length,
        precision: `${(precision * 100).toFixed(1)}%`,
        recall: `${(recall * 100).toFixed(1)}%`,
    });
    console.table({ email: row(email), phone: row(phone) });
    console.log(`Clean sentences changed by mistake: ${cleanButChanged.length} of ${clean}\n`);
    console.log("Missed:", [...email.missed, ...phone.missed]);
    console.log("Wrongly hidden:", [...email.wrong, ...phone.wrong]);
}

if (require.main === module) printReport();

module.exports = { scoreMasker };
