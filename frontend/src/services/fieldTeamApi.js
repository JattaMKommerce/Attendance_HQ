import api from './api';

export const fieldTeamApi = {
  // HR / managers
  getLive: () => api.get('/field-team/live'),
  getTrail: (employeeId, date) => api.get(`/field-team/${employeeId}/trail`, { params: { date } }),
  setTracking: (employeeId, enabled) => api.patch(`/field-team/${employeeId}/tracking`, { enabled }),
  getPunches: (date) => api.get('/attendance/punches', { params: { date } }),
  getSelfie: (logId) => api.get(`/attendance/punches/${logId}/selfie`, { responseType: 'blob' }),
  getPunchPolicy: () => api.get('/attendance/punch-policy'),
  savePunchPolicy: (data) => api.put('/attendance/punch-policy', data),

  // Employee app
  myStatus: () => api.get('/employee/location/status'),
  giveConsent: (accepted) => api.post('/employee/location/consent', { accepted }),
  sendPings: (pings) => api.post('/employee/location/pings', { pings }),
};

export default fieldTeamApi;
