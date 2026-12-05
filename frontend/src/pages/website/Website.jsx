import React, { useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Building2, Home, QrCode, IndianRupee, Umbrella, CalendarClock, Smartphone, UserPlus,
  Target, Receipt, MessageSquare, Sparkles, Bot, ShieldCheck, Check, ArrowRight, Menu, X,
  Download, ChevronDown, MapPin, Bell, Zap, CheckCircle2, Send, ListChecks, Clock, Lock
} from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import BookDemoModal from '../../components/marketing/BookDemoModal';
import heroBg from '../../assets/squarespace_hero_bg.jpg';
import officeCheckin from '../../assets/indian_office_checkin.jpg';
import './Website.css';

/* ────────────────────────────────────────────────────────────────────────────
   Content (kept here so marketing copy can be edited without touching layout)
   ──────────────────────────────────────────────────────────────────────────── */

const HERO = {
  business: {
    eyebrow: 'HR, attendance & payroll for Indian businesses',
    title: 'Run your whole workforce from one calm place',
    sub: 'QR attendance, statutory payroll, leave and shifts in one platform, with Stella AI clearing the busywork every morning. From a single office to many branches.',
    primary: 'Book a demo',
    secondary: 'See how it works',
    proof: ['No biometric hardware', 'EPF · ESIC · PT · TDS built in', 'Android app + iPhone web app', 'Stella AI on every screen']
  },
  individual: {
    eyebrow: 'For households, freelancers & small teams',
    title: 'Manage the people who help you, minus the paperwork',
    sub: 'Track attendance, leave, advances and salary for your cook, driver, nanny or small team, right from your phone. Clear records, no arguments at month end.',
    primary: 'Start free',
    secondary: 'Book a walkthrough',
    proof: ['Free to start', 'Works on any smartphone', 'Salary slips in one tap', 'Mark attendance in one tap']
  }
};

const MODULES = [
  {
    icon: QrCode, title: 'QR & GPS attendance',
    desc: 'Print a QR standee for your entrance. Staff scan with their phone and the punch is verified against office location.',
    points: ['Geofenced to your office radius', 'Late marks & half-days computed automatically', 'Missed-punch corrections with approval']
  },
  {
    icon: IndianRupee, title: 'Payroll & compliance',
    desc: 'Monthly payroll linked to live attendance, so loss-of-pay never needs a spreadsheet again.',
    points: ['EPF, ESIC, Professional Tax and TDS', 'Batch PDF payslips for every employee', 'Adjustments, arrears and salary structures']
  },
  {
    icon: Umbrella, title: 'Leave & holiday calendar',
    desc: 'Leave policies, balances and approvals with a built-in Indian holiday calendar for every state.',
    points: ['Multi-level approval chains', 'Balance carry-forward rules', 'Team overlap warnings before approval']
  },
  {
    icon: CalendarClock, title: 'Shifts & rosters',
    desc: 'Day, evening and night shifts across branches, with attendance matched to the right shift every day.',
    points: ['Rotational rosters', 'Overtime & grace periods', 'Multi-branch locations']
  },
  {
    icon: Smartphone, title: 'Employee mobile app',
    desc: 'Everything an employee needs in their pocket, signed in once and kept signed in.',
    points: ['Punch in by QR scan', 'Apply leave, download payslips', 'Company calendar & announcements']
  },
  {
    icon: UserPlus, title: 'Hiring & onboarding',
    desc: 'From job post to day one: candidates, offers, documents, ID cards and onboarding checklists.',
    points: ['Recruitment pipeline', 'Account activation by email', 'Auto-generated employee ID cards']
  },
  {
    icon: Target, title: 'Performance & lifecycle',
    desc: 'Probation reviews, performance plans, employee actions, separation and full & final settlement.',
    points: ['Probation & PIP tracking', 'Disciplinary & relations records', 'Exit and F&F settlement']
  },
  {
    icon: Receipt, title: 'Expenses & assets',
    desc: 'Claims with receipts, approvals and reimbursement, plus a register of every laptop and phone issued.',
    points: ['Expense approvals', 'Asset assignment & return', 'Document vault per employee']
  },
  {
    icon: MessageSquare, title: 'Social feed & team chat',
    desc: 'A company feed for wins, birthdays and announcements, and a team chat that keeps work off personal WhatsApp.',
    points: ['Celebrations & milestones', 'Announcements with read status', 'Department chat rooms']
  }
];

