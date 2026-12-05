import api from './api';

export const whatsappApi = {
  getSettings: () => api.get('/whatsapp/settings'),
  saveSettings: (data) => api.put('/whatsapp/settings', data),
  checkConnection: () => api.post('/whatsapp/settings/check'),
  requestQr: () => api.post('/whatsapp/settings/qr'),
  getConversations: (params) => api.get('/whatsapp/conversations', { params }),
  getMessages: (id, afterId) => api.get(`/whatsapp/conversations/${id}/messages`, { params: afterId ? { after_id: afterId } : {} }),
  getContacts: (search) => api.get('/whatsapp/contacts', { params: { search } }),
  send: (data) => api.post('/whatsapp/send', data),
};
