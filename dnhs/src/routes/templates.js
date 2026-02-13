const express = require("express");
const db = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");
const { writeAudit } = require("../audit");

const router = express.Router();

router.use(authenticate);

router.get("/", (req, res) => {
  const rows = db.prepare("SELECT * FROM notification_templates WHERE is_active = 1 ORDER BY id DESC").all();
  res.json(rows);
});

router.post("/", requireRole("admin"), (req, res) => {
  const { name, category, channel, subjectTemplate, bodyTemplate } = req.body;
  if (!name || !category || !channel || !bodyTemplate) {
    return res.status(400).json({ error: "name, category, channel, bodyTemplate are required" });
  }

  const result = db.prepare(
    `INSERT INTO notification_templates
     (name, category, channel, subject_template, body_template, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(name, category, channel, subjectTemplate || null, bodyTemplate, req.user.id);

  writeAudit({
    actorId: req.user.id,
    action: "TEMPLATE_CREATE",
    entityType: "notification_template",
    entityId: result.lastInsertRowid,
    ipAddress: req.ip
  });

  return res.status(201).json({ id: result.lastInsertRowid });
});

module.exports = router;
