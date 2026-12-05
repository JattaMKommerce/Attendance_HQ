import api from './api';

export const settingsApi = {
  getSettings: () => api.get('/settings'),
  updateSettings: (data) => api.put('/settings', data),
  getDepartments: () => api.get('/settings/departments'),
  getDesignations: () => api.get('/settings/designations'),
  deleteDepartment: (id) => api.delete(`/settings/departments/${id}`),
  deleteDesignation: (id) => api.delete(`/settings/designations/${id}`),
};
