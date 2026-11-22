const express = require("express");
const controller = require("../src/controllers/internal-user.controller");

const router = express.Router();
router.post("/register", controller.register);
router.post("/authenticate", controller.authenticate);
router.get("/:id", controller.getById);

module.exports = router;
