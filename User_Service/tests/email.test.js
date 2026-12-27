const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeEmail } = require("../src/utils/email");

for (const [input, expected] of [
    ["first.last@gmail.com", "firstlast@gmail.com"],
    ["First.Last+admin@googlemail.com", "firstlast@gmail.com"],
    ["  Admin.User@Example.com ", "admin.user@example.com"],
]) {
    test(`"${input}" is stored as ${expected}, the form the gateway logs in with`, () => {
        assert.equal(normalizeEmail(input), expected);
    });
}

test("an invalid address is refused", () => {
    assert.throws(() => normalizeEmail("not-an-email"), /Invalid email address/);
    assert.throws(() => normalizeEmail(undefined), /Invalid email address/);
});
