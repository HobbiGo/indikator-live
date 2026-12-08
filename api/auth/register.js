const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { getPool, originAllowed } = require("../../lib/auth");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  if (!originAllowed(req)) return res.status(403).json({ error: "Request origin is not allowed." });

  const fullName = String(req.body?.fullName || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (fullName.length < 2 || fullName.length > 100) {
    return res.status(400).json({ error: "Nama harus berisi 2–100 karakter." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: "Alamat email tidak valid." });
  }
  if (password.length < 12 || password.length > 72) {
    return res.status(400).json({ error: "Kata sandi harus terdiri dari 12–72 karakter." });
  }

  const salt = await bcrypt.genSalt(12);
  const passwordHash = await bcrypt.hash(password, salt);
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const created = await client.query(
      `INSERT INTO hanz_users (full_name, email, password_hash, password_salt, role, account_status)
       VALUES ($1, $2, $3, $4, 'client', 'pending')
       RETURNING id`,
      [fullName, email, passwordHash, salt]
    );
    await client.query(
      `INSERT INTO hanz_customer_applications (user_id, applicant_type, status, application_data)
       VALUES ($1, 'individual', 'submitted', $2::jsonb)`,
      [created.rows[0].id, JSON.stringify({ registrationSource: "customer-portal" })]
    );
    await client.query("COMMIT");
    return res.status(201).json({
      ok: true,
      message: "Pendaftaran diterima. Akun menunggu verifikasi sebelum fitur pelanggan dapat digunakan."
    });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error && error.code === "23505") {
      return res.status(409).json({ error: "Email sudah terdaftar." });
    }
    return res.status(503).json({ error: "Pendaftaran belum dapat diproses. Coba kembali nanti." });
  } finally {
    client.release();
  }
};
