const { body } = require("express-validator");

const registerValidation = [
    body("name")
        .trim()
        .notEmpty()
        .withMessage("Name is required")
        .isLength({ max: 100 })
        .withMessage("Name must be at most 100 characters"),

    body("email")
        .trim()
        .normalizeEmail()
        .isEmail()
        .withMessage("Invalid email"),

    body("password")
        .isLength({ min: 8, max: 72 })
        .withMessage("Password must be between 8 and 72 characters"),
];
const loginValidation = [
    body("email")
        .trim()
        .normalizeEmail()
        .isEmail()
        .withMessage("Invalid email"),

    body("password")
        .notEmpty()
        .withMessage("Password is required")
        .isLength({ max: 72 })
        .withMessage("Password must be at most 72 characters"),
];

module.exports = {
    registerValidation,
    loginValidation,
};
