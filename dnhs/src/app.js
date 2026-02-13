require("dotenv").config();
const path = require("path");
const express = require("express");

require("./db");
const { startQueueWorker } = require("./queue");

const authRoutes = require("./routes/auth");
const templateRoutes = require("./routes/templates");
const preferenceRoutes = require("./routes/preferences");
const notificationRoutes = require("./routes/notifications");
const dashboardRoutes = require("./routes/dashboard");
const maintenanceRoutes = require("./routes/maintenance");
const adminUsersRoutes = require("./routes/admin-users");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", authRoutes);
app.use("/api/templates", templateRoutes);
app.use("/api/preferences", preferenceRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/maintenance", maintenanceRoutes);
app.use("/api/admin", adminUsersRoutes);

async function main() {
  await startQueueWorker();
  const port = Number(process.env.PORT || 4000);
  app.listen(port, () => {
    console.log(`DNHS API running at http://localhost:${port}`);
  });
}

main().catch((error) => {
  console.error("Failed to start DNHS", error);
  process.exit(1);
});