const AUDIENCES = [
  {
    key: 'business',
    icon: Building2,
    tag: 'B2B · Businesses',
    title: 'For companies with 10 to 1,000+ employees',
    desc: 'HR teams, founders and finance heads who want attendance, leave and payroll to run themselves.',
    points: [
      'Seven role levels, from owner to employee',
      'Multi-branch attendance with geofencing',
      'Statutory Indian payroll and payslips',
      'Stella AI daily briefing for HR and managers',
      'Dedicated onboarding and data import'
    ],
    cta: 'Book a business demo'
  },
  {
    key: 'individual',
    icon: Home,
    tag: 'B2C · Individuals',
    title: 'For households, freelancers and micro-teams',
    desc: 'Anyone who pays a few people every month and wants clear attendance and salary records.',
    points: [
      'Home staff: cook, driver, nanny, housekeeping',
      'Attendance by QR on the helper’s phone',
      'Advances, deductions and monthly salary slips',
      'Leave and holiday tracking without a notebook',
      'Free to start, upgrade only when you grow'
    ],
    cta: 'Start free'
  }
];

const STELLA_DEMO = [
  {
    prompt: 'What should I do today?',
    reply: [
      'Good morning! 2 things need you first:',
      '🔴 4 leave requests: 3 are low risk and can be approved in one click.',
      '🔴 6 people have not punched in. Send everyone a reminder?',
      '🟢 2 birthdays this week. Post wishes on the feed.',
      'Doing these from your briefing saves about 25 minutes.'
    ]
  },
  {
    prompt: 'Approve low-risk leaves',
    reply: [
      'I found 3 low-risk requests: Anil (1 day), Fatima (2 days), Joseph (1 day).',
      'Each is 2 days or less, has balance, and no teammate is already off.',
      '✅ Approved all 3 and notified each employee.'
    ]
  },
  {
    prompt: 'Who has been absent 3 days in a row?',
    reply: [
      '2 employees have 3+ consecutive absences:',
      '• Ramesh K. (Warehouse) — 4 days',
      '• Divya S. (Sales) — 3 days',
      'Want me to notify their managers?'
    ]
  },
  {
    prompt: 'Onboard Rahul as Sales Executive',
    reply: [
      'Created Rahul’s profile, employee ID and login.',
      'Assigned Sales department, leave balances and the onboarding checklist.',
      '📧 Activation email sent with the app download link.'
    ]
  }
];

const STEPS = {
  business: [
    { title: 'Book a 20-minute demo', desc: 'We walk through your attendance, leave and payroll rules on a workspace set up for you.' },
    { title: 'Add your team', desc: 'Add employees in the portal, or ask Stella to onboard several at once by chat. Activation emails go out automatically.' },
    { title: 'Go live in days', desc: 'Print your QR standee, share the app link, and run your first payroll on real attendance.' }
  ],
  individual: [
    { title: 'Create your free account', desc: 'Sign up with your email. Your personal workspace is ready instantly.' },
    { title: 'Add the people you pay', desc: 'Add each helper with their salary and weekly off. They get a simple app login.' },
    { title: 'Relax at month end', desc: 'Attendance, leave and advances add up on their own. Share a salary slip in one tap.' }
  ]
};

const PLANS = {
  business: [
    {
      name: 'Starter', for: 'Single office, up to 50 employees', price: 'Custom quote', note: 'Per-employee pricing, shared on your demo call',
      features: ['QR & GPS attendance', 'Leave & holiday calendar', 'Employee mobile app', 'Payslips & payroll', 'Email support']
    },
    {
      name: 'Growth', for: '51 to 500 employees, multiple branches', price: 'Custom quote', note: 'Most teams start here', featured: true,
      features: ['Everything in Starter', 'Shifts, rosters & multi-branch', 'Statutory compliance reports', 'Stella AI briefing & automations', 'Priority onboarding']
    },
    {
      name: 'Enterprise', for: '500+ employees or custom needs', price: 'Custom quote', note: 'Volume pricing and SLAs',
      features: ['Everything in Growth', 'Custom roles & approval chains', 'Help moving your existing records', 'Dedicated success manager', 'Audit trails & security reviews']
    }
  ],
  individual: [
    {
      name: 'Personal', for: 'Households and solo professionals', price: 'Free to start', note: 'No card needed',
      features: ['Attendance by QR or one tap', 'Leave & weekly-off tracking', 'Monthly salary slips', 'Mobile app for each helper', 'Stella AI assistant']
    },
    {
      name: 'Personal Plus', for: 'Multiple homes, shops or small teams', price: 'Talk to us', note: 'For when you outgrow the basics', featured: true,
      features: ['Everything in Personal', 'Multiple locations', 'Advances & deductions ledger', 'Shift timings', 'Priority support']
    }
  ]
};

