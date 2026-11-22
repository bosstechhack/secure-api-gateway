const express = require("express");
const userService = require("../src/services/user.service");

const router = express.Router();

router.get("/", async (req, res, next) => {
    if (req.get("x-authenticated-user-role") !== "ADMIN") {
        return res.status(403).json({ success: false, message: "Forbidden" });
    }
    try {
        const users = await userService.listUsers();
        res.json({ success: true, data: users });
    } catch (error) {
        next(error);
    }
});

router.get("/me", async (req, res, next) => {
    try {
        const user = await userService.getById(req.get("x-authenticated-user-id"));
        if (!user) return res.status(404).json({ success: false, message: "User not found" });
        res.json({ success: true, data: user });
    } catch (error) {
        next(error);
    }
});

router.patch("/me", async (req, res, next) => {
    try {
        const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
        if (!name || name.length > 100) {
            return res.status(400).json({ success: false, message: "Name must be between 1 and 100 characters" });
        }
        const user = await userService.updateProfile(
            req.get("x-authenticated-user-id"),
            { name }
        );
        if (!user) return res.status(404).json({ success: false, message: "User not found" });
        res.json({ success: true, data: user });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
