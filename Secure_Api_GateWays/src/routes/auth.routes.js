const express = require("express");
const authController = require("../controllers/auth.controller");
const { registerValidation } = require("../validations/auth.validation");
const validate = require("../middlewares/validate.middleware");
const { loginValidation } = require("../validations/auth.validation");
const authenticate = require("../middlewares/auth.middleware");
const authorize = require("../middlewares/authorize.middleware");

const router = express.Router();

router.post(
    "/register",
    registerValidation,
    validate,
    authController.register
);
router.post(
    "/login",
    loginValidation,
    validate,
    authController.login
);
router.get(
    "/me",
    authenticate,
    (req, res) => {
        res.json({
            success: true,
            user: req.user,
        });
    }
);
router.get(
    "/admin",
    authenticate,
    authorize("ADMIN"),
    (req, res) => {

        res.json({
            success: true,
            message: "Welcome Admin"
        });

    }
);
router.post(
    "/refresh",
    authController.refresh
);
router.post(
    "/logout",
    authenticate,
    authController.logout
);

module.exports = router;