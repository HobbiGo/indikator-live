const crypto = require("node:crypto");
const { Pool } = require("pg");

let pool;
function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL belum dikonfigurasi.");
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true }, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
  return pool;
}
function secret() {
  if (!process.env.CLIENT_SESSION_SECRET || process.env.CLIENT_SESSION_SECRET.length < 32) throw new Error("CLIENT_SESSION_SECRET harus diisi dengan secret acak minimal 32 karakter.");
  return process.env.CLIENT_SESSION_SECRET;
}
function tokenFor(user) {
  const payload = Buffer.from(JSON.stringify({ sub: user.id, role: user.role, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7 })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  return payload + "." + sig;
}
function readToken(req) {
  const cookies = String(req.headers.cookie || "").split(";").map(v => v.trim());
  const item = cookies.find(v => v.startsWith("hanz_session="));
  if (!item) return null;
  const token = decodeURIComponent(item.slice("hanz_session=".length));
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac("sha256", secret()).update(parts[0]).digest();
  let supplied;
  try { supplied = Buffer.from(parts[1], "base64url"); } catch { return null; }
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (!payload.sub || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}
function setCookie(res, value, maxAge) {
  res.setHeader("Set-Cookie", "hanz_session=" + encodeURIComponent(value) + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + maxAge);
}
function json(res, status, body) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}
function passwordHash(password, salt) {
  return new Promise((resolve, reject) => crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => err ? reject(err) : resolve(key.toString("hex"))));
}
module.exports = { db, secret, tokenFor, readToken, setCookie, json, passwordHash };
