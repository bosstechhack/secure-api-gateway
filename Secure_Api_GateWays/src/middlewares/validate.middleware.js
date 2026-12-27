const { validationResult } = require("express-validator");

function validate(req, res, next) {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: "Validation failed",
            // Leave out express-validator's "value" field: it would send the password back.
            errors: errors.array().map(({ msg, path, location }) => ({ msg, path, location })),
            requestId: req.requestId,
        });
    }

    next();
}

module.exports = validate;