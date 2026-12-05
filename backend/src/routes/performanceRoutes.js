const express = require('express');
const router = express.Router();
const performanceController = require('../controllers/performanceController');
const { authenticate, authorizeRole } = require('../middleware/authMiddleware');

router.use(authenticate);
router.use(authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN', 'MANAGER'));

router.get('/stats', performanceController.getPerformanceStats);

// Cycles
router.get('/cycles', performanceController.getCycles);
router.post('/cycles', performanceController.createCycle);
router.put('/cycles/:id', performanceController.updateCycle);

// Goals
router.get('/goals', performanceController.getGoals);
router.post('/goals', performanceController.createGoal);
router.put('/goals/:id', performanceController.updateGoal);

// Reviews
router.get('/reviews', performanceController.getReviews);
router.post('/reviews', performanceController.createReview);
router.patch('/reviews/:id/submit', performanceController.submitReview);

module.exports = router;
