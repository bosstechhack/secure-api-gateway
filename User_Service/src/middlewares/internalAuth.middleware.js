const token = process.env.INTERNAL_SERVICE_TOKEN;

function requireInternalToken(req, res, next) {
    if (token && req.get("x-internal-token") !== token) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    next();
}

module.exports = requireInternalToken;
