const services = require("../config/services");

module.exports = {
    "/api/users": {
        target: services.user.url,
        rewrite: "/users",
        
        cache: true,
        cacheTTL: 60,
    },
   
};

