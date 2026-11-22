const userService = require("../services/user.service");

async function register(req, res, next) {
    try {
        const { name, email, password } = req.body;
        if (
            typeof name !== "string" || !name.trim() || name.trim().length > 100 ||
            typeof email !== "string" || email.length > 255 || !/^\S+@\S+\.\S+$/.test(email) ||
            typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72
        ) {
            return res.status(400).json({ success: false, message: "Invalid registration details" });
        }
        const user = await userService.register(req.body);
        res.status(201).json({ success: true, data: user });
    } catch (error) {
        next(error);
    }
}

async function authenticate(req, res, next) {
    try {
        if (
            typeof req.body.email !== "string" || typeof req.body.password !== "string" ||
            Buffer.byteLength(req.body.password, "utf8") > 72
        ) {
            return res.status(400).json({ success: false, message: "Invalid login details" });
        }
        const user = await userService.authenticate(req.body);
        if (!user) return res.status(401).json({ success: false, message: "Invalid email or password" });
        res.json({ success: true, data: user });
    } catch (error) {
        next(error);
    }
}

async function getById(req, res, next) {
    try {
        const user = await userService.getById(req.params.id);
        if (!user) return res.status(404).json({ success: false, message: "User not found" });
        res.json({ success: true, data: user });
    } catch (error) {
        next(error);
    }
}

module.exports = { register, authenticate, getById };
