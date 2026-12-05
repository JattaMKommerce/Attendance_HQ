import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, Building2, Home, CheckCircle2, ArrowRight, CalendarDays, Loader2 } from 'lucide-react';
import leadApi from '../../services/leadApi';
import './BookDemoModal.css';

const INTERESTS = {
  business: [
    { id: 'attendance', label: 'QR & GPS attendance' },
    { id: 'payroll', label: 'Payroll & compliance' },
    { id: 'leave', label: 'Leave & holidays' },
    { id: 'roster', label: 'Shifts & rosters' },
    { id: 'ai', label: 'Stella AI' },
    { id: 'recruitment', label: 'Hiring & onboarding' }
  ],
  individual: [
    { id: 'household', label: 'Home staff attendance' },
    { id: 'payroll', label: 'Salary & advances' },
    { id: 'leave', label: 'Leave & holidays' },
    { id: 'mobile', label: 'Mobile app' },
    { id: 'ai', label: 'Stella AI' }
  ]
};

const TEAM_SIZES = ['1-10', '11-50', '51-200', '201-500', '500+'];
const INDUSTRIES = ['Retail', 'Manufacturing', 'IT & Services', 'Healthcare', 'Education', 'Hospitality', 'Logistics', 'Finance', 'Real Estate', 'Other'];
const SLOTS = ['Morning (10am–12pm)', 'Afternoon (12–3pm)', 'Evening (3–6pm)'];

const todayISO = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};

