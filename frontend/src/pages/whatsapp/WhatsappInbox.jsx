import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  MessageCircle, Search, Plus, Settings, Send, Check, CheckCheck, AlertCircle, X, Copy,
  RefreshCw, QrCode, Smartphone, UserRound, Briefcase, Inbox, Loader2, ShieldAlert
} from 'lucide-react';
import { whatsappApi } from '../../services/whatsappApi';
import './WhatsappInbox.css';

const STATUS = {
  connected: { label: 'Connected', tone: 'ok' },
  qr_required: { label: 'Scan QR to connect', tone: 'warn' },
  disconnected: { label: 'Disconnected', tone: 'bad' },
  not_configured: { label: 'Not set up', tone: 'muted' }
};

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'employee', label: 'Employees' },
  { key: 'candidate', label: 'Candidates' },
  { key: 'lead', label: 'Leads' }
];

const QUICK_REPLIES = [
  { label: 'Punch reminder', text: 'Hi! A quick reminder to punch in on the JMK HRMS app for today. Thank you.' },
  { label: 'Document reminder', text: 'Hi! Please upload your pending documents in the JMK HRMS app (Profile > Documents) at your earliest convenience.' },
  { label: 'Interview invite', text: 'Hi! Thank you for applying to Jatta M Kommerce. We would like to schedule an interview with you. Please share two time slots that work for you this week.' }
];

const TYPE_LABEL = { employee: 'Employee', candidate: 'Candidate', lead: 'Lead' };

