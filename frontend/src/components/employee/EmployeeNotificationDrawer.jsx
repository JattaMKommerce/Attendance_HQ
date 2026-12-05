import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Bell, Check, CheckCheck, X, Clock, Calendar, MessageSquare, 
  UserCheck, FileText, Megaphone, ChevronRight, Volume2, VolumeX, Sparkles,
  TrendingUp, Award, AlertTriangle, LogOut, CreditCard, Laptop, Package
} from 'lucide-react';

const formatTimeAgo = (dateStr) => {
  if (!dateStr) return 'Recent';
  try {
    const date = new Date(dateStr);
    const now = new Date();
    const diffSecs = Math.floor((now - date) / 1000);
    
    if (diffSecs < 60) return 'Just now';
    const diffMins = Math.floor(diffSecs / 60);
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return 'Recent';
  }
};

const getNotificationMeta = (item) => {
  const type = (item.type || '').toLowerCase();
  const title = (item.title || '').toLowerCase();

  // Onboarding
  if (type.includes('onboard') || title.includes('welcome')) {
    return {
      icon: UserCheck,
      bgColor: '#ecfdf5',
      textColor: '#059669',
      borderColor: '#a7f3d0',
      tag: 'Onboarding',
      defaultPath: '/app/employee/profile'
    };
  }

  // Probation
  if (type.includes('probation') || title.includes('probation')) {
    return {
      icon: UserCheck,
      bgColor: '#f3e8ff',
      textColor: '#7e22ce',
      borderColor: '#e9d5ff',
      tag: 'Probation',
      defaultPath: '/app/employee/profile'
    };
  }

  // Performance & PIP
  if (type.includes('performance') || type.includes('pip') || title.includes('pip') || title.includes('performance review')) {
    return {
      icon: TrendingUp,
      bgColor: '#e0e7ff',
      textColor: '#4338ca',
      borderColor: '#c7d2fe',
      tag: 'Performance & PIP',
      defaultPath: '/app/employee/profile'
    };
  }

  // Employee Actions (Promotion, Transfer, Salary Revision)
  if (type.includes('employee_action') || title.includes('action:') || title.includes('promotion') || title.includes('transfer')) {
    return {
      icon: Award,
      bgColor: '#fef3c7',
      textColor: '#b45309',
      borderColor: '#fde68a',
      tag: 'Employee Action',
      defaultPath: '/app/employee/profile'
    };
  }

  // Employee Relations
  if (type.includes('employee_relations') || title.includes('relations') || title.includes('warning') || title.includes('case')) {
    return {
      icon: AlertTriangle,
      bgColor: '#ffe4e6',
      textColor: '#e11d48',
      borderColor: '#fecdd3',
      tag: 'Employee Relations',
      defaultPath: '/app/employee/profile'
    };
  }

  // Separation
  if (type.includes('separation') || title.includes('separation') || title.includes('resignation')) {
    return {
      icon: LogOut,
      bgColor: '#ffedd5',
      textColor: '#c2410c',
      borderColor: '#fed7aa',
      tag: 'Separation',
      defaultPath: '/app/employee/profile'
    };
  }

  // Full & Final Settlement
  if (type.includes('settlement') || title.includes('settlement')) {
    return {
      icon: CreditCard,
      bgColor: '#ccfbf1',
      textColor: '#0f766e',
      borderColor: '#99f6e4',
      tag: 'Settlement',
      defaultPath: '/app/employee/payslips'
    };
  }

  // Asset Management
  if (type.includes('asset') || title.includes('asset')) {
    return {
      icon: Laptop,
      bgColor: '#e0f2fe',
      textColor: '#0369a1',
      borderColor: '#bae6fd',
      tag: 'Asset Assigned',
      defaultPath: '/app/employee/profile'
    };
  }

  // Offboarding
  if (type.includes('offboard') || title.includes('offboarding')) {
    return {
      icon: Package,
      bgColor: '#f1f5f9',
      textColor: '#334155',
      borderColor: '#cbd5e1',
      tag: 'Offboarding',
      defaultPath: '/app/employee/profile'
    };
  }

  // Leave
  if (type.includes('leave') || title.includes('leave')) {
    const isApproved = title.includes('approved') || (item.message && item.message.toLowerCase().includes('approved'));
    return {
      icon: Calendar,
      bgColor: isApproved ? '#ecfdf5' : '#fef2f2',
      textColor: isApproved ? '#059669' : '#dc2626',
      borderColor: isApproved ? '#a7f3d0' : '#fecaca',
      tag: 'Leave',
      defaultPath: '/app/employee/leave'
    };
  }

  // JMK Social
  if (type.includes('social') || title.includes('post') || title.includes('feed')) {
    return {
      icon: MessageSquare,
      bgColor: '#eff6ff',
      textColor: '#2563eb',
      borderColor: '#bfdbfe',
      tag: 'Social Feed',
      defaultPath: '/app/employee/social'
    };
  }

  // Payroll / Payslip
  if (type.includes('payslip') || title.includes('payslip') || title.includes('salary')) {
    return {
      icon: FileText,
      bgColor: '#ecfdf5',
      textColor: '#047857',
      borderColor: '#a7f3d0',
      tag: 'Payslip',
      defaultPath: '/app/employee/payslips'
    };
  }

  // Attendance
  if (type.includes('attendance') || title.includes('clock') || title.includes('punch')) {
    return {
      icon: Clock,
      bgColor: '#fffbeb',
      textColor: '#b45309',
      borderColor: '#fde68a',
      tag: 'Attendance',
      defaultPath: '/app/employee/attendance'
    };
  }

  // Notices / Announcements
  if (type.includes('announcement') || title.includes('announcement') || title.includes('notice')) {
    return {
      icon: Megaphone,
      bgColor: '#fff7ed',
      textColor: '#c2410c',
      borderColor: '#ffedd5',
      tag: 'Notice',
      defaultPath: '/app/employee/announcements'
    };
  }

  return {
    icon: Bell,
    bgColor: '#f1f5f9',
    textColor: '#475569',
    borderColor: '#e2e8f0',
    tag: 'Notification',
    defaultPath: '/app/employee/dashboard'
  };
};

