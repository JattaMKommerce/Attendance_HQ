import api from './api';

/**
 * Dispatch real-time in-app notification to an employee or user from any Admin action
 */
export const sendNotification = async ({ employee_id, user_id, title, message, type = 'general', action_url = '/app/employee/profile' }) => {
  try {
    const res = await api.post('/notifications/send', {
      employee_id,
      user_id,
      title,
      message,
      type,
      action_url
    });
    return res.data;
  } catch (err) {
    console.warn('[NotificationApi] Dispatch notification warning:', err.message);
    return null;
  }
};

export default {
  sendNotification
};
