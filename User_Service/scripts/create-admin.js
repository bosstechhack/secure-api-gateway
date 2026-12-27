const bcrypt = require("bcrypt");
const pool = require("../src/config/db");
const { normalizeEmail } = require("../src/utils/email");

async function main() {
    const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
    if (
        !ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12 ||
        Buffer.byteLength(ADMIN_PASSWORD, "utf8") > 72
    ) {
        throw new Error("Set ADMIN_NAME, ADMIN_EMAIL and an ADMIN_PASSWORD of 12 to 72 UTF-8 bytes");
    }

    const email = normalizeEmail(ADMIN_EMAIL);
    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
    await pool.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, 'ADMIN')
         ON CONFLICT (email) DO UPDATE SET role = 'ADMIN', updated_at = CURRENT_TIMESTAMP`,
        [ADMIN_NAME.trim(), email, passwordHash]
    );
    console.log(`Admin role ensured for ${email}`);
}

main()
    .catch((error) => {
        console.error("Could not create admin account:", error.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
