const crypto = require("crypto");
const { Pool } = require("pg");

let pool;
function getPool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured.");
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    });
  }
  return pool;
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function parseCookies(header = "") {
  return String(header).split(";").reduce((cookies, part) => {
    const index = part.indexOf("=");
    if (index < 0) return cookies;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
    return cookies;
  }, {});
}

function setSessionCookie(res, token, maxAgeSeconds) {
  const parts = [
    "hanz_session=" + encodeURIComponent(token),
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=" + maxAgeSeconds
  ];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(res) {
  const parts = ["hanz_session=", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host.toLowerCase() === String(req.headers.host || "").toLowerCase();
  } catch {
    return false;
  }
}

async function getAuthContext(req) {
  const token = parseCookies(req.headers.cookie).hanz_session;
  if (!token || token.length < 32 || token.length > 256) return null;
  const result = await getPool().query(
    `SELECT u.id, u.full_name, u.email, u.role, u.account_status,
            s.id AS session_id,
            sub.status AS subscription_status,
            sub.ends_at AS subscription_ends_at,
            p.code AS plan_code,
            p.name AS plan_name,
            (sub.id IS NOT NULL AND sub.status = 'active'
              AND (sub.ends_at IS NULL OR sub.ends_at > NOW())) AS subscription_active
       FROM hanz_sessions s
       JOIN hanz_users u ON u.id = s.user_id
       LEFT JOIN LATERAL (
         SELECT ss.id, ss.status, ss.ends_at, ss.plan_id
           FROM hanz_subscriptions ss
          WHERE ss.user_id = u.id
          ORDER BY (ss.status = 'active' AND (ss.ends_at IS NULL OR ss.ends_at > NOW())) DESC,
                   ss.created_at DESC
          LIMIT 1
       ) sub ON TRUE
       LEFT JOIN hanz_plans p ON p.id = sub.plan_id
      WHERE s.token_hash = $1
        AND s.revoked_at IS NULL
        AND s.expires_at > NOW()
      LIMIT 1`,
    [sha256(token)]
  );
  if (!result.rows.length) return null;
  await getPool().query("UPDATE hanz_sessions SET last_seen_at = NOW() WHERE id = $1", [result.rows[0].session_id]);
  const { session_id, ...user } = result.rows[0];
  return user;
}

async function requireSession(req, res) {
  const user = await getAuthContext(req);
  if (!user) {
    res.status(401).json({ error: "Silakan login untuk melanjutkan." });
    return null;
  }
  return user;
}

async function requireActiveSubscription(req, res) {
  const user = await requireSession(req, res);
  if (!user) return null;
  if (user.account_status !== "active" || !user.subscription_active) {
    res.status(403).json({
      error: "Langganan aktif diperlukan untuk menggunakan fitur ini.",
      code: "SUBSCRIPTION_REQUIRED",
      accountStatus: user.account_status
    });
    return null;
  }
  return user;
}

module.exports = {
  getPool, sha256, parseCookies, setSessionCookie, clearSessionCookie,
  originAllowed, getAuthContext, requireSession, requireActiveSubscription
};
