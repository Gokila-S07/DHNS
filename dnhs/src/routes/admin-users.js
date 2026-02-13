const express = require("express");
const db = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");
const { writeAudit } = require("../audit");

const router = express.Router();
router.use(authenticate, requireRole("admin"));

router.get("/users", (req, res) => {
  const { q = "", status = "all" } = req.query;
  const filters = [];
  const params = [];

  if (q) {
    filters.push("(name LIKE ? OR email LIKE ?)");
    params.push(`%${q}%`, `%${q}%`);
  }

  if (status === "active") {
    filters.push("is_active = 1");
  } else if (status === "inactive") {
    filters.push("is_active = 0");
  }

  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const sql = `
    SELECT id, name, email, role, is_active, created_at
    FROM users
    ${where}
    ORDER BY id DESC
  `;

  const users = db.prepare(sql).all(...params);
  res.json(users);
});

router.patch("/users/:id/status", (req, res) => {
  const id = Number(req.params.id);
  const { isActive } = req.body;

  if (!id || typeof isActive !== "boolean") {
    return res.status(400).json({ error: "id and boolean isActive are required" });
  }

  const result = db.prepare("UPDATE users SET is_active = ? WHERE id = ?").run(isActive ? 1 : 0, id);
  if (!result.changes) {
    return res.status(404).json({ error: "User not found" });
  }

  writeAudit({
    actorId: req.user.id,
    action: isActive ? "USER_ENABLED" : "USER_DISABLED",
    entityType: "user",
    entityId: id,
    ipAddress: req.ip
  });

  res.json({ success: true, id, isActive });
});

module.exports = router;
