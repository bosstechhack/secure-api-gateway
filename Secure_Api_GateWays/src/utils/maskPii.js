// Hides emails and phone numbers before a text goes to the model. These are only patterns, so
// they miss unusual spellings. See "What the masker does not catch" in the README.

// Every repeat has a maximum length. Without one, a long text without any "@" could keep the
// gateway busy for about a minute.
const RULES = [
    // name@domain.ending
    { label: "EMAIL", pattern: /[\p{L}\p{N}._%+-]{1,64}@(?:[\p{L}\p{N}-]{1,63}\.){1,8}\p{L}{2,24}/gu },

    // "+" and 8 to 15 digits: +44 20 7946 0958
    { label: "PHONE", pattern: /(?<![\p{L}\p{N}])\+\d(?:[ .()-]{0,2}\d){7,14}(?!\d)/gu },

    // Indian mobile: 10 digits, the first is 6 to 9. In front there can be 0, 91 or 0091.
    { label: "PHONE", pattern: /(?<![\p{L}\p{N}])(?:(?:00)?91[ -]?|0)?[6-9](?:[ -]?\d){9}(?!\d)/gu },

    // Indian landline: area code with 0, then 6 to 8 digits: 0481-2345678
    { label: "PHONE", pattern: /(?<![\p{L}\p{N}])0\d{2,4}[ -]\d{3,4}[ -]?\d{3,4}(?!\d)/gu },

    // US style: (415) 555-0132 or 415-555-0132
    { label: "PHONE", pattern: /(?<![\p{L}\p{N}])\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)/gu },
];

// Returns the masked text, and what was hidden (for counting; never log the values).
function maskPii(text) {
    const found = [];
    for (const { label, pattern } of RULES) {
        text = text.replace(pattern, (value) => {
            found.push({ label, value });
            return `[${label}]`;
        });
    }
    return { text, found };
}

module.exports = maskPii;
