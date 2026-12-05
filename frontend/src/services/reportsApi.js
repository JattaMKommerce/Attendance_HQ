import api from './api';

export const reportsApi = {
  getAttendanceReport: (params) => api.get('/reports/attendance', { params }),
  getLeaveReport: (params) => api.get('/reports/leave', { params }),
  getPayrollReport: (params) => api.get('/reports/payroll', { params }),
  getHeadcountReport: () => api.get('/reports/headcount'),
  getEmployeeReport: (params) => api.get('/reports/employees', { params }),
};
