const config = require("../config/env");
const validate = require("./validate.middleware");
const { chatValidation } = require("../validations/chat.validation");

// Builds a new body instead of passing the client's body on. This way the client
// cannot pick another model or switch on options that we did not plan for.
function buildModelRequest(req, res, next) {
    req.body = {
        model: config.aiModel,
        messages: req.body.messages.map(({ role, content }) => ({ role, content })),
        stream: true,
    };
    next();
}

module.exports = [...chatValidation, validate, buildModelRequest];