export default function BookDemoModal({ open, onClose, defaultSegment = 'business', source = 'website' }) {
  const [segment, setSegment] = useState(defaultSegment);
  const [form, setForm] = useState({
    fullName: '', email: '', phone: '', companyName: '', teamSize: '', industry: '',
    preferredDate: '', preferredSlot: SLOTS[0], message: '', website: ''
  });
  const [interests, setInterests] = useState([]);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | sending | done | error
  const [serverMessage, setServerMessage] = useState('');
  const firstFieldRef = useRef(null);

  useEffect(() => {
    if (open) {
      setSegment(defaultSegment);
      setStatus('idle');
      setErrors({});
      setServerMessage('');
      setTimeout(() => firstFieldRef.current?.focus(), 60);
    }
  }, [open, defaultSegment]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  useEffect(() => { setInterests([]); }, [segment]);

  const interestOptions = useMemo(() => INTERESTS[segment], [segment]);

  if (!open) return null;

  const set = (key) => (e) => {
    setForm(f => ({ ...f, [key]: e.target.value }));
    if (errors[key]) setErrors(err => ({ ...err, [key]: undefined }));
  };

  const toggleInterest = (id) => {
    setInterests(list => list.includes(id) ? list.filter(i => i !== id) : [...list, id]);
  };

  const validate = () => {
    const next = {};
    if (form.fullName.trim().length < 2) next.fullName = 'Please enter your name';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) next.email = 'Please enter a valid email';
    if (form.phone && form.phone.replace(/\D/g, '').length < 10) next.phone = 'Please enter a 10-digit number';
    if (segment === 'business' && !form.companyName.trim()) next.companyName = 'Please enter your company name';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setStatus('sending');
    try {
      const res = await leadApi.submitDemoRequest({
        ...form,
        segment,
        teamSize: segment === 'business' ? form.teamSize : '1-10',
        interests,
        source
      });
      setServerMessage(res?.message || 'Thanks! We will be in touch shortly.');
      setStatus('done');
    } catch (err) {
      const data = err?.response?.data;
      if (data?.errors) setErrors(data.errors);
      setServerMessage(data?.message || 'We could not send your request. Please try again or email hr.jattamkommerce@gmail.com.');
      setStatus('error');
    }
  };

  return (
    <div className="bdm-overlay" onMouseDown={onClose} role="presentation">
      <div
        className="bdm-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bdm-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button type="button" className="bdm-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>

        {status === 'done' ? (
          <div className="bdm-success">
            <div className="bdm-success-icon"><CheckCircle2 size={34} /></div>
            <h3>Request received</h3>
            <p>{serverMessage}</p>
            <div className="bdm-success-actions">
              {segment === 'individual' ? (
                <Link to="/signup?type=individual" className="bdm-btn-primary" onClick={onClose}>
                  Start free now <ArrowRight size={16} />
                </Link>
              ) : (
                <button type="button" className="bdm-btn-primary" onClick={onClose}>
                  Back to the site
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="bdm-head">
              <span className="bdm-eyebrow"><CalendarDays size={14} /> 20-minute live demo</span>
              <h3 id="bdm-title">Book a demo</h3>
              <p>See JMK HRMS set up the way you work. No commitment, no card.</p>
            </div>

            <div className="bdm-segment" role="tablist" aria-label="I am booking for">
              <button
                type="button"
                role="tab"
                aria-selected={segment === 'business'}
                className={segment === 'business' ? 'is-active' : ''}
                onClick={() => setSegment('business')}
              >
                <Building2 size={16} /> My business
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={segment === 'individual'}
                className={segment === 'individual' ? 'is-active' : ''}
                onClick={() => setSegment('individual')}
              >
                <Home size={16} /> Me / my household
              </button>
            </div>

            <form className="bdm-form" onSubmit={handleSubmit} noValidate>
              {/* Honeypot (hidden from people) */}
              <input type="text" name="website" value={form.website} onChange={set('website')} className="bdm-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" />

              <div className="bdm-grid">
                <label className={`bdm-field ${errors.fullName ? 'has-error' : ''}`}>
                  <span>Full name *</span>
                  <input ref={firstFieldRef} value={form.fullName} onChange={set('fullName')} placeholder="Priya Sharma" autoComplete="name" />
                  {errors.fullName && <em>{errors.fullName}</em>}
                </label>
                <label className={`bdm-field ${errors.email ? 'has-error' : ''}`}>
                  <span>{segment === 'business' ? 'Work email *' : 'Email *'}</span>
                  <input type="email" value={form.email} onChange={set('email')} placeholder={segment === 'business' ? 'priya@company.com' : 'priya@gmail.com'} autoComplete="email" />
                  {errors.email && <em>{errors.email}</em>}
                </label>
                <label className={`bdm-field ${errors.phone ? 'has-error' : ''}`}>
                  <span>Phone (WhatsApp)</span>
                  <input type="tel" value={form.phone} onChange={set('phone')} placeholder="+91 98765 43210" autoComplete="tel" />
                  {errors.phone && <em>{errors.phone}</em>}
                </label>

                {segment === 'business' ? (
                  <label className={`bdm-field ${errors.companyName ? 'has-error' : ''}`}>
                    <span>Company *</span>
                    <input value={form.companyName} onChange={set('companyName')} placeholder="Acme Retail Pvt Ltd" autoComplete="organization" />
                    {errors.companyName && <em>{errors.companyName}</em>}
                  </label>
                ) : (
                  <label className="bdm-field">
                    <span>City</span>
                    <input value={form.companyName} onChange={set('companyName')} placeholder="Bengaluru" autoComplete="address-level2" />
                  </label>
                )}

                {segment === 'business' && (
                  <>
                    <label className="bdm-field">
                      <span>Team size</span>
                      <select value={form.teamSize} onChange={set('teamSize')}>
                        <option value="">Select</option>
                        {TEAM_SIZES.map(s => <option key={s} value={s}>{s} employees</option>)}
                      </select>
                    </label>
                    <label className="bdm-field">
                      <span>Industry</span>
                      <select value={form.industry} onChange={set('industry')}>
                        <option value="">Select</option>
                        {INDUSTRIES.map(i => <option key={i} value={i}>{i}</option>)}
                      </select>
                    </label>
                  </>
                )}

                <label className="bdm-field">
                  <span>Preferred date</span>
                  <input type="date" min={todayISO()} value={form.preferredDate} onChange={set('preferredDate')} />
                </label>
                <label className="bdm-field">
                  <span>Preferred time</span>
                  <select value={form.preferredSlot} onChange={set('preferredSlot')}>
                    {SLOTS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              </div>

              <fieldset className="bdm-interests">
                <legend>What should we show you?</legend>
                <div className="bdm-chips">
                  {interestOptions.map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`bdm-chip ${interests.includes(opt.id) ? 'is-on' : ''}`}
                      aria-pressed={interests.includes(opt.id)}
                      onClick={() => toggleInterest(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <label className="bdm-field bdm-field-full">
                <span>Anything we should know?</span>
                <textarea
                  rows={3}
                  value={form.message}
                  onChange={set('message')}
                  placeholder={segment === 'business'
                    ? 'e.g. 3 branches, moving off biometric machines, need payroll by next month'
                    : 'e.g. I have a cook, a driver and a nanny and want to track attendance and salary'}
                />
              </label>

              {status === 'error' && <div className="bdm-alert">{serverMessage}</div>}

              <button type="submit" className="bdm-btn-primary bdm-submit" disabled={status === 'sending'}>
                {status === 'sending'
                  ? <><Loader2 size={16} className="bdm-spin" /> Sending…</>
                  : <>Request my demo <ArrowRight size={16} /></>}
              </button>
              <p className="bdm-fineprint">We reply within one business day. Your details are used only to arrange the demo.</p>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
