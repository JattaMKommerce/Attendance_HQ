const express = require('express');
const router = express.Router();
const recruitmentController = require('../controllers/recruitmentController');
const { authenticate, authorizeRole } = require('../middleware/authMiddleware');

router.use(authenticate);
router.use(authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN', 'MANAGER'));

// Job Openings
router.get('/jobs', recruitmentController.getJobOpenings);
router.post('/jobs', recruitmentController.createJobOpening);
router.put('/jobs/:id', recruitmentController.updateJobOpening);
router.delete('/jobs/:id', recruitmentController.deleteJobOpening);

// Candidates
router.get('/candidates', recruitmentController.getCandidates);
router.post('/candidates', recruitmentController.createCandidate);
router.put('/candidates/:id', recruitmentController.updateCandidate);
router.patch('/candidates/:id/stage', recruitmentController.updateCandidateStage);
router.delete('/candidates/:id', recruitmentController.deleteCandidate);
router.get('/candidates/:id/history', recruitmentController.getCandidateHistory);

// Interviews
router.get('/interviews', recruitmentController.getInterviews);
router.post('/interviews', recruitmentController.scheduleInterview);
router.patch('/interviews/:id', recruitmentController.updateInterview);

// Pipeline Stats
router.get('/stats', recruitmentController.getPipelineStats);

module.exports = router;
