const { db, secret, readToken, json } = require("./_client-auth");

module.exports = async function handler(req, res) {
  try {
    secret();
    const session = readToken(req);
    if (!session) return json(res, 401, { error: "Silakan login terlebih dahulu." });
    const client = await db().query("SELECT id,full_name,email,role FROM hanz_users WHERE id=$1", [session.sub]);
    if (!client.rowCount) return json(res, 401, { error: "Akun tidak ditemukan." });
    const user = client.rows[0];
    if (req.method === "GET" && user.role === "admin" && req.query.view === "clients") {
      const result = await db().query(`SELECT u.id,u.full_name,u.email,u.created_at,s.status,s.started_at,s.ends_at,p.name AS plan_name
        FROM hanz_users u LEFT JOIN LATERAL (SELECT * FROM hanz_subscriptions WHERE user_id=u.id ORDER BY created_at DESC LIMIT 1) s ON true
        LEFT JOIN hanz_plans p ON p.id=s.plan_id ORDER BY u.created_at DESC LIMIT 250`);
      return json(res, 200, { clients: result.rows });
    }
    if (req.method === "GET") {
      const plans = await db().query("SELECT id,code,name,price_idr,billing_interval,features FROM hanz_plans WHERE active=true ORDER BY sort_order");
      const sub = await db().query(`SELECT s.id,s.status,s.started_at,s.ends_at,p.code AS plan_code,p.name AS plan_name,p.features
        FROM hanz_subscriptions s JOIN hanz_plans p ON p.id=s.plan_id
        WHERE s.user_id=$1 ORDER BY s.created_at DESC LIMIT 1`, [user.id]);
      return json(res, 200, { user, plans: plans.rows, subscription: sub.rows[0] || null });
    }
    if (req.method === "PATCH" && user.role === "admin") {
      const targetId = Number(req.body && req.body.userId);
      const planCode = String(req.body && req.body.planCode || "PRO");
      const days = Math.min(31, Math.max(1, Number(req.body && req.body.days) || 30));
      if (!Number.isInteger(targetId)) return json(res, 400, { error: "userId tidak valid." });
      const plan = await db().query("SELECT id FROM hanz_plans WHERE code=$1 AND active=true", [planCode]);
      if (!plan.rowCount) return json(res, 400, { error: "Paket tidak ditemukan." });
      const end = new Date(Date.now() + days * 86400000);
      const result = await db().query(`INSERT INTO hanz_subscriptions(user_id,plan_id,status,started_at,ends_at,activated_by)
        VALUES($1,$2,'active',NOW(),$3,$4) RETURNING id,status,started_at,ends_at`, [targetId,plan.rows[0].id,end,user.id]);
      await db().query("INSERT INTO hanz_admin_audit_logs(admin_id,action,target_user_id,details) VALUES($1,'activate_subscription',$2,$3)", [user.id,targetId,JSON.stringify({planCode,days})]);
      return json(res, 200, { ok: true, subscription: result.rows[0] });
    }
    res.setHeader("Allow", "GET, PATCH");
    return json(res, 405, { error: "Method not allowed" });
  } catch (error) {
    console.error("HANZ subscription error:", error.message);
    return json(res, 500, { error: "Layanan langganan belum siap. Periksa migrasi database." });
  }
};
