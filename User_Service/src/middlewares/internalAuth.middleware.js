const token = process.env.INTERNAL_SERVICE_TOKEN;

function requireInternalToken(req, res, next) {
    if (token && req.get("x-internal-token") !== token) {
        // The code lets the gateway tell a wrong shared secret apart from a wrong user password.
        return res.status(401).json({ success: false, message: "Unauthorized", code: "INVALID_INTERNAL_TOKEN" });
    }
    next();
}

module.exports = requireInternalToken;
