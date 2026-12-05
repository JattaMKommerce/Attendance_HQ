const db = require('../config/db');

class ActivityLogService {
  /**
   * Insert an action into activity_logs
   */
  async logActivity({ organizationId, userId, actorId, actorName, action, entityType, entityId, details }) {
    try {
      if (!organizationId) organizationId = 1;
      const targetUserId = userId || actorId || 1;
      const actId = actorId || userId || targetUserId;
      const name = actorName || 'System';
      const detailStr = typeof details === 'object' ? JSON.stringify(details) : (details || null);

      await db.query(
        `INSERT INTO activity_logs (organization_id, user_id, actor_id, actor_name, action, entity_type, entity_id, details)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [organizationId, targetUserId, actId, name, action, entityType || 'general', entityId || null, detailStr]
      );
    } catch (err) {
      console.warn('[ActivityLogService] Warning logging activity:', err.message);
    }
  }

  /**
   * Retrieve activity logs
   */
  async getActivityLogs(organizationId, userId, isStaff = false) {
    try {
      let query;
      let params;

      if (isStaff) {
        query = `SELECT * FROM activity_logs WHERE organization_id = ? ORDER BY created_at DESC LIMIT 50`;
        params = [organizationId];
      } else {
        query = `SELECT * FROM activity_logs 
                 WHERE organization_id = ? AND (user_id = ? OR actor_id = ?) 
                 ORDER BY created_at DESC LIMIT 50`;
        params = [organizationId, userId, userId];
      }

      const [rows] = await db.query(query, params);
      return rows;
    } catch (err) {
      console.warn('[ActivityLogService] Error fetching logs:', err.message);
      return [];
    }
  }
}

module.exports = new ActivityLogService();

