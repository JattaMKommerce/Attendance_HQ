const express = require('express');
const controller = require('../controllers/fieldTrackingController');
const { authenticate, authorizeRole } = require('../middleware/authMiddleware');

const router = express.Router();
router.use(authenticate, authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN', 'MANAGER'));

router.get('/live', controller.live);
router.get('/:employeeId/trail', controller.trail);
router.patch('/:employeeId/tracking', authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN'), controller.setTracking);

module.exports = router;
