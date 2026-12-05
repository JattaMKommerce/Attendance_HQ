const db = require('../config/db');
const whatsappService = require('../services/whatsappService');

const SETTINGS_ROLES = ['SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN'];
const canManageSettings = (user) => (user.roles || []).some(r => SETTINGS_ROLES.includes(r));

/** Public base URL of this API, used to show the webhook address to paste into the gateway. */
function apiBaseUrl(req) {
  if (process.env.PUBLIC_API_URL) return process.env.PUBLIC_API_URL.replace(/\/+$/, '');
  if (process.env.NODE_ENV === 'production') return 'https://hrms.jattamkommerce.com/api';
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0];
  return `${proto}://${req.get('host')}/api`;
}

class WhatsappController {
  async getSettings(req, res, next) {
    try {
      const row = await whatsappService.getRawSettings(req.user.organization_id);
      const data = whatsappService.publicSettings(row, apiBaseUrl(req));
      if (!canManageSettings(req.user)) {
        // Inbox users only need to know whether WhatsApp is usable.
        return res.json({ success: true, data: { connection_status: data.connection_status, sender_mobile: data.sender_mobile, can_manage: false } });
      }
      res.json({ success: true, data: { ...data, can_manage: true } });
    } catch (err) { next(err); }
  }

  async saveSettings(req, res, next) {
    try {
      if (!canManageSettings(req.user)) return res.status(403).json({ success: false, message: 'Only HR or organisation admins can change WhatsApp settings' });
      const row = await whatsappService.saveSettings(req.user.organization_id, req.body || {}, req.user.id);
      res.json({ success: true, message: 'WhatsApp settings saved', data: { ...whatsappService.publicSettings(row, apiBaseUrl(req)), can_manage: true } });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ success: false, message: err.message });
      next(err);
    }
  }

  async checkConnection(req, res, next) {
    try {
      if (!canManageSettings(req.user)) return res.status(403).json({ success: false, message: 'Not allowed' });
      res.json({ success: true, data: await whatsappService.checkConnection(req.user.organization_id) });
    } catch (err) { next(err); }
  }

  async requestQr(req, res, next) {
    try {
      if (!canManageSettings(req.user)) return res.status(403).json({ success: false, message: 'Not allowed' });
      res.json({ success: true, data: await whatsappService.requestQr(req.user.organization_id) });
    } catch (err) { next(err); }
  }

  async getConversations(req, res, next) {
    try {
      const orgId = req.user.organization_id;
      const { search, filter } = req.query;
      let sql = 'SELECT * FROM whatsapp_conversations WHERE organization_id = ?';
      const params = [orgId];
      if (search) {
        sql += ' AND (contact_name LIKE ? OR mobile LIKE ? OR last_message LIKE ?)';
        const q = `%${String(search).replace(/[%_]/g, '')}%`;
        params.push(q, q, q);
      }
      if (filter === 'unread') sql += ' AND unread_count > 0';
      if (['employee', 'candidate', 'lead'].includes(filter)) { sql += ' AND contact_type = ?'; params.push(filter); }
      sql += ' ORDER BY COALESCE(last_message_at, created_at) DESC LIMIT 300';
      const [rows] = await db.query(sql, params);
      const [[{ unread }]] = await db.query('SELECT COALESCE(SUM(unread_count), 0) AS unread FROM whatsapp_conversations WHERE organization_id = ?', [orgId]);
      res.json({ success: true, data: rows, unread_total: Number(unread) || 0 });
    } catch (err) { next(err); }
  }

  async getMessages(req, res, next) {
    try {
      const orgId = req.user.organization_id;
      const [[conv]] = await db.query('SELECT * FROM whatsapp_conversations WHERE id = ? AND organization_id = ?', [req.params.id, orgId]);
      if (!conv) return res.status(404).json({ success: false, message: 'Conversation not found' });
      const afterId = Number(req.query.after_id) || 0;
      const [messages] = await db.query(
        `SELECT m.*, CONCAT_WS(' ', u.first_name, u.last_name) AS sent_by_name
           FROM whatsapp_messages m LEFT JOIN users u ON u.id = m.sent_by
          WHERE m.conversation_id = ? AND m.organization_id = ? AND m.id > ?
          ORDER BY m.message_at ASC, m.id ASC LIMIT 500`,
        [conv.id, orgId, afterId]
      );
      if (conv.unread_count > 0) await db.query('UPDATE whatsapp_conversations SET unread_count = 0 WHERE id = ?', [conv.id]);
      res.json({ success: true, data: { conversation: { ...conv, unread_count: 0 }, messages } });
    } catch (err) { next(err); }
  }

  async send(req, res, next) {
    try {
      const orgId = req.user.organization_id;
      const { conversation_id, text } = req.body || {};
      let { mobile, contact_name } = req.body || {};
      if (conversation_id) {
        const [[conv]] = await db.query('SELECT mobile, contact_name FROM whatsapp_conversations WHERE id = ? AND organization_id = ?', [conversation_id, orgId]);
        if (!conv) return res.status(404).json({ success: false, message: 'Conversation not found' });
        mobile = conv.mobile;
        contact_name = conv.contact_name;
      }
      if (!mobile && req.body?.employee_id) {
        const [[emp]] = await db.query("SELECT phone, CONCAT_WS(' ', first_name, last_name) AS name FROM employees WHERE id = ? AND organization_id = ?", [req.body.employee_id, orgId]);
        if (!emp || !emp.phone) return res.status(400).json({ success: false, message: 'This employee has no phone number on file' });
        mobile = emp.phone;
        contact_name = emp.name;
      }
      const result = await whatsappService.sendText(orgId, mobile, text, { sentBy: req.user.id, contactName: contact_name });
      if (result.status !== 'sent') {
        return res.status(502).json({ success: false, message: `WhatsApp did not accept the message: ${result.error || 'unknown error'}`, data: result });
      }
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ success: false, message: err.message });
      next(err);
    }
  }

  /** People with a phone number the user can start a chat with. */
  async getContacts(req, res, next) {
    try {
      const orgId = req.user.organization_id;
      const q = `%${String(req.query.search || '').replace(/[%_]/g, '')}%`;
      const [employees] = await db.query(
        `SELECT id, CONCAT_WS(' ', first_name, last_name) AS name, phone, 'employee' AS type FROM employees
          WHERE organization_id = ? AND phone IS NOT NULL AND phone <> ''
            AND (CONCAT_WS(' ', first_name, last_name) LIKE ? OR phone LIKE ?) ORDER BY first_name LIMIT 20`,
        [orgId, q, q]
      );
      const [candidates] = await db.query(
        `SELECT id, COALESCE(name, CONCAT_WS(' ', first_name, last_name)) AS name, phone, 'candidate' AS type FROM candidates
          WHERE organization_id = ? AND phone IS NOT NULL AND phone <> ''
            AND (COALESCE(name, first_name) LIKE ? OR phone LIKE ?) ORDER BY id DESC LIMIT 10`,
        [orgId, q, q]
      ).catch(() => [[]]);
      res.json({ success: true, data: [...employees, ...candidates] });
    } catch (err) { next(err); }
  }

  async webhook(req, res) {
    try {
      const result = await whatsappService.processWebhook(req.params.token, req.body || {}, req.rawBody, req.headers);
      res.status(result.status).json(result.body);
    } catch (err) {
      console.error('[WhatsApp] Webhook error:', err.message);
      // Reply 200 so the gateway does not hammer us with retries for a bug on our side.
      res.status(200).json({ success: false, message: 'Webhook received but could not be processed' });
    }
  }
}

module.exports = new WhatsappController();
