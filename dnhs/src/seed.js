require("dotenv").config();
const bcrypt = require("bcryptjs");
const db = require("./db");

const adminEmail = "admin@dnhs.local";
const userEmail = "student@dnhs.local";

function upsertUser({ name, email, role, password, phone }) {
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  const hash = bcrypt.hashSync(password, 10);
  if (existing) {
    db.prepare(
      `UPDATE users SET name=?, phone=?, password_hash=?, role=?, is_active=1 WHERE id=?`
    ).run(name, phone, hash, role, existing.id);
    return existing.id;
  }

  return db.prepare(
    `INSERT INTO users (name, email, phone, password_hash, role)
     VALUES (?, ?, ?, ?, ?)`
  ).run(name, email, phone, hash, role).lastInsertRowid;
}

const adminId = upsertUser({
  name: "System Admin",
  email: adminEmail,
  role: "admin",
  password: "Admin@123",
  phone: "+10000000000"
});

const userId = upsertUser({
  name: "Demo Student",
  email: userEmail,
  role: "user",
  password: "User@123",
  phone: "+10000000001"
});

db.prepare(
  `INSERT INTO user_preferences (user_id, preferred_channels, category_opt_in_json)
   VALUES (?, ?, ?)
   ON CONFLICT(user_id) DO UPDATE SET
    preferred_channels=excluded.preferred_channels,
    category_opt_in_json=excluded.category_opt_in_json,
    updated_at=datetime('now')`
).run(userId, JSON.stringify(["email", "sms", "inapp"]), JSON.stringify({ academic: true, billing: true }));

const templateExists = db.prepare("SELECT id FROM notification_templates WHERE name = ?").get("Exam Alert");
if (!templateExists) {
  db.prepare(
    `INSERT INTO notification_templates
     (name, category, channel, subject_template, body_template, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    "Exam Alert",
    "academic",
    "email",
    "Exam update for {username}",
    "Hi {username}, your exam is scheduled on {date} at {time}.",
    adminId
  );
}

const policies = [
  ["exam_update", "email", 2, 1, "sms", 15],
  ["exam_update", "sms", 1, 1, "inapp", 15],
  ["fee_reminder", "email", 2, 1, "inapp", 15],
  ["security_alert", "push", 2, 1, "sms", 5]
];

for (const [eventType, channel, maxRetries, retryInterval, fallback, escalateAfter] of policies) {
  const exists = db.prepare(
    "SELECT id FROM retry_policies WHERE event_type = ? AND channel = ?"
  ).get(eventType, channel);
  if (!exists) {
    db.prepare(
      `INSERT INTO retry_policies (event_type, channel, max_retries, retry_interval_minutes, fallback_channel, escalate_after_minutes)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(eventType, channel, maxRetries, retryInterval, fallback, escalateAfter);
  }
}

console.log("Seed complete");
console.log(`Admin: ${adminEmail} / Admin@123`);
console.log(`User: ${userEmail} / User@123`);
