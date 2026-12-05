import api from './api';

/**
 * Website "Book a Demo" leads (public submit + sales CRM)
 */
export const leadApi = {
  async submitDemoRequest(payload) {
    const res = await api.post('/public/demo-requests', payload);
    return res.data;
  },

  async checkAccess() {
    const res = await api.get('/leads/access');
    return res.data;
  },

  async getLeads(params = {}) {
    const res = await api.get('/leads', { params });
    return res.data;
  },

  async updateLead(id, data) {
    const res = await api.patch(`/leads/${id}`, data);
    return res.data;
  },

  async rescoreLead(id) {
    const res = await api.post(`/leads/${id}/rescore`);
    return res.data;
  }
};

export default leadApi;
