const express = require('express');
const router = express.Router();
const reportsController = require('../controllers/reportsController');
const { authenticate, authorizeRole } = require('../middleware/authMiddleware');

router.use(authenticate);
router.use(authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN', 'PAYROLL_MANAGER', 'FINANCE'));

router.get('/attendance', reportsController.attendanceReport);
router.get('/leave', reportsController.leaveReport);
router.get('/payroll', reportsController.payrollReport);
router.get('/headcount', reportsController.headcountReport);
router.get('/employees', reportsController.employeeReport);

module.exports = router;
