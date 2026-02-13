const db = require("./db");
const { sendEmail } = require("./channels/email");
const { sendSms } = require("./channels/sms");
const { sendPush } = require("./channels/push");
const { sendInApp } = require("./channels/inapp");
const { writeAudit } = require("./audit");

const channelHandlers = {
  email: sendEmail,
  sms: sendSms,
  push: sendPush,
  inapp: sendInApp
};

const queueMode = (process.env.QUEUE_MODE || "local").toLowerCase();
const redisEnabled = queueMode === "redis";

let Queue;
let Worker;
let IORedis;
let redisConnection;
let deliveryQueue;
let worker;

if (redisEnabled) {
  ({ Queue, Worker } = require("bullmq"));
  IORedis = require("ioredis");
  redisConnection = new IORedis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
    maxRetriesPerRequest: null
  });
  deliveryQueue = new Queue("dnhs-delivery", { connection: redisConnection });
}

function getPolicy(eventType, channel) {
  return (
    db.prepare(
      `SELECT * FROM retry_policies
       WHERE event_type = ? AND channel = ? AND is_active = 1
       ORDER BY id DESC LIMIT 1`
    ).get(eventType, channel) || {
      max_retries: 2,
      retry_interval_minutes: 1,
      fallback_channel: "inapp",
      escalate_after_minutes: 15
    }
  );
}

function enqueueAttemptLocal(notificationId, channel, attemptNo = 1, status = "queued") {
  db.prepare(
    `INSERT INTO notification_attempts (notification_id, channel, status, attempt_no)
     VALUES (?, ?, ?, ?)`
  ).run(notificationId, channel, status, attemptNo);
}

function enqueueAttemptRedis(notificationId, channel, attemptNo = 1, status = "queued") {
  return deliveryQueue.add("deliver", { notificationId, channel, attemptNo, status });
}

function enqueueNotification({ notificationId, channels }) {
  if (redisEnabled) {
    return Promise.all(channels.map((channel) => enqueueAttemptRedis(notificationId, channel, 1, "queued")));
  }

  channels.forEach((channel) => enqueueAttemptLocal(notificationId, channel, 1, "queued"));
  return Promise.resolve();
}

function processFailureLocal(attempt, notification) {
  const policy = getPolicy(notification.event_type, attempt.channel);
  const canRetry = attempt.attempt_no < policy.max_retries;

  if (canRetry) {
    enqueueAttemptLocal(attempt.notification_id, attempt.channel, attempt.attempt_no + 1, "retried");
    writeAudit({
      actorId: null,
      action: "ATTEMPT_RETRIED",
      entityType: "notification_attempt",
      entityId: attempt.id
    });
    return;
  }

  if (policy.fallback_channel && policy.fallback_channel !== attempt.channel) {
    enqueueAttemptLocal(attempt.notification_id, policy.fallback_channel, 1, "queued");
    writeAudit({
      actorId: null,
      action: "FALLBACK_TRIGGERED",
      entityType: "notification",
      entityId: attempt.notification_id
    });
    return;
  }

  if (notification.priority === "critical") {
    const admin = db.prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1").get();
    if (admin) {
      const escalationId = db.prepare(
        `INSERT INTO notifications (event_type, recipient_id, template_id, payload_json, priority, triggered_by)
         VALUES ('escalation_alert', ?, ?, ?, 'critical', NULL)`
      ).run(
        admin.id,
        notification.template_id,
        JSON.stringify({
          originalNotificationId: notification.id,
          reason: "Delivery failed across channels"
        })
      ).lastInsertRowid;

      enqueueAttemptLocal(escalationId, "inapp", 1, "queued");
    }
  }
}

async function processFailureRedis(attempt, notification) {
  const policy = getPolicy(notification.event_type, attempt.channel);
  const canRetry = attempt.attempt_no < policy.max_retries;

  if (canRetry) {
    await enqueueAttemptRedis(attempt.notification_id, attempt.channel, attempt.attempt_no + 1, "retried");
    writeAudit({
      actorId: null,
      action: "ATTEMPT_RETRIED",
      entityType: "notification_attempt",
      entityId: attempt.id
    });
    return;
  }

  if (policy.fallback_channel && policy.fallback_channel !== attempt.channel) {
    await enqueueAttemptRedis(attempt.notification_id, policy.fallback_channel, 1, "queued");
    writeAudit({
      actorId: null,
      action: "FALLBACK_TRIGGERED",
      entityType: "notification",
      entityId: attempt.notification_id
    });
    return;
  }

  if (notification.priority === "critical") {
    const admin = db.prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1").get();
    if (admin) {
      const escalationId = db.prepare(
        `INSERT INTO notifications (event_type, recipient_id, template_id, payload_json, priority, triggered_by)
         VALUES ('escalation_alert', ?, ?, ?, 'critical', NULL)`
      ).run(
        admin.id,
        notification.template_id,
        JSON.stringify({
          originalNotificationId: notification.id,
          reason: "Delivery failed across channels"
        })
      ).lastInsertRowid;

      await enqueueAttemptRedis(escalationId, "inapp", 1, "queued");
    }
  }
}

