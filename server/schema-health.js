export function createSchemaHealthHandler({ isAdmin = (req) => Boolean(process.env.ADMIN_PASSWORD && req.headers["x-admin-key"] === process.env.ADMIN_PASSWORD), getSchemaStatus } = {}) {
  return async function schemaHealth(req, res) {
    if (!isAdmin(req)) return res.status(401).json({ ok: false, error: "Unauthorized." });
    try { return res.json({ ok: true, ...await getSchemaStatus() }); }
    catch (error) { return res.status(500).json({ ok: false, error: error?.message || "Schema check failed." }); }
  };
}
