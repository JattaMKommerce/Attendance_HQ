const fieldTracking = require('../services/fieldTrackingService');
const db = require('../config/db');

async function myEmployeeId(req) {
  if (req.user.employee_id) return req.user.employee_id;
  const [[emp]] = await db.query('SELECT id FROM employees WHERE user_id = ? AND organization_id = ? LIMIT 1', [req.user.id, req.user.organization_id]);
  return emp ? emp.id : null;
}

module.exports = {
  // ── employee app ──────────────────────────────────────────────
  async myStatus(req, res, next) {
    try {
      const empId = await myEmployeeId(req);
      if (!empId) return res.json({ success: true, data: { tracking_enabled: false, should_track: false } });
      res.json({ success: true, data: await fieldTracking.getStatus(empId) });
    } catch (err) { next(err); }
  },

  async consent(req, res, next) {
    try {
      const empId = await myEmployeeId(req);
      if (!empId) return res.status(400).json({ success: false, message: 'No employee profile is linked to this login' });
      res.json({ success: true, data: await fieldTracking.setConsent(empId, Boolean(req.body?.accepted)) });
    } catch (err) { next(err); }
  },

  async submitPings(req, res, next) {
    try {
      const empId = await myEmployeeId(req);
      if (!empId) return res.status(400).json({ success: false, message: 'No employee profile is linked to this login' });
      const result = await fieldTracking.recordPings(req.user.organization_id, empId, req.body?.pings);
      res.json({ success: true, data: result });
    } catch (err) { next(err); }
  },

  // ── HR / managers ─────────────────────────────────────────────
  async live(req, res, next) {
    try {
      res.json({ success: true, data: await fieldTracking.getLive(req.user.organization_id), retention_days: fieldTracking.RETENTION_DAYS });
    } catch (err) { next(err); }
  },

  async trail(req, res, next) {
    try {
      res.json({ success: true, data: await fieldTracking.getTrail(req.user.organization_id, req.params.employeeId, req.query.date) });
    } catch (err) { next(err); }
  },

  async setTracking(req, res, next) {
    try {
      const ok = await fieldTracking.setTracking(req.user.organization_id, req.params.employeeId, Boolean(req.body?.enabled));
      if (!ok) return res.status(404).json({ success: false, message: 'Employee not found' });
      res.json({ success: true });
    } catch (err) { next(err); }
  }
};
