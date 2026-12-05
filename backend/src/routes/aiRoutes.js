const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const aiController = require('../controllers/aiController');
const insightController = require('../controllers/insightController');
const { authenticate, authorizeRole } = require('../middleware/authMiddleware');

// Rate limiting for AI commands (protects LLM tokens & backend resources)
const aiCommandLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 60, // allow up to 60 commands per minute per user/IP
  message: {
    success: false,
    status: 429,
    message: 'Too many AI commands submitted. Please wait a moment before trying again.'
  }
});

// All AI assistant routes require authentication
router.use(authenticate);

router.post('/command', aiCommandLimiter, aiController.handleCommand);
router.post('/confirm', aiController.handleConfirm);
router.get('/suggestions', aiController.getSuggestions);
router.get('/history', aiController.getHistory);
router.get('/briefing', aiController.getBriefing);
router.post('/briefing/actions', aiCommandLimiter, aiController.runBriefingAction);
const autopilotAdmins = authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN');
router.get('/autopilot', autopilotAdmins, aiController.getAutopilot);
router.put('/autopilot', autopilotAdmins, aiController.updateAutopilot);
router.post('/autopilot/:key/run', autopilotAdmins, aiCommandLimiter, aiController.runAutopilotJob);
router.get('/conversations', aiController.getConversations);
router.post('/conversations', aiController.createConversation);
router.get('/conversations/:id/messages', aiController.getConversationMessages);
router.patch('/conversations/:id', aiController.updateConversation);
router.post('/conversations/:id/archive', aiController.archiveConversation);

// Proactive HR Insights & Alert Center (Phase 3C)
router.get('/insights', insightController.getInsights);
router.get('/insights/summary', insightController.getSummary);
router.post('/insights/detect', insightController.detect);
router.post('/insights/:id/read', insightController.markRead);
router.post('/insights/:id/dismiss', insightController.dismiss);
router.post('/insights/:id/explain', insightController.explain);

module.exports = router;

