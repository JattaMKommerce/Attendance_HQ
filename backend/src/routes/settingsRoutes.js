const express = require('express');
const router = express.Router();
const settingsController = require('../controllers/settingsController');
const { authenticate, authorizeRole } = require('../middleware/authMiddleware');

router.use(authenticate);

router.get('/', settingsController.getSettings);
router.put('/', authorizeRole('SUPER_ADMIN', 'ORG_ADMIN'), settingsController.updateSettings);

// Departments & Designations management
router.get('/departments', settingsController.getDepartments);
router.get('/designations', settingsController.getDesignations);
router.delete('/departments/:id', authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN'), settingsController.deleteDepartment);
router.delete('/designations/:id', authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN'), settingsController.deleteDesignation);

module.exports = router;