const FAQ = {
  business: [
    { q: 'Do we need biometric machines?', a: 'No. You print an office QR standee from the portal. Employees scan it with the JMK HRMS app, and the punch is checked against your office location before it is accepted. There is no hardware to buy or maintain.' },
    { q: 'How does payroll handle EPF, ESIC, PT and TDS?', a: 'Statutory deductions are pre-configured for India: EPF, ESIC, state Professional Tax slabs and TDS. Loss-of-pay is calculated from actual attendance, so nothing needs to be copied from a spreadsheet.' },
    { q: 'Can we manage multiple branches and shifts?', a: 'Yes. Add as many branch locations as you need, each with its own geofence, and assign employees to day, evening or night shifts. Punches are matched to the right shift to work out late marks, half days and overtime.' },
    { q: 'How long does it take to go live?', a: 'Most teams are live within a few days of their demo: add employees, print the QR standee, share the app link. We help you set up and run your first payroll.' },
    { q: 'Who can see what?', a: 'Access is role based, with seven levels from owner and HR admin to manager, payroll, finance and employee. Employees only ever see their own records, and every AI action is logged.' }
  ],
  individual: [
    { q: 'Is it really free to start?', a: 'Yes. Create a personal workspace with your email and add the people you pay. You only talk to us about Personal Plus if you need multiple locations or extra features.' },
    { q: 'My helper is not good with apps. Will this work?', a: 'Yes. Your helper only needs to open the app and scan the QR you stick by the door, or you can mark attendance for them yourself in one tap.' },
    { q: 'Can I track salary advances?', a: 'Yes. Record advances and deductions as they happen, and they are applied to the month-end salary slip automatically.' },
    { q: 'Is my data private?', a: 'Your workspace is yours alone. Each helper sees only their own attendance, leave and salary slips.' }
  ],
  shared: [
    { q: 'What is Stella AI?', a: 'Stella is the assistant built into JMK HRMS. Every morning it ranks what needs your attention and offers one-click actions, like approving low-risk leave or reminding people who have not punched in. You can also just type: "who is absent today?" or "apply leave next Friday".' },
    { q: 'Where do employees download the app?', a: 'Android users download the app directly from this site (Download app in the menu) or by scanning the QR code below. iPhone users add the web app to their home screen from Safari.' }
  ]
};

/* ──────────────────────────────────────────────────────────────────────────── */

