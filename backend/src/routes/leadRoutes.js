const express = require('express');
const leadController = require('../controllers/leadController');
const { authenticate } = require('../middleware/authMiddleware');

const router = express.Router();

// Sales CRM for website demo requests. Access is checked inside the controller
// (SUPER_ADMIN, or vendor admins listed in LEAD_MANAGER_EMAILS).
router.use(authenticate);
router.get('/access', leadController.getAccess);
router.get('/', leadController.getLeads);
router.patch('/:id', leadController.updateLead);
router.post('/:id/rescore', leadController.rescoreLead);

module.exports = router;
