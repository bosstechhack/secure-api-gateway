const bcrypt = require("bcrypt");
const repository = require("../repositories/user.repository");

async function register({ name, email, password }) {
    const existing = await repository.findByEmail(email);
    if (existing) {
        const error = new Error("Email already registered");
        error.statusCode = 409;
        throw error;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    try {
        return await repository.create({ name: name.trim(), email, passwordHash });
    } catch (error) {
        if (error.code === "23505") {
            const conflict = new Error("Email already registered");
            conflict.statusCode = 409;
            throw conflict;
        }
        throw error;
    }
}

async function authenticate({ email, password }) {
    const user = await repository.findByEmail(email);
    if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
        return null;
    }
    const { password_hash: _passwordHash, ...safeUser } = user;
    return safeUser;
}

async function getById(id) {
    return repository.findById(id);
}

async function updateProfile(id, details) {
    return repository.updateProfile(id, details);
}

async function listUsers() {
    return repository.listUsers();
}

module.exports = { register, authenticate, getById, updateProfile, listUsers };
