import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Calendar, Download, TrendingUp, TrendingDown, 
  Target, ClipboardList, Clock, AlertTriangle, 
  Star, Award, BarChart2, Plus, RefreshCw,
  X, CheckCircle, User, ArrowLeft
} from 'lucide-react';
import { performanceApi } from '../../../services/performanceApi';
import { getEmployees } from '../../../services/employeeApi';
import './Performance.css';

function Toast({ msg, type = 'success', onClose }) {
  useEffect(() => { const t = setTimeout(onClose, 3000); return () => clearTimeout(t); }, [onClose]);
  const bg = type === 'success' ? '#dcfce7' : '#fee2e2';
  const color = type === 'success' ? '#059669' : '#ef4444';
  return (
    <div style={{ position:'fixed', top:'20px', right:'24px', zIndex:9999, padding:'12px 20px',
      borderRadius:'8px', fontSize:'14px', fontWeight:500, backgroundColor:bg, color,
      border:`1px solid ${type === 'success' ? '#6ee7b7' : '#fca5a5'}`, boxShadow:'0 4px 12px rgba(0,0,0,0.1)',
      display:'flex', alignItems:'center', gap:'8px' }}>
      <CheckCircle size={16} /> {msg}
    </div>
  );
}

function CreateCycleModal({ onSave, onClose }) {
  const [form, setForm] = useState({ name: '', cycle_type: 'Annual', start_date: '', end_date: '', description: '' });
  const s = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const is = { width:'100%', boxSizing:'border-box', padding:'9px 12px', border:'1px solid #d1d5db', borderRadius:'6px', fontSize:'13px', outline:'none' };
  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.4)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:'16px' }} onClick={onClose}>
      <div style={{ background:'#fff', borderRadius:'12px', width:'100%', maxWidth:'480px', boxShadow:'0 20px 60px rgba(0,0,0,0.2)' }} onClick={e => e.stopPropagation()}>
        <div style={{ padding:'20px 24px', borderBottom:'1px solid #e5e7eb', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <h3 style={{ margin:0 }}>Create Review Cycle</h3>
          <button onClick={onClose} style={{ background:'none', border:'none', cursor:'pointer' }}><X size={20} /></button>
        </div>
        <div style={{ padding:'24px', display:'grid', gap:'14px' }}>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Cycle Name *</label>
            <input style={is} placeholder="e.g. Q3 2026 Performance Review" value={form.name} onChange={e => s('name', e.target.value)} /></div>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Type</label>
            <select style={is} value={form.cycle_type} onChange={e => s('cycle_type', e.target.value)}>
              {['Annual','Semi-Annual','Quarterly','Monthly','Probation'].map(t => <option key={t}>{t}</option>)}</select></div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'14px' }}>
            <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Start Date *</label>
              <input type="date" style={is} value={form.start_date} onChange={e => s('start_date', e.target.value)} /></div>
            <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>End Date *</label>
              <input type="date" style={is} value={form.end_date} onChange={e => s('end_date', e.target.value)} /></div>
          </div>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Description</label>
            <textarea style={{ ...is, resize:'vertical' }} rows={2} value={form.description} onChange={e => s('description', e.target.value)} /></div>
        </div>
        <div style={{ padding:'16px 24px', borderTop:'1px solid #e5e7eb', display:'flex', justifyContent:'flex-end', gap:'12px' }}>
          <button onClick={onClose} style={{ padding:'10px 20px', border:'1px solid #d1d5db', borderRadius:'8px', background:'#fff', cursor:'pointer' }}>Cancel</button>
          <button onClick={() => { if (!form.name || !form.start_date || !form.end_date) { alert('Name and dates required'); return; } onSave(form); }}
            style={{ padding:'10px 20px', border:'none', borderRadius:'8px', background:'#2563eb', color:'#fff', cursor:'pointer', fontWeight:600 }}>Create Cycle</button>
        </div>
      </div>
    </div>
  );
}

