const express = require('express');
const router = express.Router();
const offboardingController = require('../controllers/offboardingController');
const { authenticate, authorizeRole } = require('../middleware/authMiddleware');

router.use(authenticate);
router.use(authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN'));

router.get('/', offboardingController.getOffboardingRecords);
router.post('/', offboardingController.createOffboarding);
router.get('/stats', offboardingController.getOffboardingStats);
router.patch('/:id/checklist', offboardingController.updateChecklist);
router.delete('/:id', offboardingController.deleteOffboarding);

module.exports = router;
