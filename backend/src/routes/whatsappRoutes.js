const express = require('express');
const whatsappController = require('../controllers/whatsappController');
const { authenticate, authorizeRole } = require('../middleware/authMiddleware');

const router = express.Router();

// Team inbox: admins, HR and managers. Settings changes are further limited in the controller.
router.use(authenticate, authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN', 'MANAGER'));

router.get('/settings', whatsappController.getSettings);
router.put('/settings', whatsappController.saveSettings);
router.post('/settings/check', whatsappController.checkConnection);
router.post('/settings/qr', whatsappController.requestQr);
router.get('/conversations', whatsappController.getConversations);
router.get('/conversations/:id/messages', whatsappController.getMessages);
router.get('/contacts', whatsappController.getContacts);
router.post('/send', whatsappController.send);

module.exports = router;