function CreateGoalModal({ employees, cycles, onSave, onClose }) {
  const [form, setForm] = useState({ user_id: '', cycle_id: '', title: '', description: '', target_value: '', unit: '', due_date: '', weight: 1 });
  const s = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const is = { width:'100%', boxSizing:'border-box', padding:'9px 12px', border:'1px solid #d1d5db', borderRadius:'6px', fontSize:'13px', outline:'none' };
  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.4)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:'16px' }} onClick={onClose}>
      <div style={{ background:'#fff', borderRadius:'12px', width:'100%', maxWidth:'480px', maxHeight:'90vh', overflowY:'auto', boxShadow:'0 20px 60px rgba(0,0,0,0.2)' }} onClick={e => e.stopPropagation()}>
        <div style={{ padding:'20px 24px', borderBottom:'1px solid #e5e7eb', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <h3 style={{ margin:0 }}>Set Goal</h3>
          <button onClick={onClose} style={{ background:'none', border:'none', cursor:'pointer' }}><X size={20} /></button>
        </div>
        <div style={{ padding:'24px', display:'grid', gap:'14px' }}>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Employee *</label>
            <select style={is} value={form.user_id} onChange={e => s('user_id', e.target.value)}>
              <option value="">Select employee…</option>
              {employees.map(e => <option key={e.id} value={e.id}>{e.first_name} {e.last_name}</option>)}</select></div>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Review Cycle</label>
            <select style={is} value={form.cycle_id} onChange={e => s('cycle_id', e.target.value)}>
              <option value="">— No cycle —</option>
              {cycles.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Goal Title *</label>
            <input style={is} placeholder="e.g. Increase sales by 20%" value={form.title} onChange={e => s('title', e.target.value)} /></div>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Description</label>
            <textarea style={{ ...is, resize:'vertical' }} rows={2} value={form.description} onChange={e => s('description', e.target.value)} /></div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:'14px' }}>
            <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Target Value</label>
              <input type="number" style={is} value={form.target_value} onChange={e => s('target_value', e.target.value)} /></div>
            <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Unit</label>
              <input style={is} placeholder="%, ₹, items…" value={form.unit} onChange={e => s('unit', e.target.value)} /></div>
            <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Weight</label>
              <input type="number" style={is} min={1} max={10} value={form.weight} onChange={e => s('weight', e.target.value)} /></div>
          </div>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Due Date</label>
            <input type="date" style={is} value={form.due_date} onChange={e => s('due_date', e.target.value)} /></div>
        </div>
        <div style={{ padding:'16px 24px', borderTop:'1px solid #e5e7eb', display:'flex', justifyContent:'flex-end', gap:'12px' }}>
          <button onClick={onClose} style={{ padding:'10px 20px', border:'1px solid #d1d5db', borderRadius:'8px', background:'#fff', cursor:'pointer' }}>Cancel</button>
          <button onClick={() => { if (!form.user_id || !form.title) { alert('Employee and goal title required'); return; } onSave(form); }}
            style={{ padding:'10px 20px', border:'none', borderRadius:'8px', background:'#2563eb', color:'#fff', cursor:'pointer', fontWeight:600 }}>Set Goal</button>
        </div>
      </div>
    </div>
  );
}

