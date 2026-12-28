const test = require("node:test");
const assert = require("node:assert/strict");

process.env.INTERNAL_SERVICE_TOKEN = "right-secret";
const requireInternalToken = require("../src/middlewares/internalAuth.middleware");

function call(token) {
    const result = { passed: false };
    const req = { get: (name) => (name === "x-internal-token" ? token : undefined) };
    const res = {
        status(code) { result.status = code; return this; },
        json(body) { result.body = body; return this; },
    };
    requireInternalToken(req, res, () => { result.passed = true; });
    return result;
}

test("the right secret passes", () => {
    assert.equal(call("right-secret").passed, true);
});

for (const token of ["wrong-secret", undefined]) {
    test(`secret "${token}" is refused with the code the gateway looks for`, () => {
        const { passed, status, body } = call(token);
        assert.equal(passed, false);
        assert.equal(status, 401);
        assert.equal(body.code, "INVALID_INTERNAL_TOKEN");
    });
}
