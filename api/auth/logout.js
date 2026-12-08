const { getPool, parseCookies, sha256, clearSessionCookie, originAllowed } = require("../../lib/auth");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  if (!originAllowed(req)) return res.status(403).json({ error: "Request origin is not allowed." });
  try {
    const token = parseCookies(req.headers.cookie).hanz_session;
    if (token) {
      await getPool().query(
        "UPDATE hanz_sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL",
        [sha256(token)]
      );
    }
    clearSessionCookie(res);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(503).json({ error: "Logout belum dapat diproses." });
  }
};
