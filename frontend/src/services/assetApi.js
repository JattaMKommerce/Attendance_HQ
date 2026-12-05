import api from './api';

export const assetApi = {
  getAssets: (params) => api.get('/assets', { params }),
  createAsset: (data) => api.post('/assets', data),
  updateAsset: (id, data) => api.put(`/assets/${id}`, data),
  deleteAsset: (id) => api.delete(`/assets/${id}`),
  assignAsset: (id, data) => api.post(`/assets/${id}/assign`, data),
  returnAsset: (id, data) => api.post(`/assets/${id}/return`, data),
  getAssetHistory: (id) => api.get(`/assets/${id}/history`),
  getStats: () => api.get('/assets/stats'),
};
