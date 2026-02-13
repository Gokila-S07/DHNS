const express = require("express");
const db = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate, requireRole("admin"));

router.get("/analytics", (_req, res) => {
  const perDay = db.prepare(
    `SELECT date(created_at) AS day, count(*) AS total
     FROM notifications
     GROUP BY date(created_at)
     ORDER BY day DESC
     LIMIT 14`
  ).all();

  const failureRate = db.prepare(
    `SELECT
      count(*) AS total_attempts,
      sum(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_attempts
     FROM notification_attempts`
  ).get();

  const channels = db.prepare(
    `SELECT channel, count(*) AS total
     FROM notification_attempts
     GROUP BY channel
     ORDER BY total DESC`
  ).all();

  const readVsIgnored = db.prepare(
    `SELECT
      sum(CASE WHEN status = 'read' THEN 1 ELSE 0 END) AS read_count,
      sum(CASE WHEN status IN ('delivered','sent') THEN 1 ELSE 0 END) AS ignored_count
     FROM notification_attempts`
  ).get();

  res.json({
    perDay,
    failureRate: {
      totalAttempts: failureRate.total_attempts || 0,
      failedAttempts: failureRate.failed_attempts || 0,
      percent:
        failureRate.total_attempts > 0
          ? Number(((failureRate.failed_attempts / failureRate.total_attempts) * 100).toFixed(2))
          : 0
    },
    channels,
    readVsIgnored
  });
});

router.get("/audit-logs", (_req, res) => {
  const rows = db.prepare(
    `SELECT
      a.id,
      a.action,
      a.entity_type,
      a.entity_id,
      a.ip_address,
      a.created_at,
      COALESCE(u.name, 'SYSTEM') AS actor_name
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_id
     ORDER BY a.id DESC
     LIMIT 100`
  ).all();

  res.json(rows);
});

module.exports = router;
