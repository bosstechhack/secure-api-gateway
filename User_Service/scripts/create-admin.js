const bcrypt = require("bcrypt");
const pool = require("../src/config/db");

async function main() {
    const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
    if (
        !ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12 ||
        Buffer.byteLength(ADMIN_PASSWORD, "utf8") > 72
    ) {
        throw new Error("Set ADMIN_NAME, ADMIN_EMAIL and an ADMIN_PASSWORD of 12 to 72 UTF-8 bytes");
    }

    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
    await pool.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, 'ADMIN')
         ON CONFLICT (email) DO UPDATE SET role = 'ADMIN', updated_at = CURRENT_TIMESTAMP`,
        [ADMIN_NAME.trim(), ADMIN_EMAIL.trim().toLowerCase(), passwordHash]
    );
    console.log(`Admin role ensured for ${ADMIN_EMAIL}`);
}

main()
    .catch((error) => {
        console.error("Could not create admin account:", error.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
