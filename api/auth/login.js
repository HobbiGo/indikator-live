const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { getPool, setSessionCookie, originAllowed } = require("../../lib/auth");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  if (!originAllowed(req)) return res.status(403).json({ error: "Request origin is not allowed." });

  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!email || email.length > 254 || !password || password.length > 72) {
    return res.status(400).json({ error: "Email atau kata sandi tidak valid." });
  }

  try {
    const result = await getPool().query(
      "SELECT id, full_name, email, password_hash, account_status FROM hanz_users WHERE email = $1 LIMIT 1",
      [email]
    );
    const user = result.rows[0];
    const valid = user ? await bcrypt.compare(password, user.password_hash) : false;
    if (!valid) return res.status(401).json({ error: "Email atau kata sandi salah." });

    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await getPool().query(
      "INSERT INTO hanz_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
      [user.id, tokenHash, expiresAt]
    );
    setSessionCookie(res, token, 7 * 24 * 60 * 60);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      ok: true,
      user: { id: user.id, fullName: user.full_name, email: user.email, accountStatus: user.account_status }
    });
  } catch {
    return res.status(503).json({ error: "Layanan login sementara tidak tersedia." });
  }
};
