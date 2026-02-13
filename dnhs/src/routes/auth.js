const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../db");
const { writeAudit } = require("../audit");

const router = express.Router();

router.post("/register", (req, res) => {
  const { name, email, phone, password, role = "user" } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: "name, email, password are required" });
  }

  const hash = bcrypt.hashSync(password, 10);
  try {
    const result = db.prepare(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES (?, ?, ?, ?, ?)`
    ).run(name, email, phone || null, hash, role === "admin" ? "admin" : "user");

    const id = result.lastInsertRowid;
    writeAudit({ actorId: id, action: "USER_REGISTER", entityType: "user", entityId: id, ipAddress: req.ip });

    return res.status(201).json({ id, name, email, role });
  } catch (error) {
    return res.status(409).json({ error: "Email already exists" });
  }
});

router.post("/login", (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare("SELECT * FROM users WHERE email = ? AND is_active = 1").get(email);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "8h" }
  );

  writeAudit({ actorId: user.id, action: "USER_LOGIN", entityType: "user", entityId: user.id, ipAddress: req.ip });

  return res.json({ token, user: { id: user.id, name: user.name, role: user.role } });
});

module.exports = router;
