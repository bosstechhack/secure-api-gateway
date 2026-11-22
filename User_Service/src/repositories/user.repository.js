const pool = require("../config/db");

async function findByEmail(email) {
    const result = await pool.query(
        "SELECT id, name, email, password_hash, role, is_active, created_at FROM users WHERE email = $1",
        [email.toLowerCase()]
    );
    return result.rows[0] || null;
}

async function findById(id) {
    const result = await pool.query(
        "SELECT id, name, email, role, is_active, created_at FROM users WHERE id = $1",
        [id]
    );
    return result.rows[0] || null;
}

async function create({ name, email, passwordHash, role = "USER" }) {
    const result = await pool.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, email, role, is_active, created_at`,
        [name, email.toLowerCase(), passwordHash, role]
    );
    return result.rows[0];
}

async function updateProfile(id, { name }) {
    const result = await pool.query(
        `UPDATE users SET name = $2, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND is_active = TRUE
         RETURNING id, name, email, role, is_active, created_at`,
        [id, name]
    );
    return result.rows[0] || null;
}

async function listUsers() {
    const result = await pool.query(
        "SELECT id, name, email, role, is_active, created_at FROM users ORDER BY created_at DESC LIMIT 100"
    );
    return result.rows;
}

module.exports = { findByEmail, findById, create, updateProfile, listUsers };
