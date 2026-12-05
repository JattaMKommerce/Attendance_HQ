const express = require('express');
const router = express.Router();
const expenseController = require('../controllers/expenseController');
const { authenticate, authorizeRole } = require('../middleware/authMiddleware');

router.use(authenticate);

// Stats & Categories — any org role
router.get('/stats', expenseController.getExpenseStats);
router.get('/categories', expenseController.getCategories);
router.post('/categories', authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN', 'FINANCE'), expenseController.createCategory);

// Expense CRUD
router.get('/', expenseController.getExpenses);
router.post('/', expenseController.createExpense);
router.delete('/:id', expenseController.deleteExpense);

// Approval — HR_ADMIN, ORG_ADMIN, FINANCE only
router.patch('/:id/review', authorizeRole('SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN', 'FINANCE'), expenseController.reviewExpense);

module.exports = router;
