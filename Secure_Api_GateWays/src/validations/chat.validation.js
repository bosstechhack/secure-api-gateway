const { body } = require("express-validator");

const chatValidation = [
    body("messages")
        .isArray({ min: 1, max: 50 })
        .withMessage("messages must be a list of 1 to 50 messages"),

    body("messages.*.role")
        .isIn(["user", "assistant"])
        .withMessage("role must be user or assistant"),

    body("messages.*.content")
        .isString()
        .withMessage("content must be text")
        .trim()
        .notEmpty()
        .withMessage("content is required"),
];

module.exports = { chatValidation };