const fmtTime = (d) => {
  if (!d) return '';
  const date = new Date(d);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  const y = new Date(today); y.setDate(today.getDate() - 1);
  if (date.toDateString() === y.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
const fmtDay = (d) => new Date(d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const prettyMobile = (m) => (m ? `+${String(m).replace(/^(\d{2})(\d{5})(\d+)$/, '$1 $2 $3')}` : '');
const initials = (name, mobile) => {
  const n = String(name || '').trim();
  if (!n) return String(mobile || '').slice(-2);
  return n.split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
};

function Ticks({ status }) {
  if (status === 'failed') return <span className="wa-tick wa-tick-fail" title="Not sent"><AlertCircle size={13} /></span>;
  if (status === 'read' || status === 'played') return <span className="wa-tick wa-tick-read" title="Read"><CheckCheck size={14} /></span>;
  if (status === 'delivered') return <span className="wa-tick" title="Delivered"><CheckCheck size={14} /></span>;
  return <span className="wa-tick" title="Sent"><Check size={14} /></span>;
}

export default function WhatsappInbox() {
  const [params, setParams] = useSearchParams();
  const [settings, setSettings] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [activeId, setActiveId] = useState(() => Number(params.get('c')) || null);
  const [thread, setThread] = useState({ conversation: null, messages: [] });
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const endRef = useRef(null);
  const lastIdRef = useRef(0);

  const loadSettings = useCallback(async () => {
    try {
      const res = await whatsappApi.getSettings();
      setSettings(res.data.data);
      return res.data.data;
    } catch {
      return null;
    }
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const res = await whatsappApi.getConversations({ search: search || undefined, filter: filter || undefined });
      setConversations(res.data.data || []);
    } catch { /* keep the last list */ }
  }, [search, filter]);

  const loadThread = useCallback(async (id, incremental) => {
    if (!id) return;
    try {
      const res = await whatsappApi.getMessages(id, incremental ? lastIdRef.current : 0);
      const { conversation, messages } = res.data.data;
      setThread(prev => {
        const merged = incremental && prev.conversation?.id === id ? [...prev.messages, ...messages] : messages;
        lastIdRef.current = merged.length ? merged[merged.length - 1].id : 0;
        return { conversation, messages: merged };
      });
    } catch {
      if (!incremental) setThread({ conversation: null, messages: [] });
    }
  }, []);

  // Initial + polling
  useEffect(() => {
    loadSettings().then(s => { if (s && s.can_manage && s.connection_status !== 'connected') setShowSettings(true); });
  }, [loadSettings]);

  useEffect(() => {
    loadConversations();
    const t = setInterval(loadConversations, 5000);
    return () => clearInterval(t);
  }, [loadConversations]);

  useEffect(() => {
    lastIdRef.current = 0;
    if (!activeId) { setThread({ conversation: null, messages: [] }); return undefined; }
    loadThread(activeId, false);
    const t = setInterval(() => loadThread(activeId, true), 4000);
    return () => clearInterval(t);
  }, [activeId, loadThread]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [thread.messages.length, activeId]);

  const openConversation = (id) => {
    setActiveId(id);
    setConversations(prev => prev.map(c => (c.id === id ? { ...c, unread_count: 0 } : c)));
    setError('');
    const next = new URLSearchParams(params);
    next.set('c', id);
    setParams(next, { replace: true });
  };

  const send = async (e) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || !activeId || sending) return;
    setSending(true);
    setError('');
    try {
      await whatsappApi.send({ conversation_id: activeId, text });
      setDraft('');
    } catch (err) {
      setError(err.response?.data?.message || 'Message could not be sent.');
    } finally {
      setSending(false);
      loadThread(activeId, true);
      loadConversations();
    }
  };

  const status = STATUS[settings?.connection_status] || STATUS.not_configured;
  const connected = settings?.connection_status === 'connected';
  const active = thread.conversation;

  const grouped = useMemo(() => {
    const out = [];
    let lastDay = '';
    for (const m of thread.messages) {
      const day = new Date(m.message_at).toDateString();
      if (day !== lastDay) { out.push({ divider: true, key: `d-${day}`, label: fmtDay(m.message_at) }); lastDay = day; }
      out.push(m);
    }
    return out;
  }, [thread.messages]);

  return (
    <div className="page-container wa-page">
      <header className="wa-header">
        <div className="wa-title">
          <span className="wa-logo"><MessageCircle size={20} /></span>
          <div>
            <h1>WhatsApp</h1>
            <p>One company number for HR. Chats with employees, candidates and leads in one inbox.</p>
          </div>
        </div>
        <div className="wa-header-actions">
          <span className={`wa-status wa-status-${status.tone}`}>
            <span className="wa-dot" />{status.label}{connected && settings?.sender_mobile ? ` · ${prettyMobile(settings.sender_mobile)}` : ''}
          </span>
          <button className="wa-btn" onClick={() => setShowNewChat(true)} disabled={!settings || settings.connection_status === 'not_configured'}>
            <Plus size={16} /> New chat
          </button>
          {settings?.can_manage && (
            <button className="wa-btn wa-btn-ghost" onClick={() => setShowSettings(true)}><Settings size={16} /> Settings</button>
          )}
        </div>
      </header>

      {settings && !connected && !settings.can_manage && (
        <div className="wa-banner"><ShieldAlert size={16} /> WhatsApp is not connected yet. Ask an HR admin to link the company number.</div>
      )}

      <div className="wa-shell">
        <aside className="wa-list">
          <div className="wa-search">
            <Search size={15} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, number or message" />
          </div>
          <div className="wa-filters">
            {FILTERS.map(f => (
              <button key={f.key || 'all'} className={filter === f.key ? 'active' : ''} onClick={() => setFilter(f.key)}>{f.label}</button>
            ))}
          </div>
          <div className="wa-conversations">
            {conversations.length === 0 && (
              <div className="wa-empty-list">
                <Inbox size={22} />
                <p>{search || filter ? 'No chats match.' : 'No chats yet. Messages sent to the company number will appear here.'}</p>
              </div>
            )}
            {conversations.map(c => (
              <button key={c.id} className={`wa-conv ${c.id === activeId ? 'active' : ''}`} onClick={() => openConversation(c.id)}>
                <span className={`wa-avatar wa-avatar-${c.contact_type || 'other'}`}>{initials(c.contact_name, c.mobile)}</span>
                <span className="wa-conv-main">
                  <span className="wa-conv-top">
                    <strong>{c.contact_name || prettyMobile(c.mobile)}</strong>
                    <time>{fmtTime(c.last_message_at)}</time>
                  </span>
                  <span className="wa-conv-bottom">
                    <span className="wa-conv-last">{c.last_message || 'No messages yet'}</span>
                    {c.unread_count > 0 && <em>{c.unread_count > 99 ? '99+' : c.unread_count}</em>}
                  </span>
                  {c.contact_type && <span className={`wa-tag wa-tag-${c.contact_type}`}>{TYPE_LABEL[c.contact_type]}</span>}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <section className="wa-thread">
          {!active ? (
            <div className="wa-thread-empty">
              <span className="wa-logo wa-logo-lg"><MessageCircle size={30} /></span>
              <h2>Pick a chat</h2>
              <p>Replies go out from the company WhatsApp number. Everyone on the HR team sees the same inbox, so nothing gets missed.</p>
            </div>
          ) : (
            <>
              <div className="wa-thread-head">
                <span className={`wa-avatar wa-avatar-${active.contact_type || 'other'}`}>{initials(active.contact_name, active.mobile)}</span>
                <div>
                  <strong>{active.contact_name || prettyMobile(active.mobile)}</strong>
                  <span>{prettyMobile(active.mobile)}{active.contact_type ? ` · ${TYPE_LABEL[active.contact_type]}` : ''}</span>
                </div>
              </div>
              <div className="wa-messages">
                {grouped.map(m => m.divider ? (
                  <div key={m.key} className="wa-day"><span>{m.label}</span></div>
                ) : (
                  <div key={m.id} className={`wa-bubble-row ${m.direction === 'outbound' ? 'out' : 'in'}`}>
                    <div className={`wa-bubble ${m.send_status === 'failed' ? 'failed' : ''}`}>
                      {m.source === 'hrms_notification' && <span className="wa-bubble-src">Automatic HRMS alert</span>}
                      {m.message_type !== 'text' && !m.body && <span className="wa-media">[{m.message_type}] Open WhatsApp on the linked phone to view it.</span>}
                      {m.body && <p>{m.body}</p>}
                      <span className="wa-meta">
                        {m.direction === 'outbound' && m.sent_by_name ? `${m.sent_by_name} · ` : ''}
                        {new Date(m.message_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        {m.direction === 'outbound' && <Ticks status={m.send_status} />}
                      </span>
                      {m.send_status === 'failed' && m.error_message && <span className="wa-fail-reason">{m.error_message}</span>}
                    </div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
              <div className="wa-quick">
                {QUICK_REPLIES.map(q => <button key={q.label} onClick={() => setDraft(q.text)}>{q.label}</button>)}
              </div>
              {error && <div className="wa-error"><AlertCircle size={14} /> {error}</div>}
              <form className="wa-composer" onSubmit={send}>
                <textarea
                  rows={1}
                  value={draft}
                  placeholder={connected ? 'Type a message' : 'WhatsApp is not connected. Messages will fail until it is.'}
                  onChange={e => setDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) send(e); }}
                />
                <button type="submit" className="wa-send" disabled={!draft.trim() || sending} aria-label="Send">
                  {sending ? <Loader2 size={18} className="wa-spin" /> : <Send size={18} />}
                </button>
              </form>
            </>
          )}
        </section>
      </div>

      {showSettings && settings?.can_manage && (
        <SettingsDrawer settings={settings} onClose={() => setShowSettings(false)} onChange={setSettings} reload={loadSettings} />
      )}
      {showNewChat && (
        <NewChatModal
          onClose={() => setShowNewChat(false)}
          onStarted={(conversationId) => { setShowNewChat(false); loadConversations(); openConversation(conversationId); }}
        />
      )}
    </div>
  );
}

function NewChatModal({ onClose, onStarted }) {
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState([]);
  const [picked, setPicked] = useState(null);
  const [mobile, setMobile] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      whatsappApi.getContacts(query).then(r => setContacts(r.data.data || [])).catch(() => setContacts([]));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const start = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = picked
        ? { mobile: picked.phone, contact_name: picked.name, text }
        : { mobile, text };
      const res = await whatsappApi.send(payload);
      onStarted(res.data.data.conversation_id);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not start the chat.');
      const id = err.response?.data?.data?.conversation_id;
      if (id) onStarted(id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wa-overlay" onClick={onClose}>
      <form className="wa-modal" onClick={e => e.stopPropagation()} onSubmit={start}>
        <div className="wa-modal-head">
          <h3>New WhatsApp chat</h3>
          <button type="button" className="wa-icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        {!picked ? (
          <>
            <label className="wa-label">Find an employee or candidate</label>
            <div className="wa-search"><Search size={15} /><input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Name or phone" /></div>
            <div className="wa-contact-list">
              {contacts.map(c => (
                <button type="button" key={`${c.type}-${c.id}`} className="wa-contact" onClick={() => setPicked(c)}>
                  {c.type === 'employee' ? <UserRound size={15} /> : <Briefcase size={15} />}
                  <span><strong>{c.name}</strong><small>{c.phone} · {TYPE_LABEL[c.type]}</small></span>
                </button>
              ))}
              {contacts.length === 0 && <p className="wa-hint">No one with a phone number matches. You can type a number below.</p>}
            </div>
            <label className="wa-label">Or send to a number</label>
            <input className="wa-input" value={mobile} onChange={e => setMobile(e.target.value)} placeholder="+91 98765 43210" inputMode="tel" />
          </>
        ) : (
          <div className="wa-picked">
            <span><strong>{picked.name}</strong> · {picked.phone}</span>
            <button type="button" className="wa-link" onClick={() => setPicked(null)}>Change</button>
          </div>
        )}
        <label className="wa-label">Message</label>
        <textarea className="wa-input" rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="Write the first message" />
        {error && <div className="wa-error"><AlertCircle size={14} /> {error}</div>}
        <button type="submit" className="wa-btn wa-btn-primary" disabled={busy || !text.trim() || (!picked && !mobile.trim())}>
          {busy ? <Loader2 size={16} className="wa-spin" /> : <Send size={16} />} Send
        </button>
      </form>
    </div>
  );
}

function SettingsDrawer({ settings, onClose, onChange, reload }) {
  const [form, setForm] = useState({
    api_base_url: settings.api_base_url || '',
    api_key: '',
    instance_id: settings.instance_id || '',
    send_message_url: settings.send_message_url || '',
    status_url: settings.status_url || '',
    connect_url: settings.connect_url || '',
    webhook_secret: '',
    sender_mobile: settings.sender_mobile || ''
  });
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // While waiting for a scan, keep refreshing so the QR and status update by themselves.
  useEffect(() => {
    if (settings.connection_status === 'connected') return undefined;
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
  }, [settings.connection_status, reload]);

  const save = async (extra = {}) => {
    setBusy('save');
    setNote(null);
    try {
      const payload = { ...form, ...extra };
      if (!payload.api_key) delete payload.api_key;
      if (!payload.webhook_secret) delete payload.webhook_secret;
      const res = await whatsappApi.saveSettings(payload);
      onChange(res.data.data);
      set('api_key', '');
      set('webhook_secret', '');
      setNote({ ok: true, text: 'Saved.' });
    } catch (err) {
      setNote({ ok: false, text: err.response?.data?.message || 'Could not save.' });
    } finally {
      setBusy('');
    }
  };

  const run = async (kind) => {
    setBusy(kind);
    setNote(null);
    try {
      const res = kind === 'check' ? await whatsappApi.checkConnection() : await whatsappApi.requestQr();
      const d = res.data.data;
      setNote({ ok: Boolean(d.connected || d.ok), text: d.message });
      await reload();
    } catch (err) {
      setNote({ ok: false, text: err.response?.data?.message || 'Request failed.' });
    } finally {
      setBusy('');
    }
  };

  const toggleNotify = async () => {
    try {
      const res = await whatsappApi.saveSettings({ notify_employees: !settings.notify_employees });
      onChange(res.data.data);
    } catch (err) {
      setNote({ ok: false, text: err.response?.data?.message || 'Could not update.' });
    }
  };

  const copy = (text) => navigator.clipboard?.writeText(text).then(() => setNote({ ok: true, text: 'Webhook URL copied.' }));
  const connected = settings.connection_status === 'connected';

  return (
    <div className="wa-overlay" onClick={onClose}>
      <aside className="wa-drawer" onClick={e => e.stopPropagation()}>
        <div className="wa-modal-head">
          <h3>Connect company WhatsApp</h3>
          <button type="button" className="wa-icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <section className="wa-step">
          <h4><span>1</span> Gateway account</h4>
          <p className="wa-hint">HRMS links WhatsApp through a gateway such as WasenderAPI (the one TripGalileo uses). Create a session there, then paste its API key.</p>
          <label className="wa-label">API base URL</label>
          <input className="wa-input" value={form.api_base_url} onChange={e => set('api_base_url', e.target.value)} placeholder="https://www.wasenderapi.com" />
          <label className="wa-label">Session API key {settings.api_key_set && <small>saved: {settings.api_key_masked}</small>}</label>
          <input className="wa-input" type="password" autoComplete="off" value={form.api_key} onChange={e => set('api_key', e.target.value)} placeholder={settings.api_key_set ? 'Leave blank to keep the saved key' : 'Paste the API key'} />
          <label className="wa-label">Company WhatsApp number</label>
          <input className="wa-input" value={form.sender_mobile} onChange={e => set('sender_mobile', e.target.value)} placeholder="+91 98765 43210" inputMode="tel" />
          <details className="wa-advanced">
            <summary>Advanced (only if your gateway needs them)</summary>
            <label className="wa-label">Instance / session ID</label>
            <input className="wa-input" value={form.instance_id} onChange={e => set('instance_id', e.target.value)} />
            <label className="wa-label">Send message URL</label>
            <input className="wa-input" value={form.send_message_url} onChange={e => set('send_message_url', e.target.value)} placeholder="Default: {base}/api/send-message" />
            <label className="wa-label">Status URL</label>
            <input className="wa-input" value={form.status_url} onChange={e => set('status_url', e.target.value)} placeholder="Default: {base}/api/status" />
            <label className="wa-label">Connect / QR URL</label>
            <input className="wa-input" value={form.connect_url} onChange={e => set('connect_url', e.target.value)} placeholder="Optional: gateway endpoint that returns a QR" />
          </details>
          <button className="wa-btn wa-btn-primary" disabled={busy === 'save'} onClick={() => save()}>
            {busy === 'save' ? <Loader2 size={16} className="wa-spin" /> : <Check size={16} />} Save
          </button>
        </section>

        <section className="wa-step">
          <h4><span>2</span> Webhook</h4>
          <p className="wa-hint">Paste this URL into the gateway's webhook setting and turn on message, QR and session events.</p>
          <div className="wa-copy">
            <code>{settings.webhook_url}</code>
            <button className="wa-icon-btn" onClick={() => copy(settings.webhook_url)} aria-label="Copy webhook URL"><Copy size={15} /></button>
          </div>
          <label className="wa-label">Webhook secret {settings.webhook_secret_set && <small>saved</small>}</label>
          <input className="wa-input" type="password" autoComplete="off" value={form.webhook_secret} onChange={e => set('webhook_secret', e.target.value)} placeholder="Same secret as in the gateway (recommended)" />
          {settings.last_webhook_at
            ? <p className="wa-hint">Last event: {settings.last_webhook_event} · {new Date(settings.last_webhook_at).toLocaleString('en-IN')}</p>
            : <p className="wa-hint">No events received yet.</p>}
        </section>

        <section className="wa-step">
          <h4><span>3</span> Scan to link</h4>
          {connected ? (
            <div className="wa-connected"><CheckCheck size={18} /> Linked{settings.sender_mobile ? ` to ${prettyMobile(settings.sender_mobile)}` : ''}. You can close this panel.</div>
          ) : settings.qr_code ? (
            <div className="wa-qr">
              <QRCodeSVG value={settings.qr_code} size={208} marginSize={2} />
              <ol>
                <li>Open WhatsApp on the company phone.</li>
                <li>Go to <strong>Settings &rsaquo; Linked devices &rsaquo; Link a device</strong>.</li>
                <li>Point the camera at this code. It refreshes automatically.</li>
              </ol>
            </div>
          ) : (
            <div className="wa-qr-wait">
              <QrCode size={26} />
              <p>{settings.api_key_set ? 'Waiting for a QR from the gateway. Press Connect in the gateway dashboard, or use Get QR.' : 'Save the API key first.'}</p>
            </div>
          )}
          <div className="wa-row">
            <button className="wa-btn" disabled={!settings.api_key_set || busy === 'qr'} onClick={() => run('qr')}>
              {busy === 'qr' ? <Loader2 size={16} className="wa-spin" /> : <QrCode size={16} />} Get QR
            </button>
            <button className="wa-btn" disabled={!settings.api_key_set || busy === 'check'} onClick={() => run('check')}>
              {busy === 'check' ? <Loader2 size={16} className="wa-spin" /> : <RefreshCw size={16} />} Check connection
            </button>
          </div>
        </section>

        <section className="wa-step">
          <h4><span>4</span> Automatic alerts</h4>
          <label className="wa-switch">
            <input type="checkbox" checked={settings.notify_employees} onChange={toggleNotify} />
            <span>
              <strong>Send HRMS notifications to employees on WhatsApp</strong>
              <small>Leave and expense decisions, attendance corrections, roster changes and HR notices also go to the employee's WhatsApp, not just the app.</small>
            </span>
          </label>
        </section>

        {note && <div className={`wa-note ${note.ok ? 'ok' : 'bad'}`}>{note.ok ? <Check size={14} /> : <AlertCircle size={14} />} {note.text}</div>}
        {settings.last_error && <div className="wa-note bad"><AlertCircle size={14} /> {settings.last_error}</div>}

        <p className="wa-fineprint"><Smartphone size={13} /> QR-linked gateways use WhatsApp's linked-device login, which WhatsApp does not officially support for businesses. Avoid bulk or unsolicited messages to keep the number safe.</p>
      </aside>
    </div>
  );
}
