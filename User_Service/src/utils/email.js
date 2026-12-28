const validator = require("validator");

// Must match the gateway (trim + normalizeEmail in auth.validation.js), which cleans the address
// on every register and login. For example, it removes the dots from a Gmail address. An account
// saved under any other spelling can never be found again.
function normalizeEmail(value) {
    const email = String(value ?? "").trim();
    if (!validator.isEmail(email)) throw new Error("Invalid email address");
    return validator.normalizeEmail(email);
}

module.exports = { normalizeEmail };
