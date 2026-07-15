const express = require("express");

const router = express.Router();

router.get("/", (req, res) => {

    res.json({
        service: "User Service",
        message: "Request reached User Service successfully"
    });

});

module.exports = router;