const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/authMiddleware');
const activityLogService = require('../services/activityLogService');

router.use(authenticate);

// GET /api/activity-logs (or /activity-logs)
router.get('/', async (req, res, next) => {
  try {
    const roles = Array.isArray(req.user.roles) ? req.user.roles : (req.user.role ? [req.user.role] : []);
    const isStaff = roles.some(r => ['SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN', 'ADMIN'].includes(r)) || req.user.role === 'admin';
    const logs = await activityLogService.getActivityLogs(req.user.organization_id || 1, req.user.id, isStaff);
    res.json({ success: true, data: logs });
  } catch (error) {
    next(error);
  }
});

module.exports = router;

