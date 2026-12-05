const crypto = require('crypto');
const db = require('../config/db');

/**
 * WhatsApp team inbox.
 *
 * Each organisation links one company WhatsApp number through a WhatsApp gateway
 * (WasenderAPI by default, the same one the TripGalileo CRM uses). The gateway keeps the
 * WhatsApp session alive after the admin scans a QR from WhatsApp > Linked Devices,
 * and posts incoming messages, QR codes and session changes to our webhook.
 *
 * Secrets (gateway API key, webhook secret) are stored encrypted with a key derived from
 * WHATSAPP_ENCRYPTION_KEY or JWT_SECRET.
 */

const DEFAULT_BASE = 'https://www.wasenderapi.com';

// ── secrets ────────────────────────────────────────────────────────────────
const cipherKey = () => crypto.createHash('sha256')
  .update(String(process.env.WHATSAPP_ENCRYPTION_KEY || process.env.JWT_SECRET || 'jmk-hrms-whatsapp'))
  .digest();

function encrypt(plain) {
  if (!plain) return null;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', cipherKey(), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return [iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
}

function decrypt(stored) {
  if (!stored) return '';
  try {
    const [iv, tag, data] = String(stored).split('.');
    const d = crypto.createDecipheriv('aes-256-gcm', cipherKey(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  } catch {
    return '';
  }
}

const mask = (v) => (v ? `${v.slice(0, 4)}••••${v.slice(-4)}` : '');

// ── phone numbers ──────────────────────────────────────────────────────────
/** Digits only, with India's 91 added to bare 10-digit numbers. '' when not a phone number. */
function normalizeMobile(raw) {
  if (!raw) return '';
  let s = String(raw).split('@')[0].split(':')[0];
  let digits = s.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : '';
}
const last10 = (m) => String(m || '').replace(/\D/g, '').slice(-10);

// ── helpers ────────────────────────────────────────────────────────────────
function pick(obj, paths) {
  for (const p of paths) {
    const v = p.split('.').reduce((cur, k) => (cur && typeof cur === 'object' ? cur[k] : undefined), obj);
    if (v !== undefined && v !== null && typeof v !== 'object' && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

function toDate(ts) {
  const n = Number(ts);
  if (!n) return new Date();
  return new Date(n > 9999999999 ? n : n * 1000);
}

async function gatewayRequest(settings, method, url, body) {
  const key = decrypt(settings.api_key_enc);
  if (!key) throw new Error('WhatsApp gateway API key is not set');
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'x-api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000)
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { ok: res.ok, status: res.status, json, text: text.slice(0, 2000) };
}

class WhatsappService {
  constructor() {
    this.normalizeMobile = normalizeMobile;
  }

  // ── settings ─────────────────────────────────────────────────────────────
  async getRawSettings(organizationId) {
    const [[row]] = await db.query('SELECT * FROM whatsapp_settings WHERE organization_id = ?', [organizationId]);
    if (row) return row;
    const token = crypto.randomBytes(24).toString('hex');
    await db.query(
      'INSERT IGNORE INTO whatsapp_settings (organization_id, webhook_token) VALUES (?, ?)',
      [organizationId, token]
    );
    const [[created]] = await db.query('SELECT * FROM whatsapp_settings WHERE organization_id = ?', [organizationId]);
    return created;
  }

  /** Settings safe to send to the browser (secrets masked). */
  publicSettings(row, webhookBaseUrl) {
    const key = decrypt(row.api_key_enc);
    return {
      provider: row.provider,
      api_base_url: row.api_base_url || DEFAULT_BASE,
      api_key_set: Boolean(key),
      api_key_masked: mask(key),
      instance_id: row.instance_id || '',
      send_message_url: row.send_message_url || '',
      status_url: row.status_url || '',
      connect_url: row.connect_url || '',
      webhook_secret_set: Boolean(decrypt(row.webhook_secret_enc)),
      webhook_url: `${webhookBaseUrl}/public/whatsapp/webhook/${row.webhook_token}`,
      connection_status: row.api_key_enc ? row.connection_status : 'not_configured',
      qr_code: row.connection_status === 'connected' ? null : row.qr_code,
      qr_updated_at: row.qr_updated_at,
      sender_mobile: row.sender_mobile || '',
      notify_employees: Boolean(row.notify_employees),
      last_webhook_at: row.last_webhook_at,
      last_webhook_event: row.last_webhook_event,
      last_error: row.last_error
    };
  }

  async saveSettings(organizationId, input, userId) {
    const row = await this.getRawSettings(organizationId);
    const updates = {};
    for (const f of ['api_base_url', 'instance_id', 'send_message_url', 'status_url', 'connect_url']) {
      if (input[f] !== undefined) {
        const v = String(input[f] || '').trim();
        if (v && f.endsWith('_url') && !/^https:\/\//i.test(v)) throw Object.assign(new Error(`${f.replace(/_/g, ' ')} must start with https://`), { status: 400 });
        updates[f] = v || null;
      }
    }
    if (input.sender_mobile !== undefined) updates.sender_mobile = normalizeMobile(input.sender_mobile) || null;
    if (input.notify_employees !== undefined) updates.notify_employees = input.notify_employees ? 1 : 0;
    if (input.api_key) updates.api_key_enc = encrypt(String(input.api_key).trim());
    if (input.clear_api_key) { updates.api_key_enc = null; updates.connection_status = 'not_configured'; }
    if (input.webhook_secret !== undefined) updates.webhook_secret_enc = input.webhook_secret ? encrypt(String(input.webhook_secret).trim()) : null;
    if (input.api_key && row.connection_status === 'not_configured') updates.connection_status = 'disconnected';
    updates.updated_by = userId || null;

    const keys = Object.keys(updates);
    if (keys.length) {
      await db.query(
        `UPDATE whatsapp_settings SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE organization_id = ?`,
        [...keys.map(k => updates[k]), organizationId]
      );
    }
    return this.getRawSettings(organizationId);
  }

  async setStatus(organizationId, fields) {
    const keys = Object.keys(fields);
    if (!keys.length) return;
    await db.query(
      `UPDATE whatsapp_settings SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE organization_id = ?`,
      [...keys.map(k => fields[k]), organizationId]
    );
  }

  /** Ask the gateway whether the session is connected. */
  async checkConnection(organizationId) {
    const s = await this.getRawSettings(organizationId);
    if (!s.api_key_enc) return { connected: false, status: 'not_configured', message: 'Add your WhatsApp gateway API key first.' };
    const url = s.status_url || `${(s.api_base_url || DEFAULT_BASE).replace(/\/+$/, '')}/api/status`;
    try {
      const r = await gatewayRequest(s, 'GET', url);
      const flat = JSON.stringify(r.json || r.text || '').toLowerCase();
      const state = pick(r.json || {}, ['status', 'state', 'data.status', 'data.state', 'connection_status']).toLowerCase();
      const connected = r.ok && (/(^|[^a-z])(connected|online|ready|authenticated|open)([^a-z]|$)/.test(state || flat))
        && !/(disconnect|logged_out|logout|need_scan|qr|unauthor|expired|invalid)/.test(state || '');
      const status = connected ? 'connected' : (/qr|scan|need/.test(state || flat) ? 'qr_required' : 'disconnected');
      await this.setStatus(organizationId, {
        connection_status: status,
        last_error: r.ok ? null : `Gateway replied HTTP ${r.status}`,
        ...(connected ? { qr_code: null } : {})
      });
      return { connected, status, message: connected ? 'WhatsApp is connected.' : (r.ok ? `Gateway says: ${state || 'not connected'}` : `Gateway replied HTTP ${r.status}. Check the API key.`) };
    } catch (err) {
      await this.setStatus(organizationId, { last_error: err.message.slice(0, 480) });
      return { connected: false, status: s.connection_status, message: `Could not reach the gateway: ${err.message}` };
    }
  }

  /** Start/refresh the session on the gateway and capture a QR code when it returns one. */
  async requestQr(organizationId) {
    const s = await this.getRawSettings(organizationId);
    if (!s.connect_url) {
      return { ok: false, message: 'No connect URL saved. Open your gateway dashboard and press Connect there; the QR will appear here once the gateway sends it to the webhook.' };
    }
    const r = await gatewayRequest(s, 'POST', s.connect_url, s.instance_id ? { instance_id: s.instance_id } : undefined)
      .catch(err => ({ ok: false, status: 0, json: null, text: err.message }));
    const qr = pick(r.json || {}, ['data.qrCode', 'data.qr', 'qrCode', 'qr', 'data.code', 'code', 'data.qrcode', 'qrcode']);
    if (qr) {
      await this.setStatus(organizationId, { qr_code: qr, qr_updated_at: new Date(), connection_status: 'qr_required', last_error: null });
      return { ok: true, qr, message: 'Scan this QR from WhatsApp > Linked devices.' };
    }
    const state = pick(r.json || {}, ['data.status', 'status', 'message']);
    if (/connected/i.test(state)) {
      await this.setStatus(organizationId, { connection_status: 'connected', qr_code: null, last_error: null });
      return { ok: true, connected: true, message: 'WhatsApp is already connected.' };
    }
    return { ok: false, message: r.ok ? 'The gateway did not return a QR yet. It will appear here as soon as the gateway sends it.' : `Gateway replied HTTP ${r.status}: ${String(r.text).slice(0, 160)}` };
  }

  // ── contacts & conversations ─────────────────────────────────────────────
  /** Find who a number belongs to: employee, job candidate or demo lead. */
  async identifyContact(organizationId, mobile) {
    const ten = last10(mobile);
    if (ten.length < 10) return null;
    const like = `%${ten}`;
    const [[emp]] = await db.query(
      `SELECT id, CONCAT_WS(' ', first_name, last_name) AS name FROM employees
        WHERE organization_id = ? AND REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '+', '') LIKE ? LIMIT 1`,
      [organizationId, like]
    );
    if (emp) return { type: 'employee', id: emp.id, name: emp.name };
    const [[cand]] = await db.query(
      `SELECT id, COALESCE(name, CONCAT_WS(' ', first_name, last_name)) AS name FROM candidates
        WHERE organization_id = ? AND REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '+', '') LIKE ? ORDER BY id DESC LIMIT 1`,
      [organizationId, like]
    ).catch(() => [[null]]);
    if (cand) return { type: 'candidate', id: cand.id, name: cand.name };
    const [[lead]] = await db.query(
      `SELECT id, full_name AS name FROM demo_requests
        WHERE REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '+', '') LIKE ? ORDER BY id DESC LIMIT 1`,
      [like]
    ).catch(() => [[null]]);
    if (lead) return { type: 'lead', id: lead.id, name: lead.name };
    return null;
  }

  async ensureConversation(organizationId, mobile, nameHint) {
    const [[existing]] = await db.query(
      'SELECT * FROM whatsapp_conversations WHERE organization_id = ? AND mobile = ?', [organizationId, mobile]
    );
    if (existing) {
      if (!existing.contact_type) {
        const who = await this.identifyContact(organizationId, mobile);
        if (who) {
          await db.query('UPDATE whatsapp_conversations SET contact_type = ?, contact_id = ?, contact_name = ? WHERE id = ?',
            [who.type, who.id, who.name, existing.id]);
          return { ...existing, contact_type: who.type, contact_id: who.id, contact_name: who.name };
        }
        if (nameHint && !existing.contact_name) {
          await db.query('UPDATE whatsapp_conversations SET contact_name = ? WHERE id = ?', [nameHint, existing.id]);
        }
      }
      return existing;
    }
    const who = await this.identifyContact(organizationId, mobile);
    await db.query(
      `INSERT IGNORE INTO whatsapp_conversations (organization_id, mobile, contact_name, contact_type, contact_id)
       VALUES (?, ?, ?, ?, ?)`,
      [organizationId, mobile, who ? who.name : (nameHint || null), who ? who.type : null, who ? who.id : null]
    );
    const [[row]] = await db.query('SELECT * FROM whatsapp_conversations WHERE organization_id = ? AND mobile = ?', [organizationId, mobile]);
    return row;
  }

  async recordMessage(organizationId, conversation, msg) {
    const at = msg.message_at || new Date();
    const [result] = await db.query(
      `INSERT INTO whatsapp_messages
         (organization_id, conversation_id, mobile, direction, message_type, body, media_url, wa_message_id, send_status, source, error_message, sent_by, message_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [organizationId, conversation.id, conversation.mobile, msg.direction, msg.message_type || 'text', msg.body || null,
        msg.media_url || null, msg.wa_message_id || null, msg.send_status || null, msg.source || 'inbox',
        msg.error_message || null, msg.sent_by || null, at]
    );
    const preview = msg.body || (msg.message_type !== 'text' ? `[${msg.message_type}]` : '');
    await db.query(
      `UPDATE whatsapp_conversations
          SET last_message = ?, last_message_at = ?, unread_count = unread_count + ?
        WHERE id = ?`,
      [String(preview).slice(0, 500), at, msg.direction === 'inbound' ? 1 : 0, conversation.id]
    );
    return result.insertId;
  }

  // ── sending ──────────────────────────────────────────────────────────────
  /**
   * Send a text from the organisation's linked number.
   * `private: true` (sign-in codes) sends without saving the message in the shared team inbox.
   */
  async sendText(organizationId, mobileRaw, text, { sentBy = null, contactName = null, source = 'inbox', private: isPrivate = false } = {}) {
    const mobile = normalizeMobile(mobileRaw);
    if (!mobile) throw Object.assign(new Error('That does not look like a valid WhatsApp number'), { status: 400 });
    const body = String(text || '').trim();
    if (!body) throw Object.assign(new Error('Message is empty'), { status: 400 });
    if (body.length > 4000) throw Object.assign(new Error('Message is too long (max 4000 characters)'), { status: 400 });

    const s = await this.getRawSettings(organizationId);
    if (!s.api_key_enc) throw Object.assign(new Error('Connect WhatsApp first (Settings > WhatsApp gateway)'), { status: 409 });

    if (isPrivate && s.connection_status !== 'connected') {
      return { id: null, conversation_id: null, status: 'failed', error: 'WhatsApp is not connected' };
    }
    const conversation = isPrivate ? null : await this.ensureConversation(organizationId, mobile, contactName);
    const url = s.send_message_url || `${(s.api_base_url || DEFAULT_BASE).replace(/\/+$/, '')}/api/send-message`;
    const payload = { to: `+${mobile}`, text: body };
    if (s.instance_id) payload.instance_id = s.instance_id;

    let status = 'failed';
    let waId = null;
    let error = null;
    try {
      const r = await gatewayRequest(s, 'POST', url, payload);
      if (r.ok && r.json?.success !== false) {
        status = 'sent';
        waId = pick(r.json || {}, ['data.msgId', 'data.messageId', 'data.id', 'data.key.id', 'messageId', 'message_id', 'id']) || null;
      } else {
        error = pick(r.json || {}, ['message', 'error', 'data.message']) || `Gateway replied HTTP ${r.status}`;
        if (r.status === 401 || r.status === 403) await this.setStatus(organizationId, { last_error: error.slice(0, 480) });
      }
    } catch (err) {
      error = err.message;
    }

    if (isPrivate) return { id: null, conversation_id: null, status, error };
    const id = await this.recordMessage(organizationId, conversation, {
      direction: 'outbound', body, wa_message_id: waId, send_status: status, source, error_message: error ? String(error).slice(0, 480) : null, sent_by: sentBy
    });
    return { id, conversation_id: conversation.id, status, error };
  }

  /**
   * Mirror an HRMS notification to an employee's WhatsApp when the organisation enabled it.
   * Fire-and-forget: never throws, never slows the caller down meaningfully.
   */
  async mirrorNotification(organizationId, userId, { title, message }) {
    try {
      const [[s]] = await db.query(
        "SELECT notify_employees, api_key_enc, connection_status FROM whatsapp_settings WHERE organization_id = ?",
        [organizationId]
      );
      if (!s || !s.notify_employees || !s.api_key_enc || s.connection_status !== 'connected') return;
      const [[emp]] = await db.query(
        'SELECT phone, first_name FROM employees WHERE user_id = ? AND organization_id = ? AND phone IS NOT NULL LIMIT 1',
        [userId, organizationId]
      );
      if (!emp || !normalizeMobile(emp.phone)) return;
      const text = `*${String(title || 'HRMS update').replace(/\*/g, '')}*\n${message || ''}\n\n— JMK HRMS`;
      await this.sendText(organizationId, emp.phone, text, { source: 'hrms_notification', contactName: emp.first_name });
    } catch (err) {
      console.warn('[WhatsApp] Could not mirror notification:', err.message);
    }
  }

  // ── webhook ──────────────────────────────────────────────────────────────
  verifySignature(settings, rawBody, headers) {
    const secret = decrypt(settings.webhook_secret_enc);
    if (!secret) return true;
    const sig = String(headers['x-webhook-signature'] || headers['x-webhook-secret'] || '').trim();
    if (!sig) return false;
    const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
    if (safeEq(sig, secret)) return true;
    const hmac = crypto.createHmac('sha256', secret).update(rawBody || '').digest('hex');
    return safeEq(sig, hmac) || safeEq(sig, `sha256=${hmac}`);
  }

  messageObjects(payload) {
    const d = payload.data ?? payload;
    const list = [];
    if (Array.isArray(d?.messages)) list.push(...d.messages);
    else if (d?.messages && typeof d.messages === 'object') list.push(d.messages);
    else if (Array.isArray(d)) list.push(...d);
    else if (d && typeof d === 'object') list.push(d);
    return list.filter(m => m && typeof m === 'object' && (m.key || m.message || m.body || m.text));
  }

  async processWebhook(token, payload, rawBody, headers) {
    const [[s]] = await db.query('SELECT * FROM whatsapp_settings WHERE webhook_token = ?', [token]);
    if (!s) return { status: 404, body: { success: false, message: 'Unknown webhook' } };
    if (!this.verifySignature(s, rawBody, headers)) {
      await this.setStatus(s.organization_id, { last_error: 'Webhook signature did not match. Check the webhook secret.' });
      return { status: 401, body: { success: false, message: 'Invalid signature' } };
    }
    const orgId = s.organization_id;
    const event = pick(payload, ['event', 'type']).toLowerCase();
    await this.setStatus(orgId, { last_webhook_at: new Date(), last_webhook_event: event.slice(0, 110) || 'unknown' });

    if (event.includes('qr')) {
      const qr = pick(payload, ['data.qr', 'data.qrCode', 'qr', 'data.code', 'code', 'data.qrcode', 'qrcode']);
      if (qr) await this.setStatus(orgId, { qr_code: qr, qr_updated_at: new Date(), connection_status: 'qr_required', last_error: null });
      return { status: 200, body: { success: true, processed: qr ? 1 : 0 } };
    }

    if (event === 'session.status' || event.includes('connection')) {
      const state = pick(payload, ['data.status', 'status', 'data.state', 'state']).toLowerCase();
      const status = /^(connected|open|ready|online|authenticated)$/.test(state) ? 'connected'
        : (/qr|scan|need/.test(state) ? 'qr_required' : 'disconnected');
      await this.setStatus(orgId, { connection_status: status, ...(status === 'connected' ? { qr_code: null, last_error: null } : {}) });
      if (status === 'disconnected' && s.connection_status === 'connected') {
        const notificationService = require('./notificationService');
        await notificationService.notifyAdmins(orgId, {
          title: 'WhatsApp disconnected',
          message: 'The company WhatsApp number was logged out. Open WhatsApp in HRMS and scan the QR again to reconnect.',
          type: 'whatsapp', actionUrl: '/app/whatsapp'
        });
      }
      return { status: 200, body: { success: true, processed: 1 } };
    }

    if (event.includes('update') && event.includes('message')) {
      const id = pick(payload, ['data.key.id', 'data.id', 'data.messageId', 'messageId']);
      const st = pick(payload, ['data.update.status', 'data.status', 'status']);
      if (id && st) {
        const map = { 2: 'sent', 3: 'delivered', 4: 'read', 5: 'played', server_ack: 'sent', delivery_ack: 'delivered', read: 'read' };
        await db.query('UPDATE whatsapp_messages SET send_status = ? WHERE organization_id = ? AND wa_message_id = ?',
          [map[String(st).toLowerCase()] || String(st).toLowerCase().slice(0, 28), orgId, id]);
      }
      return { status: 200, body: { success: true, processed: id ? 1 : 0 } };
    }

    let processed = 0;
    for (const m of this.messageObjects(payload)) {
      const fromMe = m.key?.fromMe === true || m.key?.fromMe === 'true';
      const jid = pick(m, ['key.cleanedSenderPn', 'key.senderPn', 'key.remoteJid', 'remoteJid', 'from', 'sender']);
      if (/@g\.us$/.test(jid) || /status@broadcast/.test(jid)) continue; // skip groups and status updates
      const mobile = normalizeMobile(fromMe ? pick(m, ['key.remoteJid', 'to']) : jid);
      if (!mobile) continue;
      const waId = pick(m, ['key.id', 'id', 'messageId']);
      if (waId) {
        const [[dupe]] = await db.query('SELECT id FROM whatsapp_messages WHERE organization_id = ? AND wa_message_id = ? LIMIT 1', [orgId, waId]);
        if (dupe) continue;
      }
      const msgObj = m.message || {};
      let type = 'text';
      for (const [k, t] of [['imageMessage', 'image'], ['videoMessage', 'video'], ['audioMessage', 'audio'], ['documentMessage', 'document'], ['stickerMessage', 'sticker'], ['locationMessage', 'location']]) {
        if (msgObj[k]) { type = t; break; }
      }
      const body = pick(m, ['messageBody', 'body', 'text']) ||
        pick(msgObj, ['conversation', 'extendedTextMessage.text', 'imageMessage.caption', 'videoMessage.caption', 'documentMessage.caption', 'documentMessage.fileName']);
      const conversation = await this.ensureConversation(orgId, mobile, pick(m, ['pushName', 'notifyName', 'senderName']));
      const wasUnread = conversation.unread_count > 0;
      await this.recordMessage(orgId, conversation, {
        direction: fromMe ? 'outbound' : 'inbound', message_type: type, body, wa_message_id: waId || null,
        send_status: fromMe ? 'sent' : 'received', source: fromMe ? 'phone' : 'inbox', message_at: toDate(pick(m, ['messageTimestamp', 'timestamp']))
      });
      if (s.connection_status !== 'connected') await this.setStatus(orgId, { connection_status: 'connected', qr_code: null });
      if (!fromMe && !wasUnread) {
        const notificationService = require('./notificationService');
        const who = conversation.contact_name || `+${mobile}`;
        await notificationService.notifyAdmins(orgId, {
          title: `WhatsApp: ${who}`,
          message: (body || `Sent a ${type}`).slice(0, 180),
          type: 'whatsapp', actionUrl: `/app/whatsapp?c=${conversation.id}`
        }, { roles: ['ORG_ADMIN', 'HR_ADMIN'] });
      }
      processed++;
    }
    return { status: 200, body: { success: true, processed } };
  }
}

module.exports = new WhatsappService();
module.exports.normalizeMobile = normalizeMobile;
