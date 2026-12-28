const maskPii = require("../src/utils/maskPii");
const { scoreMasker } = require("./helpers/piiScore");

test("only the private part of a sentence is replaced", () => {
    expect(maskPii("Mail asha@example.com or call 98765 43210.").text).toBe("Mail [EMAIL] or call [PHONE].");
    expect(maskPii("What is an API gateway?").text).toBe("What is an API gateway?");
});

// The scores when the masker was written. A change to the patterns must not make them worse.
test("the scores on the 100 labelled sentences do not get worse", () => {
    const { email, phone, cleanButChanged } = scoreMasker();
    expect(email.precision).toBeGreaterThanOrEqual(29 / 31);
    expect(email.recall).toBeGreaterThanOrEqual(29 / 33);
    expect(phone.precision).toBeGreaterThanOrEqual(34 / 40);
    expect(phone.recall).toBeGreaterThanOrEqual(34 / 39);
    expect(cleanButChanged.length).toBeLessThanOrEqual(6);
});

test.each(["a", "9", "9 ", "a@", "a.", "000-", "+1("])("a 256 KB text of %j does not block the gateway", (part) => {
    const text = part.repeat((256 * 1024) / part.length);
    const start = performance.now();
    maskPii(text);
    expect(performance.now() - start).toBeLessThan(2000);
});