export default function EmployeeNotificationDrawer({
  isOpen,
  onClose,
  notifications = [],
  unreadCount = 0,
  onMarkRead,
  onMarkAllRead,
  soundActive,
  onToggleSound,
  onTestChime
}) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState('all'); // 'all' | 'unread'

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filteredNotifications = notifications.filter(n => {
    if (filter === 'unread') return !n.is_read;
    return true;
  });

  const handleNotificationClick = (item) => {
    const meta = getNotificationMeta(item);

    // 1. Mark as read immediately
    if (!item.is_read && onMarkRead) {
      onMarkRead(item.id);
    }

    // 2. Close drawer
    onClose();

    // 3. Resolve target redirect URL
    let targetUrl = item.action_url || meta.defaultPath;

    // Convert admin routes to employee portal routes if needed
    if (targetUrl === '/app/social') targetUrl = '/app/employee/social';
    if (targetUrl === '/app/leave') targetUrl = '/app/employee/leave';
    if (targetUrl.startsWith('/app/employees/')) targetUrl = '/app/employee/profile';

    navigate(targetUrl);
  };

  return (
    <>
      {/* Backdrop */}
      <div 
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.45)',
          backdropFilter: 'blur(3px)',
          WebkitBackdropFilter: 'blur(3px)',
          zIndex: 99998,
          animation: 'fadeIn 0.2s ease forwards'
        }}
        aria-hidden="true"
      />

      {/* Drawer Container (Desktop: Flyout Card / Mobile: Bottom-Sheet Drawer) */}
      <div 
        role="dialog"
        aria-modal="true"
        aria-label="Notifications"
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: '100%',
          maxWidth: '430px',
          backgroundColor: '#ffffff',
          boxShadow: '-8px 0 32px rgba(15, 23, 42, 0.18)',
          zIndex: 99999,
          display: 'flex',
          flexDirection: 'column',
          animation: 'slideInRight 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards',
          borderLeft: '1px solid #e2e8f0'
        }}
      >
        {/* Header */}
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid #f1f5f9',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Bell size={18} strokeWidth={2.5} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ margin: 0, fontSize: '17px', fontWeight: '700', color: '#0f172a' }}>
                  Notifications
                </h2>
                {unreadCount > 0 && (
                  <span style={{
                    backgroundColor: '#ef4444',
                    color: '#ffffff',
                    fontSize: '11px',
                    fontWeight: '700',
                    padding: '2px 7px',
                    borderRadius: '12px'
                  }}>
                    {unreadCount} new
                  </span>
                )}
              </div>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                Real-time admin actions, leaves & posts
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {/* Sound Toggle Button */}
            <button
              type="button"
              onClick={onToggleSound}
              title={soundActive ? "Notification Sound: Active (Click to mute)" : "Notification Sound: Muted (Click to enable)"}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                backgroundColor: soundActive ? '#eff6ff' : '#f8fafc',
                color: soundActive ? '#2563eb' : '#94a3b8',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.15s ease'
              }}
            >
              {soundActive ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                color: '#64748b',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.15s ease'
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Toolbar: Filter Tabs & Mark All Read */}
        <div style={{
          padding: '10px 18px',
          borderBottom: '1px solid #f1f5f9',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: '#ffffff'
        }}>
          {/* Tabs */}
          <div style={{ display: 'flex', gap: '6px', background: '#f1f5f9', padding: '3px', borderRadius: '8px' }}>
            <button
              type="button"
              onClick={() => setFilter('all')}
              style={{
                border: 'none',
                background: filter === 'all' ? '#ffffff' : 'transparent',
                color: filter === 'all' ? '#0f172a' : '#64748b',
                fontWeight: filter === 'all' ? '700' : '500',
                fontSize: '12px',
                padding: '5px 12px',
                borderRadius: '6px',
                cursor: 'pointer',
                boxShadow: filter === 'all' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              style={{
                border: 'none',
                background: filter === 'unread' ? '#ffffff' : 'transparent',
                color: filter === 'unread' ? '#2563eb' : '#64748b',
                fontWeight: filter === 'unread' ? '700' : '500',
                fontSize: '12px',
                padding: '5px 12px',
                borderRadius: '6px',
                cursor: 'pointer',
                boxShadow: filter === 'unread' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {/* Mark All Read */}
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              style={{
                border: 'none',
                background: 'none',
                color: '#2563eb',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px 6px'
              }}
            >
              <CheckCheck size={14} />
              Mark all read
            </button>
          )}
        </div>

        {/* Notification Items List */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px'
        }}>
          {filteredNotifications.length === 0 ? (
            <div style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '60px 20px',
              textAlign: 'center'
            }}>
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                backgroundColor: '#f1f5f9',
                color: '#94a3b8',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px'
              }}>
                <Sparkles size={28} />
              </div>
              <h3 style={{ margin: '0 0 6px 0', fontSize: '15px', fontWeight: '700', color: '#1e293b' }}>
                {filter === 'unread' ? 'No unread notifications' : 'All caught up!'}
              </h3>
              <p style={{ margin: 0, fontSize: '13px', color: '#64748b', maxWidth: '240px' }}>
                When your admin updates your probation, approves leaves, or shares social posts, you will be notified instantly here.
              </p>
            </div>
          ) : (
            filteredNotifications.map((item) => {
              const meta = getNotificationMeta(item);
              const IconComponent = meta.icon;

              return (
                <div
                  key={item.id}
                  onClick={() => handleNotificationClick(item)}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '12px',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    backgroundColor: item.is_read ? '#ffffff' : '#f8fafc',
                    border: '1px solid',
                    borderColor: item.is_read ? '#e2e8f0' : '#bfdbfe',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    position: 'relative'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = '#f1f5f9';
                    e.currentTarget.style.borderColor = '#93c5fd';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = item.is_read ? '#ffffff' : '#f8fafc';
                    e.currentTarget.style.borderColor = item.is_read ? '#e2e8f0' : '#bfdbfe';
                  }}
                  title="Click to view and jump to section"
                >
                  {/* Category Icon */}
                  <div style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    backgroundColor: meta.bgColor,
                    color: meta.textColor,
                    border: `1px solid ${meta.borderColor}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <IconComponent size={18} strokeWidth={2.2} />
                  </div>

                  {/* Text Content */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '3px' }}>
                      <span style={{
                        fontSize: '10px',
                        fontWeight: '700',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        color: meta.textColor
                      }}>
                        {meta.tag}
                      </span>
                      <span style={{ fontSize: '11px', color: '#94a3b8', whiteSpace: 'nowrap' }}>
                        {formatTimeAgo(item.created_at)}
                      </span>
                    </div>

                    <div style={{
                      fontSize: '13px',
                      fontWeight: item.is_read ? '600' : '700',
                      color: '#0f172a',
                      marginBottom: '2px',
                      lineHeight: '1.3'
                    }}>
                      {item.title}
                    </div>

                    <div style={{
                      fontSize: '12px',
                      color: item.is_read ? '#64748b' : '#334155',
                      lineHeight: '1.35',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical'
                    }}>
                      {item.message}
                    </div>
                  </div>

                  {/* Unread indicator or chevron */}
                  <div style={{ display: 'flex', alignItems: 'center', alignSelf: 'center', flexShrink: 0, paddingLeft: '4px' }}>
                    {!item.is_read ? (
                      <span style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        backgroundColor: '#2563eb',
                        boxShadow: '0 0 0 3px rgba(37,99,235,0.2)'
                      }} />
                    ) : (
                      <ChevronRight size={16} color="#cbd5e1" />
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer info */}
        <div style={{
          padding: '12px 18px',
          borderTop: '1px solid #f1f5f9',
          backgroundColor: '#f8fafc',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '11px',
          color: '#64748b'
        }}>
          <span>Audio alerts: {soundActive ? 'Enabled 🔔' : 'Muted 🔕'}</span>
          <span style={{ fontWeight: '600', color: '#2563eb' }}>JMK Attendance HQ</span>
        </div>
      </div>
    </>
  );
}
