const express = require("express");
const db = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");
const { renderTemplate } = require("../template");
const { enqueueNotification } = require("../queue");
const { writeAudit } = require("../audit");

const router = express.Router();
router.use(authenticate);

function resolveChannels(recipientId, explicitChannels) {
  if (Array.isArray(explicitChannels) && explicitChannels.length > 0) {
    return explicitChannels;
  }
  const pref = db.prepare("SELECT preferred_channels FROM user_preferences WHERE user_id = ?").get(recipientId);
  if (!pref) return ["email", "inapp"];
  try {
    const channels = JSON.parse(pref.preferred_channels);
    return channels.length ? channels : ["inapp"];
  } catch {
    return ["inapp"];
  }
}

function maskText(text) {
  if (!text) return text;

  const emailMasked = String(text).replace(
    /([a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g,
    "$1***@$2"
  );

  const phoneMasked = emailMasked.replace(/\b\d{7,15}\b/g, (m) => `${"*".repeat(Math.max(0, m.length - 2))}${m.slice(-2)}`);
  return phoneMasked;
}

function maskPayloadValue(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return maskText(value);
  if (Array.isArray(value)) return value.map(maskPayloadValue);
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = maskPayloadValue(v);
    }
    return out;
  }
  return value;
}

router.post("/send", requireRole("admin"), async (req, res) => {
  const { recipientId, eventType, templateId, payload = {}, priority = "normal", channels } = req.body;

  if (!recipientId || !eventType || !templateId) {
    return res.status(400).json({ error: "recipientId, eventType, templateId are required" });
  }

  const template = db.prepare("SELECT * FROM notification_templates WHERE id = ? AND is_active = 1").get(templateId);
  if (!template) {
    return res.status(404).json({ error: "Template not found" });
  }

  const body = renderTemplate(template.body_template, payload);
  const subject = renderTemplate(template.subject_template || "", payload);

  const notificationId = db.prepare(
    `INSERT INTO notifications (event_type, recipient_id, template_id, payload_json, priority, triggered_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    eventType,
    recipientId,
    templateId,
    JSON.stringify({ ...payload, body, subject }),
    priority,
    req.user.id
  ).lastInsertRowid;

  const resolvedChannels = resolveChannels(recipientId, channels);
  await enqueueNotification({ notificationId, channels: resolvedChannels });

  writeAudit({
    actorId: req.user.id,
    action: "NOTIFICATION_CREATED",
    entityType: "notification",
    entityId: notificationId,
    ipAddress: req.ip
  });

  return res.status(201).json({ id: notificationId, channels: resolvedChannels });
});

router.post("/:notificationId/mark-read", (req, res) => {
  const notificationId = Number(req.params.notificationId);
  if (!notificationId) {
    return res.status(400).json({ error: "Invalid notification id" });
  }

  let result;

  if (req.user.role === "admin") {
    result = db.prepare(
      `UPDATE notification_attempts
       SET status = 'read', read_at = datetime('now')
       WHERE id = (
         SELECT a.id FROM notification_attempts a
         WHERE a.notification_id = ?
         ORDER BY a.id DESC
         LIMIT 1
       )`
    ).run(notificationId);
  } else {
    result = db.prepare(
      `UPDATE notification_attempts
       SET status = 'read', read_at = datetime('now')
       WHERE id = (
         SELECT a.id
         FROM notification_attempts a
         JOIN notifications n ON n.id = a.notification_id
         WHERE n.id = ? AND n.recipient_id = ?
         ORDER BY a.id DESC
         LIMIT 1
       )`
    ).run(notificationId, req.user.id);
  }

  if (!result.changes) {
    return res.status(404).json({ error: "Notification not found or no attempts available" });
  }

  writeAudit({
    actorId: req.user.id,
    action: "NOTIFICATION_MARK_READ",
    entityType: "notification",
    entityId: notificationId,
    ipAddress: req.ip
  });

  return res.json({ success: true });
});

router.get("/history", (req, res) => {
  const { userId, type, channel, status, dateFrom, dateTo, q } = req.query;
  const params = [];
  const conditions = [];

  if (req.user.role !== "admin") {
    conditions.push("n.recipient_id = ?");
    params.push(req.user.id);
  } else if (userId) {
    conditions.push("n.recipient_id = ?");
    params.push(userId);
  }

  if (type) {
    conditions.push("n.event_type = ?");
    params.push(type);
  }
  if (channel) {
    conditions.push("a.channel = ?");
    params.push(channel);
  }
  if (status) {
    conditions.push("a.status = ?");
    params.push(status);
  }
  if (dateFrom) {
    conditions.push("n.created_at >= ?");
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push("n.created_at <= ?");
    params.push(dateTo);
  }
  if (q) {
    conditions.push("n.payload_json LIKE ?");
    params.push(`%${q}%`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const sql = `
    SELECT
      n.id AS notification_id,
      n.event_type,
      n.priority,
      n.created_at,
      n.payload_json,
      u.name AS recipient_name,
      a.channel,
      a.status,
      a.attempt_no,
      a.error_message,
      a.sent_at,
      a.delivered_at,
      a.read_at
    FROM notifications n
    JOIN users u ON u.id = n.recipient_id
    LEFT JOIN notification_attempts a ON a.notification_id = n.id
    ${where}
    ORDER BY n.id DESC, a.id DESC
    LIMIT 500
  `;

  const rows = db.prepare(sql).all(...params).map((row) => {
    let maskedPayload = null;
    try {
      const payloadObj = JSON.parse(row.payload_json || "{}");
      maskedPayload = maskPayloadValue(payloadObj);
    } catch {
      maskedPayload = null;
    }

    return {
      notification_id: row.notification_id,
      event_type: row.event_type,
      priority: row.priority,
      created_at: row.created_at,
      recipient_name: row.recipient_name,
      channel: row.channel,
      status: row.status,
      attempt_no: row.attempt_no,
      error_message: row.error_message,
      sent_at: row.sent_at,
      delivered_at: row.delivered_at,
      read_at: row.read_at,
      masked_payload: maskedPayload
    };
  });

  res.json(rows);
});

module.exports = router;
