const pool = require("../config/db");

async function findUserByEmail(email) {
    const query = `
        SELECT *
        FROM users
        WHERE email = $1
    `;

    const result = await pool.query(query, [email]);

    return result.rows[0];
}

async function createUser({ name, email, passwordHash, role = "USER" }) {
    const query = `
        INSERT INTO users (
            name,
            email,
            password_hash,
            role
        )
        VALUES ($1, $2, $3, $4)
        RETURNING id, name, email, role, is_active, created_at;
    `;

    const values = [
        name,
        email,
        passwordHash,
        role
    ];

    const result = await pool.query(query, values);

    return result.rows[0];
}

async function findUserById(id) {
    const query = `
        SELECT id, name, email, role, is_active
        FROM users
        WHERE id = $1
    `;

    const result = await pool.query(query, [id]);

    return result.rows[0];
}

module.exports = {
    findUserByEmail,
    createUser,
    findUserById
};