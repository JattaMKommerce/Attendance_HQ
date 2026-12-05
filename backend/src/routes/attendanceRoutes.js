const express = require('express');
const attendanceController = require('../controllers/attendanceController');
const { authenticate, authorizePermission, authorizeRole } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate);

// Overview
router.get('/overview', authorizePermission('attendance.view'), attendanceController.getOverview);

// Records
router.get('/records', authorizePermission('attendance.view'), attendanceController.getRecords);
router.post('/records/manual', authorizePermission('attendance.manage'), attendanceController.addManualRecord);
router.get('/employee/:id/history', authorizePermission('attendance.view'), attendanceController.getEmployeeHistory);

// Regularization
router.get('/regularization', authorizePermission('attendance.view'), attendanceController.getRegularizationRequests);
// Any employee can request a correction for their own attendance; admins can file for others.
router.post('/regularization', authorizePermission('attendance.view'), attendanceController.createRegularizationRequest);
router.patch('/regularization/:id', authorizePermission('attendance.manage'), attendanceController.updateRegularizationRequest);

// Punch proof (selfie + GPS)
router.get('/punches', authorizePermission('attendance.view'), attendanceController.getPunches);
router.get('/punches/:id/selfie', authorizePermission('attendance.view'), attendanceController.getPunchSelfie);
router.get('/punch-policy', authorizePermission('attendance.view'), attendanceController.getPunchPolicy);
router.put('/punch-policy', authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN'), attendanceController.updatePunchPolicy);

// Shifts
router.get('/shifts', authorizePermission('attendance.view'), attendanceController.getShifts);
router.post('/shifts', authorizePermission('attendance.manage'), attendanceController.createShift);

module.exports = router;
