const redisClient = require("../config/redis");

async function get(key) {
    return await redisClient.get(key);
}

async function set(key, value, ttl) {
    await redisClient.set(key, value, {
        EX: ttl,
    });
}
async function remove(key) {
    await redisClient.del(key);
}

module.exports = {
    get,
    set,
    remove,
};