export default function Website() {
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);

  const [audience, setAudience] = useState('business');
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [demoSegment, setDemoSegment] = useState('business');
  const [qrOpen, setQrOpen] = useState(false);
  const [stellaIdx, setStellaIdx] = useState(0);
  const [openFaq, setOpenFaq] = useState(0);
  const [teamSize, setTeamSize] = useState(120);

  const hero = HERO[audience];
  const apkUrl = typeof window !== 'undefined' ? `${window.location.origin}/jmk-hrms.apk` : '/jmk-hrms.apk';
  const faqs = useMemo(() => [...FAQ[audience], ...FAQ.shared], [audience]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => { setOpenFaq(0); }, [audience]);

  const scrollTo = (id) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openDemo = (segment = audience) => {
    setMenuOpen(false);
    setDemoSegment(segment);
    setDemoOpen(true);
  };

  const startFree = () => navigate('/signup?type=individual');

  const getDashboardPath = () => {
    if (!user) return '/login';
    const roles = Array.isArray(user.roles) ? user.roles : (user.role ? [user.role] : []);
    if (roles.includes('SUPER_ADMIN')) return '/platform/dashboard';
    const isOnlyEmployee = roles.includes('EMPLOYEE') &&
      !roles.some(r => ['ORG_ADMIN', 'HR_ADMIN', 'MANAGER', 'PAYROLL_MANAGER', 'FINANCE'].includes(r));
    return isOnlyEmployee ? '/app/employee/dashboard' : '/app/dashboard';
  };

  const heroPrimary = () => (audience === 'business' ? openDemo('business') : startFree());
  const heroSecondary = () => (audience === 'business' ? scrollTo('how') : openDemo('individual'));

  // ROI (business only): conservative, transparent assumptions shown next to the numbers
  const hoursSaved = Math.round(teamSize * 0.45);
  const annualSavings = teamSize * 320 * 12;

  return (
    <div className="jw-root">
      {/* ── Navigation ─────────────────────────────────────────────────── */}
      <header className={`jw-nav ${scrolled ? 'is-scrolled' : ''}`}>
        <div className="jw-container jw-nav-inner">
          <Link to="/" className="jw-brand" aria-label="JMK HRMS home">
            <span className="jw-brand-mark"><Building2 size={18} strokeWidth={2.4} /></span>
            <span>JMK HRMS</span>
          </Link>

          <nav className="jw-nav-links" aria-label="Main">
            <button type="button" onClick={() => scrollTo('product')}>Product</button>
            <button type="button" onClick={() => { setAudience('business'); scrollTo('solutions'); }}>For business</button>
            <button type="button" onClick={() => { setAudience('individual'); scrollTo('solutions'); }}>For individuals</button>
            <button type="button" onClick={() => scrollTo('stella')}>Stella AI</button>
            <button type="button" onClick={() => scrollTo('plans')}>Plans</button>
            <button type="button" onClick={() => scrollTo('faq')}>FAQ</button>
          </nav>

          <div className="jw-nav-actions">
            {user ? (
              <button type="button" className="jw-link-btn" onClick={() => navigate(getDashboardPath())}>Dashboard</button>
            ) : (
              <button type="button" className="jw-link-btn" onClick={() => navigate('/login')}>Sign in</button>
            )}
            <button type="button" className="jw-btn jw-btn-dark jw-btn-sm" onClick={() => openDemo()}>Book a demo</button>
            <button
              type="button"
              className="jw-menu-toggle"
              onClick={() => setMenuOpen(o => !o)}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="jw-mobile-menu">
            <button type="button" onClick={() => scrollTo('product')}>Product</button>
            <button type="button" onClick={() => { setAudience('business'); scrollTo('solutions'); }}>For business</button>
            <button type="button" onClick={() => { setAudience('individual'); scrollTo('solutions'); }}>For individuals</button>
            <button type="button" onClick={() => scrollTo('stella')}>Stella AI</button>
            <button type="button" onClick={() => scrollTo('plans')}>Plans</button>
            <button type="button" onClick={() => scrollTo('faq')}>FAQ</button>
            <a href="/jmk-hrms.apk" download>Download Android app</a>
            <div className="jw-mobile-menu-ctas">
              <button type="button" className="jw-btn jw-btn-outline" onClick={() => navigate(user ? getDashboardPath() : '/login')}>
                {user ? 'Dashboard' : 'Sign in'}
              </button>
              <button type="button" className="jw-btn jw-btn-dark" onClick={() => openDemo()}>Book a demo</button>
            </div>
          </div>
        )}
      </header>

      {/* ── Hero ───────────────────────────────────────────────────────── */}
      <section id="top" className="jw-hero" style={{ backgroundImage: `url(${heroBg})` }}>
        <div className="jw-hero-shade" />
        <div className="jw-container jw-hero-inner">
          <div className="jw-hero-copy">
            <div className="jw-audience-switch" role="tablist" aria-label="Choose who it is for">
              <button
                type="button" role="tab" aria-selected={audience === 'business'}
                className={audience === 'business' ? 'is-active' : ''}
                onClick={() => setAudience('business')}
              >
                <Building2 size={15} /> For businesses
              </button>
              <button
                type="button" role="tab" aria-selected={audience === 'individual'}
                className={audience === 'individual' ? 'is-active' : ''}
                onClick={() => setAudience('individual')}
              >
                <Home size={15} /> For individuals & homes
              </button>
            </div>

            <p className="jw-eyebrow jw-eyebrow-light">{hero.eyebrow}</p>
            <h1 className="jw-hero-title" key={hero.title}>{hero.title}</h1>
            <p className="jw-hero-sub">{hero.sub}</p>

            <div className="jw-hero-ctas">
              <button type="button" className="jw-btn jw-btn-light jw-btn-lg" onClick={heroPrimary}>
                {hero.primary} <ArrowRight size={17} />
              </button>
              <button type="button" className="jw-btn jw-btn-ghost jw-btn-lg" onClick={heroSecondary}>
                {hero.secondary}
              </button>
            </div>

            <ul className="jw-proof">
              {hero.proof.map(p => (
                <li key={p}><CheckCircle2 size={15} /> {p}</li>
              ))}
            </ul>
          </div>

          {/* Product preview: Stella briefing */}
          <div className="jw-hero-preview" aria-hidden="true">
            <div className="jw-preview-card">
              <div className="jw-preview-head">
                <span className="jw-preview-avatar"><Sparkles size={15} /></span>
                <div>
                  <strong>Good morning, Priya</strong>
                  <span>Stella ranked your day · 3 items</span>
                </div>
                <span className="jw-preview-saved">~25 min saved</span>
              </div>
              <ul className="jw-preview-list">
                <li>
                  <span className="jw-dot jw-dot-red" />
                  <div>
                    <strong>4 leave requests waiting</strong>
                    <span>3 are low risk</span>
                  </div>
                  <span className="jw-preview-action">Approve 3</span>
                </li>
                <li>
                  <span className="jw-dot jw-dot-red" />
                  <div>
                    <strong>6 not punched in yet</strong>
                    <span>None on approved leave</span>
                  </div>
                  <span className="jw-preview-action">Remind</span>
                </li>
                <li>
                  <span className="jw-dot jw-dot-green" />
                  <div>
                    <strong>2 birthdays this week</strong>
                    <span>Meera, Arjun</span>
                  </div>
                  <span className="jw-preview-action jw-preview-action-soft">Post wishes</span>
                </li>
              </ul>
            </div>
            <div className="jw-preview-float">
              <span className="jw-preview-float-icon"><Check size={14} /></span>
              <div>
                <strong>Attendance verified</strong>
                <span><MapPin size={11} /> Office HQ · 09:02 AM</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── B2B + B2C ──────────────────────────────────────────────────── */}
      <section id="solutions" className="jw-section jw-section-cream">
        <div className="jw-container">
          <div className="jw-section-head">
            <p className="jw-eyebrow">One platform, two ways to use it</p>
            <h2 className="jw-h2">Built for the business you run, and the home you run</h2>
          </div>

          <div className="jw-audience-grid">
            {AUDIENCES.map(a => {
              const Icon = a.icon;
              const active = audience === a.key;
              return (
                <article
                  key={a.key}
                  className={`jw-audience-card jw-audience-${a.key} ${active ? 'is-active' : ''}`}
                >
                  {a.key === 'business' ? (
                    <div className="jw-audience-photo" style={{ backgroundImage: `url(${officeCheckin})` }} />
                  ) : (
                    <div className="jw-audience-photo jw-audience-illustration">
                      <div className="jw-mini-roster">
                        {[
                          { n: 'Sunita', r: 'Housekeeping', s: 'Present · 8:05 AM', ok: true },
                          { n: 'Ravi', r: 'Driver', s: 'Present · 9:10 AM', ok: true },
                          { n: 'Lakshmi', r: 'Cook', s: 'Weekly off', ok: false }
                        ].map(p => (
                          <div key={p.n} className="jw-mini-row">
                            <span className="jw-mini-avatar">{p.n[0]}</span>
                            <div><strong>{p.n}</strong><span>{p.r}</span></div>
                            <em className={p.ok ? 'is-ok' : ''}>{p.s}</em>
                          </div>
                        ))}
                        <div className="jw-mini-total">
                          <span>December salary due</span>
                          <strong>₹42,500</strong>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="jw-audience-body">
                    <span className="jw-tag"><Icon size={14} /> {a.tag}</span>
                    <h3>{a.title}</h3>
                    <p>{a.desc}</p>
                    <ul className="jw-checklist">
                      {a.points.map(p => <li key={p}><Check size={15} /> {p}</li>)}
                    </ul>
                    <button
                      type="button"
                      className="jw-btn jw-btn-dark"
                      onClick={() => (a.key === 'business' ? openDemo('business') : startFree())}
                    >
                      {a.cta} <ArrowRight size={16} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Modules ───────────────────────────────────────────────────── */}
      <section id="product" className="jw-section">
        <div className="jw-container">
          <div className="jw-section-head jw-section-head-split">
            <div>
              <p className="jw-eyebrow">Everything in one place</p>
              <h2 className="jw-h2">Nine modules. One login. Zero spreadsheets.</h2>
            </div>
            <p className="jw-lead">
              Each module talks to the others: attendance feeds payroll, leave feeds attendance, and Stella watches all of it for you.
            </p>
          </div>

          <div className="jw-module-grid">
            {MODULES.map(m => {
              const Icon = m.icon;
              return (
                <article key={m.title} className="jw-module-card">
                  <span className="jw-module-icon"><Icon size={20} /></span>
                  <h3>{m.title}</h3>
                  <p>{m.desc}</p>
                  <ul>
                    {m.points.map(p => <li key={p}><Check size={13} /> {p}</li>)}
                  </ul>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Stella AI ─────────────────────────────────────────────────── */}
      <section id="stella" className="jw-section jw-section-dark">
        <div className="jw-container jw-stella">
          <div className="jw-stella-copy">
            <p className="jw-eyebrow jw-eyebrow-copper"><Sparkles size={14} /> Stella AI</p>
            <h2 className="jw-h2 jw-h2-light">An assistant that does the work, not just answers questions</h2>
            <p className="jw-lead jw-lead-light">
              Stella reads your attendance, leave, payroll and people data every morning, ranks what needs you, and gives you one-click actions. Less clicking around, more time for your people.
            </p>
            <div className="jw-stella-features">
              {[
                { icon: ListChecks, t: 'Daily briefing', d: 'One ranked list of everything waiting on you.' },
                { icon: Zap, t: 'One-click actions', d: 'Approve low-risk leave and send reminders in bulk.' },
                { icon: Bell, t: 'Early warnings', d: 'Absence streaks, burnout risk and missing documents.' },
                { icon: Lock, t: 'Safe by design', d: 'Role-checked, confirmed before big changes, fully logged.' }
              ].map(f => {
                const Icon = f.icon;
                return (
                  <div key={f.t} className="jw-stella-feature">
                    <span><Icon size={17} /></span>
                    <div><strong>{f.t}</strong><p>{f.d}</p></div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="jw-chat">
            <div className="jw-chat-head">
              <span className="jw-chat-avatar"><Bot size={17} /></span>
              <div>
                <strong>Stella</strong>
                <span>Sample conversation · tap a question</span>
              </div>
            </div>
            <div className="jw-chat-body" key={stellaIdx}>
              <div className="jw-bubble jw-bubble-user">{STELLA_DEMO[stellaIdx].prompt}</div>
              <div className="jw-bubble jw-bubble-ai">
                {STELLA_DEMO[stellaIdx].reply.map((line, i) => <p key={i}>{line}</p>)}
              </div>
            </div>
            <div className="jw-chat-prompts">
              {STELLA_DEMO.map((d, i) => (
                <button
                  key={d.prompt}
                  type="button"
                  className={i === stellaIdx ? 'is-active' : ''}
                  onClick={() => setStellaIdx(i)}
                >
                  {d.prompt}
                </button>
              ))}
            </div>
            <div className="jw-chat-input" aria-hidden="true">
              <span>Ask Stella anything…</span>
              <Send size={15} />
            </div>
          </div>
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────────────── */}
      <section id="how" className="jw-section">
        <div className="jw-container">
          <div className="jw-section-head">
            <p className="jw-eyebrow">{audience === 'business' ? 'For businesses' : 'For individuals & homes'}</p>
            <h2 className="jw-h2">Up and running in three steps</h2>
          </div>
          <ol className="jw-steps">
            {STEPS[audience].map((s, i) => (
              <li key={s.title} className="jw-step">
                <span className="jw-step-num">{String(i + 1).padStart(2, '0')}</span>
                <h3>{s.title}</h3>
                <p>{s.desc}</p>
              </li>
            ))}
          </ol>
          <div className="jw-center">
            <button type="button" className="jw-btn jw-btn-dark jw-btn-lg" onClick={heroPrimary}>
              {hero.primary} <ArrowRight size={17} />
            </button>
          </div>
        </div>
      </section>

      {/* ── Savings (business) ───────────────────────────────────────── */}
      {audience === 'business' && (
        <section id="savings" className="jw-section jw-section-cream">
          <div className="jw-container jw-roi">
            <div className="jw-roi-copy">
              <p className="jw-eyebrow">Savings estimate</p>
              <h2 className="jw-h2">What would your team get back?</h2>
              <p className="jw-lead">
                Move the slider to your headcount. Estimates assume about 27 minutes of manual attendance, leave and payroll admin per employee per month, and no biometric hardware or maintenance.
              </p>
            </div>
            <div className="jw-roi-box">
              <label className="jw-roi-label" htmlFor="jw-team-size">
                <span>Employees</span>
                <strong>{teamSize.toLocaleString('en-IN')}</strong>
              </label>
              <input
                id="jw-team-size"
                type="range" min="10" max="1000" step="10"
                value={teamSize}
                onChange={e => setTeamSize(Number(e.target.value))}
                className="jw-range"
                style={{ '--fill': `${((teamSize - 10) / 990) * 100}%` }}
              />
              <div className="jw-roi-results">
                <div><strong>{hoursSaved} hrs</strong><span>HR admin saved each month</span></div>
                <div><strong>Minutes</strong><span>to run payroll, not days</span></div>
                <div className="is-highlight"><strong>₹{annualSavings.toLocaleString('en-IN')}</strong><span>estimated yearly savings</span></div>
              </div>
              <button type="button" className="jw-btn jw-btn-dark" onClick={() => openDemo('business')}>
                Get a precise estimate on a demo <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ── Mobile app ───────────────────────────────────────────────── */}
      <section id="app" className="jw-section jw-section-dark jw-app">
        <div className="jw-container jw-app-inner">
          <div>
            <p className="jw-eyebrow jw-eyebrow-copper"><Smartphone size={14} /> Mobile app</p>
            <h2 className="jw-h2 jw-h2-light">Your whole team, in their pocket</h2>
            <p className="jw-lead jw-lead-light">
              Punch in by scanning the office QR, apply for leave, see the holiday calendar and download payslips. People sign in once and stay signed in.
            </p>
            <div className="jw-app-ctas">
              <a href="/jmk-hrms.apk" download="jmk-hrms.apk" className="jw-btn jw-btn-light">
                <Download size={17} /> Download for Android
              </a>
              <Link to="/download" className="jw-btn jw-btn-ghost">iPhone web app</Link>
            </div>
          </div>
          <button type="button" className="jw-app-qr" onClick={() => setQrOpen(true)} aria-label="Show download QR code larger">
            <QRCodeSVG value={apkUrl} size={148} bgColor="#ffffff" fgColor="#0c0a09" level="M" />
            <span><QrCode size={14} /> Scan to download</span>
          </button>
        </div>
      </section>

      {/* ── Plans ────────────────────────────────────────────────────── */}
      <section id="plans" className="jw-section">
        <div className="jw-container">
          <div className="jw-section-head">
            <p className="jw-eyebrow">Plans</p>
            <h2 className="jw-h2">{audience === 'business' ? 'Pricing that grows with your headcount' : 'Simple for homes, free to start'}</h2>
            <div className="jw-plan-switch" role="tablist" aria-label="Plan type">
              <button type="button" role="tab" aria-selected={audience === 'business'} className={audience === 'business' ? 'is-active' : ''} onClick={() => setAudience('business')}>Business</button>
              <button type="button" role="tab" aria-selected={audience === 'individual'} className={audience === 'individual' ? 'is-active' : ''} onClick={() => setAudience('individual')}>Individual</button>
            </div>
          </div>

          <div className={`jw-plan-grid jw-plan-grid-${PLANS[audience].length}`}>
            {PLANS[audience].map(plan => (
              <article key={plan.name} className={`jw-plan ${plan.featured ? 'is-featured' : ''}`}>
                {plan.featured && <span className="jw-plan-badge">{plan.note}</span>}
                <h3>{plan.name}</h3>
                <p className="jw-plan-for">{plan.for}</p>
                <div className="jw-plan-price">{plan.price}</div>
                {!plan.featured && <p className="jw-plan-note">{plan.note}</p>}
                <ul className="jw-checklist">
                  {plan.features.map(f => <li key={f}><Check size={15} /> {f}</li>)}
                </ul>
                <button
                  type="button"
                  className={`jw-btn ${plan.featured ? 'jw-btn-dark' : 'jw-btn-outline'}`}
                  onClick={() => (plan.price === 'Free to start' ? startFree() : openDemo(audience))}
                >
                  {plan.price === 'Free to start' ? 'Start free' : 'Book a demo'} <ArrowRight size={16} />
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────── */}
      <section id="faq" className="jw-section jw-section-cream">
        <div className="jw-container jw-faq">
          <div className="jw-faq-head">
            <p className="jw-eyebrow">Questions</p>
            <h2 className="jw-h2">Frequently asked</h2>
            <p className="jw-lead">
              Still unsure? <a href="mailto:hr.jattamkommerce@gmail.com">Email us</a> or book a demo and ask us live.
            </p>
          </div>
          <div className="jw-accordion">
            {faqs.map((item, i) => {
              const open = openFaq === i;
              return (
                <div key={item.q} className={`jw-acc-item ${open ? 'is-open' : ''}`}>
                  <button type="button" onClick={() => setOpenFaq(open ? -1 : i)} aria-expanded={open}>
                    <span>{item.q}</span>
                    <ChevronDown size={18} />
                  </button>
                  {open && <p>{item.a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Final CTA ────────────────────────────────────────────────── */}
      <section className="jw-final-cta">
        <div className="jw-container jw-final-inner">
          <h2>See it working on your own team</h2>
          <p>A 20-minute demo, set up around how you already work. Or start free and explore on your own.</p>
          <div className="jw-hero-ctas jw-center-row">
            <button type="button" className="jw-btn jw-btn-light jw-btn-lg" onClick={() => openDemo()}>
              Book a demo <ArrowRight size={17} />
            </button>
            <button type="button" className="jw-btn jw-btn-ghost jw-btn-lg" onClick={startFree}>
              Start free
            </button>
          </div>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────────────── */}
      <footer className="jw-footer">
        <div className="jw-container">
          <div className="jw-footer-grid">
            <div className="jw-footer-brand">
              <Link to="/" className="jw-brand jw-brand-light">
                <span className="jw-brand-mark"><Building2 size={18} strokeWidth={2.4} /></span>
                <span>JMK HRMS</span>
              </Link>
              <p>Attendance, leave, payroll and people operations for Indian businesses and households, with Stella AI built in.</p>
              <span className="jw-status"><span className="jw-status-dot" /> All systems operational</span>
            </div>
            <div>
              <h4>Product</h4>
              <ul>
                <li><button type="button" onClick={() => scrollTo('product')}>Modules</button></li>
                <li><button type="button" onClick={() => scrollTo('stella')}>Stella AI</button></li>
                <li><button type="button" onClick={() => scrollTo('plans')}>Plans</button></li>
                <li><button type="button" onClick={() => scrollTo('faq')}>FAQ</button></li>
              </ul>
            </div>
            <div>
              <h4>Get started</h4>
              <ul>
                <li><button type="button" onClick={() => openDemo('business')}>Book a business demo</button></li>
                <li><button type="button" onClick={startFree}>Start free (individuals)</button></li>
                <li><Link to="/login">Sign in</Link></li>
                <li><Link to="/activate">Activate your account</Link></li>
              </ul>
            </div>
            <div>
              <h4>App & support</h4>
              <ul>
                <li><a href="/jmk-hrms.apk" download>Android app</a></li>
                <li><Link to="/download">iPhone web app</Link></li>
                <li><a href="mailto:hr.jattamkommerce@gmail.com">hr.jattamkommerce@gmail.com</a></li>
              </ul>
            </div>
          </div>
          <div className="jw-footer-bottom">
            <span>© {new Date().getFullYear()} JMK HRMS · Jatta M Kommerce</span>
            <span className="jw-footer-secure"><ShieldCheck size={14} /> Role-based access · Encrypted in transit · Audit logged</span>
          </div>
        </div>
      </footer>

      {/* ── Modals ───────────────────────────────────────────────────── */}
      <BookDemoModal open={demoOpen} onClose={() => setDemoOpen(false)} defaultSegment={demoSegment} source="website" />

      {qrOpen && (
        <div className="jw-qr-overlay" onClick={() => setQrOpen(false)} role="presentation">
          <div className="jw-qr-card" role="dialog" aria-modal="true" aria-label="Download the app" onClick={e => e.stopPropagation()}>
            <button type="button" className="jw-qr-close" onClick={() => setQrOpen(false)} aria-label="Close"><X size={18} /></button>
            <h3>Scan with your phone camera</h3>
            <p>Opens the JMK HRMS Android app download.</p>
            <div className="jw-qr-frame">
              <QRCodeSVG value={apkUrl} size={220} level="M" />
            </div>
            <a href="/jmk-hrms.apk" download="jmk-hrms.apk" className="jw-btn jw-btn-dark">
              <Download size={16} /> Download directly
            </a>
            <p className="jw-qr-hint"><Clock size={12} /> iPhone? Open this site in Safari and choose “Add to Home Screen”.</p>
          </div>
        </div>
      )}
    </div>
  );
}
