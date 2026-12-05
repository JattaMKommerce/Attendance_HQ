import React, { useState, useEffect, useRef } from 'react';
import { 
  Send, MessageSquare, Hash, Users, Clock, 
  ShieldCheck, AlertCircle, RefreshCw, Smile, User
} from 'lucide-react';
import { employeePortalApi } from '../../services/employeePortalApi';

const CHANNELS = [
  { id: 'general', name: 'General Discussion', desc: 'Company-wide updates and casual team coordination' },
  { id: 'operations', name: 'Operations & Floor', desc: 'Floor management, orders and logistics sync' },
  { id: 'shifts', name: 'Shift Handover', desc: 'Clock-in handovers, duty rosters and coverage notes' },
  { id: 'announcements', name: 'HR Announcements', desc: 'Important notices from Human Resources' },
  { id: 'helpdesk', name: 'HR & IT Helpdesk', desc: 'Ask quick questions to HR and IT Admin' }
];

export default function TeamChat() {
  const [activeChannel, setActiveChannel] = useState('general');
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const messagesEndRef = useRef(null);
  const pollingRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const fetchMessages = async (isInitial = false) => {
    if (isInitial) setLoading(true);
    try {
      const res = await employeePortalApi.getChatMessages({ channel: activeChannel });
      if (res.data?.success) {
        setMessages(res.data.data || []);
      }
    } catch (err) {
      if (isInitial) {
        setError('Unable to load chat messages right now.');
      }
    } finally {
      if (isInitial) {
        setLoading(false);
        setTimeout(scrollToBottom, 100);
      }
    }
  };

  useEffect(() => {
    fetchMessages(true);

    // Setup 4-second polling for live updates
    if (pollingRef.current) clearInterval(pollingRef.current);
    pollingRef.current = setInterval(() => {
      fetchMessages(false);
    }, 4000);

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [activeChannel]);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length]);

  const handleSendMessage = async (e) => {
    if (e) e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError(null);
    try {
      const res = await employeePortalApi.sendChatMessage({
        channel: activeChannel,
        message: trimmed
      });
      if (res.data?.success) {
        setInputText('');
        setMessages(prev => [...prev, res.data.data]);
        setTimeout(scrollToBottom, 50);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send message. Please retry.');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const activeChannelObj = CHANNELS.find(c => c.id === activeChannel) || CHANNELS[0];

  const formatMessageTime = (dateStr) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const getRoleBadgeStyle = (role) => {
    const r = (role || 'EMPLOYEE').toUpperCase();
    if (r === 'ADMIN' || r === 'SUPER_ADMIN' || r === 'ORG_ADMIN') {
      return { bg: '#fee2e2', color: '#dc2626', label: 'Admin' };
    }
    if (r === 'HR' || r === 'HR_ADMIN') {
      return { bg: '#eff6ff', color: '#2563eb', label: 'HR' };
    }
    return { bg: '#f1f5f9', color: '#64748b', label: 'Team' };
  };

  return (
    <div className="employee-page-container" style={{ padding: '16px', maxWidth: '1200px', margin: '0 auto', height: 'calc(100vh - 120px)', display: 'flex', flexDirection: 'column' }}>
      
      {/* Top Banner */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h2 style={{ margin: '0 0 2px 0', fontSize: '20px', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MessageSquare size={22} color="#2563eb" />
            Working-Hours Team Coordination
          </h2>
          <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>
            Real-time internal chat for operations, shift updates, and team collaboration.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#16a34a', background: '#dcfce7', padding: '4px 10px', borderRadius: '12px', fontWeight: 600 }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#16a34a' }}></span>
            Active Coordination
          </span>
          <button 
            type="button" 
            onClick={() => fetchMessages(false)}
            title="Refresh Messages"
            style={{ border: '1px solid #e2e8f0', background: '#ffffff', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', color: '#475569' }}
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* Main Chat Layout: Sidebar + Message Box */}
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '260px 1fr', background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 1px 4px rgba(0,0,0,0.05)', overflow: 'hidden' }}>
        
        {/* Left Channels Sidebar */}
        <div style={{ borderRight: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid #e2e8f0', fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            Coordination Channels
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '8px' }}>
            {CHANNELS.map(ch => {
              const isActive = ch.id === activeChannel;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveChannel(ch.id)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: isActive ? '#eff6ff' : 'transparent',
                    color: isActive ? '#1d4ed8' : '#334155',
                    fontWeight: isActive ? 700 : 500,
                    fontSize: '13px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    cursor: 'pointer',
                    marginBottom: '4px',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Hash size={16} color={isActive ? '#2563eb' : '#94a3b8'} />
                  <div style={{ overflow: 'hidden' }}>
                    <div style={{ textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                      {ch.id}
                    </div>
                    <div style={{ fontSize: '11px', color: isActive ? '#3b82f6' : '#94a3b8', fontWeight: 400, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                      {ch.name}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Working-hours tip */}
          <div style={{ padding: '12px 14px', borderTop: '1px solid #e2e8f0', background: '#f1f5f9', fontSize: '11px', color: '#64748b', lineHeight: 1.4 }}>
            🕒 <strong>Working Hours:</strong> Messages are logged for shift continuity and HR coordination.
          </div>
        </div>

        {/* Right Active Channel & Stream */}
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          
          {/* Channel Header */}
          <div style={{ padding: '12px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#ffffff' }}>
            <div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Hash size={18} color="#2563eb" /> #{activeChannelObj.id}
              </div>
              <div style={{ fontSize: '12px', color: '#64748b' }}>
                {activeChannelObj.desc}
              </div>
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8' }}>
              {messages.length} messages
            </div>
          </div>

          {/* Message Stream */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px', background: '#fcfdfd' }}>
            {loading ? (
              <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8', fontSize: '13px' }}>
                Loading #{activeChannel} messages...
              </div>
            ) : messages.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 20px', color: '#94a3b8' }}>
                <MessageSquare size={36} color="#cbd5e1" style={{ margin: '0 auto 10px' }} />
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#64748b' }}>No messages in #{activeChannel} yet</div>
                <div style={{ fontSize: '12px', marginTop: '4px' }}>Start the conversation with your team!</div>
              </div>
            ) : (
              messages.map((m) => {
                const badge = getRoleBadgeStyle(m.sender_role);
                return (
                  <div key={m.id} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                    {/* Avatar */}
                    <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: '#e0e7ff', color: '#4338ca', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '13px', flexShrink: 0 }}>
                      {m.sender_name ? m.sender_name.charAt(0).toUpperCase() : 'U'}
                    </div>

                    {/* Content */}
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                          {m.sender_name}
                        </span>
                        <span style={{ fontSize: '10px', fontWeight: 600, background: badge.bg, color: badge.color, padding: '1px 6px', borderRadius: '4px' }}>
                          {badge.label}
                        </span>
                        <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                          {formatMessageTime(m.created_at)}
                        </span>
                      </div>
                      <div style={{ fontSize: '13.5px', color: '#334155', lineHeight: 1.45, wordBreak: 'break-word', background: '#ffffff', border: '1px solid #f1f5f9', padding: '8px 12px', borderRadius: '8px', boxShadow: '0 1px 2px rgba(0,0,0,0.02)' }}>
                        {m.message}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Error Banner */}
          {error && (
            <div style={{ padding: '8px 16px', background: '#fef2f2', borderTop: '1px solid #fecaca', color: '#dc2626', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertCircle size={14} /> {error}
            </div>
          )}

          {/* Composer Input */}
          <form onSubmit={handleSendMessage} style={{ padding: '14px 16px', borderTop: '1px solid #e2e8f0', background: '#ffffff', display: 'flex', gap: '10px', alignItems: 'center' }}>
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Message #${activeChannel}... (Press Enter to send)`}
              disabled={sending}
              style={{
                flex: 1,
                padding: '10px 14px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontSize: '13.5px',
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
            <button
              type="submit"
              disabled={sending || !inputText.trim()}
              style={{
                padding: '10px 18px',
                borderRadius: '8px',
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '13px',
                cursor: sending || !inputText.trim() ? 'not-allowed' : 'pointer',
                opacity: sending || !inputText.trim() ? 0.6 : 1,
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Send size={15} />
              <span>{sending ? 'Sending...' : 'Send'}</span>
            </button>
          </form>

        </div>

      </div>
    </div>
  );
}

