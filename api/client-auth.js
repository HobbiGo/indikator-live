const crypto = require("node:crypto");
const { db, secret, tokenFor, readToken, setCookie, json, passwordHash } = require("./_client-auth");

module.exports = async function handler(req, res) {
  try {
    secret();
    if (req.method === "GET") {
      const session = readToken(req);
      if (!session) return json(res, 200, { authenticated: false });
      const result = await db().query("SELECT id, full_name, email, role, created_at FROM hanz_users WHERE id = $1", [session.sub]);
      if (!result.rowCount) return json(res, 200, { authenticated: false });
      return json(res, 200, { authenticated: true, user: result.rows[0] });
    }
    if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return json(res, 405, { error: "Method not allowed" }); }
    const body = req.body || {};
    const action = String(body.action || "");
    if (action === "logout") {
      setCookie(res, "", 0);
      return json(res, 200, { ok: true });
    }
    if (action === "register") {
      const fullName = String(body.fullName || "").trim().slice(0, 100);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 10 || password.length > 128) {
        return json(res, 400, { error: "Isi nama, email valid, dan password 10–128 karakter." });
      }
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = await passwordHash(password, salt);
      const result = await db().query("INSERT INTO hanz_users (full_name,email,password_hash,password_salt) VALUES ($1,$2,$3,$4) RETURNING id,full_name,email,role,created_at", [fullName,email,hash,salt]);
      const user = result.rows[0];
      setCookie(res, tokenFor(user), 60 * 60 * 24 * 7);
      return json(res, 201, { ok: true, user });
    }
    if (action === "login") {
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const result = await db().query("SELECT id,full_name,email,role,password_hash,password_salt,created_at FROM hanz_users WHERE email=$1", [email]);
      if (!result.rowCount) return json(res, 401, { error: "Email atau password tidak sesuai." });
      const row = result.rows[0];
      const candidate = await passwordHash(password, row.password_salt);
      const a = Buffer.from(candidate, "hex"), b = Buffer.from(row.password_hash, "hex");
      if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return json(res, 401, { error: "Email atau password tidak sesuai." });
      setCookie(res, tokenFor(row), 60 * 60 * 24 * 7);
      return json(res, 200, { ok: true, user: { id: row.id, full_name: row.full_name, email: row.email, role: row.role, created_at: row.created_at } });
    }
    return json(res, 400, { error: "Aksi tidak dikenal." });
  } catch (error) {
    console.error("HANZ auth error:", error.message);
    return json(res, 500, { error: "Layanan akun belum siap. Periksa konfigurasi database dan migrasi." });
  }
};
