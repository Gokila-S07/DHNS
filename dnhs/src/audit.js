const db = require('./db');
function writeAudit({ actorId = null, action, entityType, entityId = null, ipAddress = null }) {
 db.prepare("INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, ip_address) VALUES (?, ?, ?, ?, ?)")
 .run(actorId, action, entityType, entityId, ipAddress);
}
module.exports = { writeAudit };