const Performance = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [cycles, setCycles] = useState([]);
  const [goals, setGoals] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const [toast, setToast] = useState(null);
  const [showCreateCycle, setShowCreateCycle] = useState(false);
  const [showCreateGoal, setShowCreateGoal] = useState(false);

  const showToast = (msg, type = 'success') => setToast({ msg, type });

  const fetchData = useCallback(async () => {
    try {
      const [statsRes, cyclesRes, goalsRes, reviewsRes, empRes] = await Promise.all([
        performanceApi.getStats(),
        performanceApi.getCycles(),
        performanceApi.getGoals(),
        performanceApi.getReviews(),
        getEmployees(),
      ]);
      if (statsRes.data.success) setStats(statsRes.data.data);
      if (cyclesRes.data.success) setCycles(cyclesRes.data.data || []);
      if (goalsRes.data.success) setGoals(goalsRes.data.data || []);
      if (reviewsRes.data.success) setReviews(reviewsRes.data.data || []);
      if (empRes.success) setEmployees(empRes.data?.employees || []);
    } catch (err) {
      console.error('Performance fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleCreateCycle = async (form) => {
    try {
      await performanceApi.createCycle(form);
      setShowCreateCycle(false);
      showToast('Review cycle created!');
      fetchData();
    } catch (err) { showToast(err.response?.data?.message || 'Error', 'error'); }
  };

  const handleCreateGoal = async (form) => {
    try {
      await performanceApi.createGoal(form);
      setShowCreateGoal(false);
      showToast('Goal created!');
      fetchData();
    } catch (err) { showToast(err.response?.data?.message || 'Error', 'error'); }
  };

  const handleUpdateGoalProgress = async (id, progress) => {
    try {
      await performanceApi.updateGoal(id, { progress, status: progress >= 100 ? 'Completed' : 'Active' });
      setGoals(prev => prev.map(g => g.id === id ? { ...g, progress } : g));
    } catch (err) { showToast('Failed to update goal', 'error'); }
  };

  const fmtDate = (d) => { try { return d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'; } catch { return d || '—'; } };

  const kpis = stats ? [
    { label: 'Active Cycles', value: stats.cycles || 0, icon: Calendar, color: '#2563eb', bg: '#eff6ff' },
    { label: 'Total Goals', value: stats.goals?.total || 0, icon: Target, color: '#059669', bg: '#dcfce7' },
    { label: 'Goals Completed', value: stats.goals?.completed || 0, icon: CheckCircle, color: '#10b981', bg: '#d1fae5' },
    { label: 'Reviews Total', value: stats.reviews?.total || 0, icon: ClipboardList, color: '#7c3aed', bg: '#ede9fe' },
    { label: 'Reviews Completed', value: stats.reviews?.completed || 0, icon: Star, color: '#f59e0b', bg: '#fef3c7' },
    { label: 'Pending Reviews', value: stats.reviews?.pending || 0, icon: Clock, color: '#ef4444', bg: '#fee2e2' },
  ] : [];

  return (
    <div className="perf-dashboard">
      {toast && <Toast msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
      {showCreateCycle && <CreateCycleModal onSave={handleCreateCycle} onClose={() => setShowCreateCycle(false)} />}
      {showCreateGoal && <CreateGoalModal employees={employees} cycles={cycles} onSave={handleCreateGoal} onClose={() => setShowCreateGoal(false)} />}

      {/* Header */}
      <div className="perf-header" style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'12px' }}>
        <div style={{ display:'flex', alignItems:'center', gap:'12px' }}>
          <button onClick={() => navigate(-1)} style={{ display:'inline-flex', alignItems:'center', gap:'5px', padding:'6px 12px', fontSize:'13px', borderRadius:'6px', border:'1px solid #cbd5e1', background:'#fff', cursor:'pointer' }}>
            <ArrowLeft size={14} /> Back
          </button>
          <h1 className="perf-title" style={{ margin:0 }}>Performance Management</h1>
        </div>
        <div style={{ display:'flex', gap:'8px' }}>
          <button onClick={() => setShowCreateGoal(true)}
            style={{ padding:'8px 16px', border:'1px solid #e2e8f0', borderRadius:'8px', background:'#fff', cursor:'pointer', fontSize:'13px', fontWeight:600, display:'flex', alignItems:'center', gap:'6px' }}>
            <Plus size={14} /> Set Goal
          </button>
          <button onClick={() => setShowCreateCycle(true)}
            style={{ padding:'8px 16px', border:'none', borderRadius:'8px', background:'#2563eb', color:'#fff', cursor:'pointer', fontSize:'13px', fontWeight:600, display:'flex', alignItems:'center', gap:'6px' }}>
            <Plus size={14} /> New Cycle
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {loading ? (
        <div style={{ textAlign:'center', padding:'48px', color:'#94a3b8' }}>Loading performance data…</div>
      ) : (
        <>
          <div className="perf-kpi-row" style={{ gridTemplateColumns: 'repeat(6, 1fr)' }}>
            {kpis.map(k => (
              <div key={k.label} className="perf-kpi-card" style={{ padding:'16px' }}>
                <div className="perf-kpi-top">
                  <div className="perf-kpi-icon" style={{ background: k.bg }}><k.icon size={18} color={k.color} /></div>
                  <div>
                    <div className="perf-kpi-label">{k.label}</div>
                    <div className="perf-kpi-value">{k.value}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Tabs */}
          <div style={{ display:'flex', gap:'4px', marginBottom:'20px', borderBottom:'1px solid #e5e7eb', paddingBottom:'12px', marginTop:'24px' }}>
            {['overview', 'cycles', 'goals', 'reviews'].map(tab => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                style={{ padding:'8px 18px', border:'none', borderRadius:'6px', cursor:'pointer', fontSize:'13px', fontWeight:600,
                  background: activeTab === tab ? '#2563eb' : 'transparent',
                  color: activeTab === tab ? '#fff' : '#64748b', textTransform:'capitalize' }}>
                {tab === 'overview' ? '📊 Overview' : tab === 'cycles' ? '🔄 Review Cycles' : tab === 'goals' ? '🎯 Goals' : '⭐ Reviews'}
              </button>
            ))}
          </div>

          {/* Overview Tab — Dept Stats */}
          {activeTab === 'overview' && (
            <div className="perf-panel">
              <div className="perf-panel-header"><h3>Department Performance Overview</h3></div>
              {!stats?.deptStats?.length ? (
                <div style={{ textAlign:'center', padding:'32px', color:'#94a3b8' }}>No performance data yet. Create review cycles and complete reviews to see stats here.</div>
              ) : (
                <table className="perf-table">
                  <thead>
                    <tr>
                      <th>Department</th>
                      <th>Employees</th>
                      <th>Total Reviews</th>
                      <th>Completed Reviews</th>
                      <th>Avg Rating</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.deptStats.map((d, i) => (
                      <tr key={i}>
                        <td><strong>{d.department}</strong></td>
                        <td>{d.employees}</td>
                        <td>{d.review_count || 0}</td>
                        <td>
                          <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                            <div style={{ flex:1, height:'6px', background:'#e5e7eb', borderRadius:'4px', overflow:'hidden' }}>
                              <div style={{ height:'100%', width:`${d.review_count > 0 ? Math.round((d.completed_reviews / d.review_count) * 100) : 0}%`, background:'#2563eb', borderRadius:'4px' }} />
                            </div>
                            <span style={{ fontSize:'12px', color:'#64748b' }}>{d.completed_reviews || 0}/{d.review_count || 0}</span>
                          </div>
                        </td>
                        <td>
                          <div style={{ display:'flex', alignItems:'center', gap:'4px' }}>
                            {d.avg_rating ? (
                              <><strong>{parseFloat(d.avg_rating).toFixed(1)}</strong> <Star size={12} fill="#f59e0b" color="#f59e0b" /></>
                            ) : <span style={{ color:'#94a3b8' }}>—</span>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Cycles Tab */}
          {activeTab === 'cycles' && (
            <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:'12px', overflow:'hidden' }}>
              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'13px' }}>
                <thead>
                  <tr style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                    {['Cycle Name', 'Type', 'Period', 'Reviews', 'Completed', 'Status'].map(h => (
                      <th key={h} style={{ padding:'12px 16px', textAlign:'left', color:'#6b7280', fontWeight:600 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cycles.length === 0 ? (
                    <tr><td colSpan="6" style={{ textAlign:'center', padding:'48px', color:'#9ca3af' }}>No review cycles yet. Click "New Cycle" to create one.</td></tr>
                  ) : cycles.map(c => (
                    <tr key={c.id} style={{ borderBottom:'1px solid #f3f4f6' }}>
                      <td style={{ padding:'12px 16px', fontWeight:600, color:'#0f172a' }}>{c.name}</td>
                      <td style={{ padding:'12px 16px' }}><span style={{ padding:'3px 8px', background:'#f1f5f9', borderRadius:'4px', fontSize:'12px' }}>{c.cycle_type}</span></td>
                      <td style={{ padding:'12px 16px', color:'#64748b' }}>{fmtDate(c.start_date)} – {fmtDate(c.end_date)}</td>
                      <td style={{ padding:'12px 16px', textAlign:'center' }}>{c.review_count || 0}</td>
                      <td style={{ padding:'12px 16px', textAlign:'center' }}>{c.completed_count || 0}</td>
                      <td style={{ padding:'12px 16px' }}>
                        <span style={{ padding:'4px 10px', borderRadius:'20px', fontSize:'12px', fontWeight:600,
                          background: c.status === 'Active' ? '#dcfce7' : '#f1f5f9',
                          color: c.status === 'Active' ? '#059669' : '#6b7280' }}>{c.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Goals Tab */}
          {activeTab === 'goals' && (
            <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:'12px', overflow:'hidden' }}>
              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'13px' }}>
                <thead>
                  <tr style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                    {['Employee', 'Goal', 'Target', 'Progress', 'Due Date', 'Status', 'Update'].map(h => (
                      <th key={h} style={{ padding:'12px 16px', textAlign:'left', color:'#6b7280', fontWeight:600 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {goals.length === 0 ? (
                    <tr><td colSpan="7" style={{ textAlign:'center', padding:'48px', color:'#9ca3af' }}>No goals set yet. Click "Set Goal" to assign goals to employees.</td></tr>
                  ) : goals.map(g => (
                    <tr key={g.id} style={{ borderBottom:'1px solid #f3f4f6' }}>
                      <td style={{ padding:'12px 16px' }}>
                        <div style={{ fontWeight:600, color:'#0f172a' }}>{g.first_name} {g.last_name}</div>
                        <div style={{ fontSize:'11px', color:'#94a3b8' }}>{g.department_name || ''}</div>
                      </td>
                      <td style={{ padding:'12px 16px', fontWeight:500, color:'#0f172a' }}>{g.title}</td>
                      <td style={{ padding:'12px 16px', color:'#64748b' }}>{g.target_value ? `${g.target_value} ${g.unit || ''}` : '—'}</td>
                      <td style={{ padding:'12px 16px', minWidth:'120px' }}>
                        <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                          <div style={{ flex:1, height:'6px', background:'#e5e7eb', borderRadius:'4px', overflow:'hidden' }}>
                            <div style={{ height:'100%', width:`${g.progress || 0}%`,
                              background: g.progress >= 100 ? '#059669' : g.progress > 50 ? '#f59e0b' : '#2563eb',
                              borderRadius:'4px' }} />
                          </div>
                          <span style={{ fontSize:'12px', color:'#64748b', minWidth:'32px' }}>{g.progress || 0}%</span>
                        </div>
                      </td>
                      <td style={{ padding:'12px 16px', color:'#64748b' }}>{fmtDate(g.due_date)}</td>
                      <td style={{ padding:'12px 16px' }}>
                        <span style={{ padding:'4px 10px', borderRadius:'20px', fontSize:'12px', fontWeight:600,
                          background: g.status === 'Completed' ? '#dcfce7' : g.status === 'Active' ? '#eff6ff' : '#f1f5f9',
                          color: g.status === 'Completed' ? '#059669' : g.status === 'Active' ? '#2563eb' : '#6b7280' }}>{g.status}</span>
                      </td>
                      <td style={{ padding:'12px 16px' }}>
                        <input type="range" min={0} max={100} value={g.progress || 0}
                          onChange={e => handleUpdateGoalProgress(g.id, parseInt(e.target.value))}
                          style={{ width:'80px', cursor:'pointer' }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Reviews Tab */}
          {activeTab === 'reviews' && (
            <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:'12px', overflow:'hidden' }}>
              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'13px' }}>
                <thead>
                  <tr style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                    {['Employee', 'Reviewer', 'Cycle', 'Type', 'Due Date', 'Rating', 'Status'].map(h => (
                      <th key={h} style={{ padding:'12px 16px', textAlign:'left', color:'#6b7280', fontWeight:600 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reviews.length === 0 ? (
                    <tr><td colSpan="7" style={{ textAlign:'center', padding:'48px', color:'#9ca3af' }}>No performance reviews yet.</td></tr>
                  ) : reviews.map(r => (
                    <tr key={r.id} style={{ borderBottom:'1px solid #f3f4f6' }}>
                      <td style={{ padding:'12px 16px', fontWeight:600, color:'#0f172a' }}>{r.employee_first} {r.employee_last}</td>
                      <td style={{ padding:'12px 16px', color:'#64748b' }}>{r.reviewer_first} {r.reviewer_last}</td>
                      <td style={{ padding:'12px 16px', color:'#64748b' }}>{r.cycle_name || '—'}</td>
                      <td style={{ padding:'12px 16px' }}><span style={{ padding:'3px 8px', background:'#f1f5f9', borderRadius:'4px', fontSize:'12px' }}>{r.review_type}</span></td>
                      <td style={{ padding:'12px 16px', color:'#64748b' }}>{fmtDate(r.due_date)}</td>
                      <td style={{ padding:'12px 16px' }}>
                        {r.overall_rating ? (
                          <div style={{ display:'flex', alignItems:'center', gap:'4px' }}>
                            <strong>{parseFloat(r.overall_rating).toFixed(1)}</strong>
                            <Star size={12} fill="#f59e0b" color="#f59e0b" />
                          </div>
                        ) : <span style={{ color:'#94a3b8' }}>Pending</span>}
                      </td>
                      <td style={{ padding:'12px 16px' }}>
                        <span style={{ padding:'4px 10px', borderRadius:'20px', fontSize:'12px', fontWeight:600,
                          background: r.status === 'Completed' ? '#dcfce7' : '#fef3c7',
                          color: r.status === 'Completed' ? '#059669' : '#d97706' }}>{r.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Performance;
