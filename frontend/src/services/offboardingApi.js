import api from './api';

export const offboardingApi = {
  getRecords: (params) => api.get('/offboarding', { params }),
  createOffboarding: (data) => api.post('/offboarding', data),
  updateChecklist: (id, item_id, done) => api.patch(`/offboarding/${id}/checklist`, { item_id, done }),
  deleteRecord: (id) => api.delete(`/offboarding/${id}`),
  getStats: () => api.get('/offboarding/stats'),
};