async function processAttempt(attempt, persistInitial = true) {
  const notification = db.prepare("SELECT * FROM notifications WHERE id = ?").get(attempt.notification_id);
  if (!notification) return;

  const handler = channelHandlers[attempt.channel];
  if (!handler) {
    if (persistInitial) {
      db.prepare(
        `INSERT INTO notification_attempts
         (notification_id, channel, status, attempt_no, error_code, error_message)
         VALUES (?, ?, 'failed', ?, 'UNSUPPORTED_CHANNEL', 'No adapter found')`
      ).run(attempt.notification_id, attempt.channel, attempt.attempt_no || 1);
      return;
    }

    db.prepare(
      `UPDATE notification_attempts
       SET status='failed', error_code='UNSUPPORTED_CHANNEL', error_message='No adapter found'
       WHERE id = ?`
    ).run(attempt.id);
    return;
  }

  const payload = JSON.parse(notification.payload_json);

  let attemptId = attempt.id;
  if (persistInitial) {
    attemptId = db.prepare(
      `INSERT INTO notification_attempts (notification_id, channel, status, attempt_no, sent_at)
       VALUES (?, ?, 'sent', ?, datetime('now'))`
    ).run(attempt.notification_id, attempt.channel, attempt.attempt_no || 1).lastInsertRowid;
  } else {
    db.prepare("UPDATE notification_attempts SET status='sent', sent_at=datetime('now') WHERE id = ?").run(attempt.id);
  }

  const result = await handler(payload);

  if (!result.ok) {
    db.prepare(
      `UPDATE notification_attempts
       SET status='failed', provider=?, provider_message_id=?, error_code='CHANNEL_FAILURE', error_message=?
       WHERE id = ?`
    ).run(result.provider, result.providerMessageId, result.error, attemptId);

    const failureAttempt = db.prepare("SELECT * FROM notification_attempts WHERE id = ?").get(attemptId);
    if (redisEnabled && persistInitial) {
      await processFailureRedis(failureAttempt, notification);
    } else {
      processFailureLocal(failureAttempt, notification);
    }
    return;
  }

  db.prepare(
    `UPDATE notification_attempts
     SET status='delivered', provider=?, provider_message_id=?, delivered_at=datetime('now')
     WHERE id = ?`
  ).run(result.provider, result.providerMessageId, attemptId);

  if (result.read) {
    db.prepare(
      `UPDATE notification_attempts
       SET status='read', read_at=datetime('now')
       WHERE id = ?`
    ).run(attemptId);
  }
}

function claimBatch(limit = 10) {
  return db.prepare(
    `SELECT * FROM notification_attempts
     WHERE status IN ('queued', 'retried')
     ORDER BY id ASC
     LIMIT ?`
  ).all(limit);
}

function startLocalWorker() {
  setInterval(async () => {
    const attempts = claimBatch(20);
    for (const attempt of attempts) {
      await processAttempt(attempt, false);
    }
  }, 3000);
}

async function startRedisWorker() {
  worker = new Worker(
    "dnhs-delivery",
    async (job) => {
      const attempt = {
        notification_id: job.data.notificationId,
        channel: job.data.channel,
        attempt_no: job.data.attemptNo || 1
      };
      await processAttempt(attempt, true);
    },
    { connection: redisConnection }
  );

  worker.on("failed", (job, error) => {
    console.error("Queue job failed", job && job.id, error && error.message);
  });
}

async function startQueueWorker() {
  if (redisEnabled) {
    await startRedisWorker();
    console.log("Queue mode: redis");
    return;
  }
  startLocalWorker();
  console.log("Queue mode: local");
}

module.exports = { enqueueNotification, startQueueWorker };
