const express = require("express");
const fs = require("fs");
const path = require("path");
const db = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");
const { writeAudit } = require("../audit");

const router = express.Router();
router.use(authenticate, requireRole("admin"));

const backupsDir = path.resolve(process.cwd(), "backups");

function resolveDbFile() {
  return path.resolve(process.env.DB_FILE || "./dnhs.db");
}

router.get("/backup/list", (_req, res) => {
  if (!fs.existsSync(backupsDir)) {
    return res.json([]);
  }

  const files = fs
    .readdirSync(backupsDir)
    .filter((name) => name.endsWith(".db"))
    .map((name) => {
      const full = path.join(backupsDir, name);
      const stat = fs.statSync(full);
      return {
        file: name,
        sizeBytes: stat.size,
        createdAt: stat.birthtime.toISOString()
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  return res.json(files);
});

router.post("/backup/create", (req, res) => {
  const dbFile = resolveDbFile();

  if (!fs.existsSync(dbFile)) {
    return res.status(404).json({ error: "Database file not found" });
  }

  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }

  try {
    db.pragma("wal_checkpoint(TRUNCATE)");
  } catch {
    // best effort checkpoint
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupName = `dnhs-backup-${stamp}.db`;
  const backupPath = path.join(backupsDir, backupName);

  fs.copyFileSync(dbFile, backupPath);

  writeAudit({
    actorId: req.user.id,
    action: "BACKUP_CREATED",
    entityType: "database_backup",
    entityId: null,
    ipAddress: req.ip
  });

  return res.json({ success: true, file: backupName, path: backupPath });
});

router.post("/backup/restore", (req, res) => {
  const { file } = req.body;
  if (!file || !/^[a-zA-Z0-9_.-]+\.db$/.test(file)) {
    return res.status(400).json({ error: "Valid backup file is required" });
  }

  const source = path.join(backupsDir, file);
  if (!fs.existsSync(source)) {
    return res.status(404).json({ error: "Backup file not found" });
  }

  const dbFile = resolveDbFile();

  writeAudit({
    actorId: req.user.id,
    action: "BACKUP_RESTORE_REQUESTED",
    entityType: "database_backup",
    entityId: null,
    ipAddress: req.ip
  });

  db.close();
  fs.copyFileSync(source, dbFile);

  res.json({ success: true, message: "Database restored from backup. Restarting server..." });
  setTimeout(() => process.exit(0), 300);
});

module.exports = router;
