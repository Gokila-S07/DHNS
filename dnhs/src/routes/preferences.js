const express = require("express");
const db = require("../db");
const { authenticate } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate);

router.get("/me", (req, res) => {
  let pref = db.prepare("SELECT * FROM user_preferences WHERE user_id = ?").get(req.user.id);
  if (!pref) {
    const preferredChannels = JSON.stringify(["email", "inapp"]);
    const category = JSON.stringify({ general: true, billing: true, academic: true });
    db.prepare(
      `INSERT INTO user_preferences (user_id, preferred_channels, category_opt_in_json)
       VALUES (?, ?, ?)`
    ).run(req.user.id, preferredChannels, category);
    pref = db.prepare("SELECT * FROM user_preferences WHERE user_id = ?").get(req.user.id);
  }

  pref.preferred_channels = JSON.parse(pref.preferred_channels);
  pref.category_opt_in_json = JSON.parse(pref.category_opt_in_json);
  res.json(pref);
});

router.put("/me", (req, res) => {
  const { preferredChannels, dndStart, dndEnd, categoryOptIn } = req.body;
  if (!Array.isArray(preferredChannels) || !categoryOptIn || typeof categoryOptIn !== "object") {
    return res.status(400).json({ error: "preferredChannels array and categoryOptIn object are required" });
  }

  db.prepare(
    `INSERT INTO user_preferences (user_id, preferred_channels, dnd_start, dnd_end, category_opt_in_json, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
      preferred_channels=excluded.preferred_channels,
      dnd_start=excluded.dnd_start,
      dnd_end=excluded.dnd_end,
      category_opt_in_json=excluded.category_opt_in_json,
      updated_at=datetime('now')`
  ).run(
    req.user.id,
    JSON.stringify(preferredChannels),
    dndStart || null,
    dndEnd || null,
    JSON.stringify(categoryOptIn)
  );

  res.json({ success: true });
});

module.exports = router;
