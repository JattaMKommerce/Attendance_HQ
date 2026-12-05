import api from './api';

export const expenseApi = {
  getExpenses: (params) => api.get('/expenses', { params }),
  createExpense: (data) => api.post('/expenses', data),
  deleteExpense: (id) => api.delete(`/expenses/${id}`),
  reviewExpense: (id, status, reason) => api.patch(`/expenses/${id}/review`, { status, rejection_reason: reason }),
  getCategories: () => api.get('/expenses/categories'),
  createCategory: (data) => api.post('/expenses/categories', data),
  getStats: () => api.get('/expenses/stats'),
};
