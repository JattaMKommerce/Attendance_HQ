const express = require('express');
const router = express.Router();
const assetController = require('../controllers/assetController');
const { authenticate, authorizeRole } = require('../middleware/authMiddleware');

router.use(authenticate);
router.use(authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN'));

router.get('/', assetController.getAssets);
router.post('/', assetController.createAsset);
router.get('/stats', assetController.getAssetStats);
router.put('/:id', assetController.updateAsset);
router.delete('/:id', assetController.deleteAsset);
router.post('/:id/assign', assetController.assignAsset);
router.post('/:id/return', assetController.returnAsset);
router.get('/:id/history', assetController.getAssetHistory);

module.exports = router;
