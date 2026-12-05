import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Receipt, Plus, Search, X, CheckCircle, ArrowLeft,
  RefreshCw, Filter, Download, Trash2, ThumbsUp, ThumbsDown
} from 'lucide-react';
import { expenseApi } from '../../services/expenseApi';
import { getEmployees } from '../../services/employeeApi';

function Toast({ msg, type = 'success', onClose }) {
  useEffect(() => { const t = setTimeout(onClose, 3000); return () => clearTimeout(t); }, [onClose]);
  return (
    <div style={{ position:'fixed', top:'20px', right:'24px', zIndex:9999, padding:'12px 20px',
      borderRadius:'8px', fontSize:'14px', fontWeight:500, backgroundColor: type === 'success' ? '#dcfce7' : '#fee2e2',
      color: type === 'success' ? '#059669' : '#ef4444', boxShadow:'0 4px 12px rgba(0,0,0,0.1)',
      display:'flex', alignItems:'center', gap:'8px', border:`1px solid ${type === 'success' ? '#6ee7b7' : '#fca5a5'}` }}>
      <CheckCircle size={16} /> {msg}
    </div>
  );
}

function AddExpenseModal({ categories, employees, onSave, onClose }) {
  const [form, setForm] = useState({ category_id: '', amount: '', expense_date: new Date().toISOString().split('T')[0], description: '', user_id: '' });
  const s = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const is = { width:'100%', boxSizing:'border-box', padding:'9px 12px', border:'1px solid #d1d5db', borderRadius:'6px', fontSize:'13px', outline:'none' };
  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.4)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:'16px' }} onClick={onClose}>
      <div style={{ background:'#fff', borderRadius:'12px', width:'100%', maxWidth:'460px', boxShadow:'0 20px 60px rgba(0,0,0,0.2)' }} onClick={e => e.stopPropagation()}>
        <div style={{ padding:'20px 24px', borderBottom:'1px solid #e5e7eb', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <h3 style={{ margin:0 }}>Add Expense</h3>
          <button onClick={onClose} style={{ background:'none', border:'none', cursor:'pointer' }}><X size={20} /></button>
        </div>
        <div style={{ padding:'24px', display:'grid', gap:'14px' }}>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Employee</label>
            <select style={is} value={form.user_id} onChange={e => s('user_id', e.target.value)}>
              <option value="">— Self / Not specified —</option>
              {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name}</option>)}
            </select></div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'14px' }}>
            <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Category</label>
              <select style={is} value={form.category_id} onChange={e => s('category_id', e.target.value)}>
                <option value="">Select category…</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></div>
            <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Amount (₹) *</label>
              <input type="number" style={is} value={form.amount} onChange={e => s('amount', e.target.value)} placeholder="0.00" min={1} /></div>
          </div>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Expense Date *</label>
            <input type="date" style={is} value={form.expense_date} onChange={e => s('expense_date', e.target.value)} /></div>
          <div><label style={{ fontSize:'13px', fontWeight:600, display:'block', marginBottom:'5px' }}>Description</label>
            <textarea style={{ ...is, resize:'vertical' }} rows={2} placeholder="Purpose of expense…" value={form.description} onChange={e => s('description', e.target.value)} /></div>
        </div>
        <div style={{ padding:'16px 24px', borderTop:'1px solid #e5e7eb', display:'flex', justifyContent:'flex-end', gap:'12px' }}>
          <button onClick={onClose} style={{ padding:'10px 20px', border:'1px solid #d1d5db', borderRadius:'8px', background:'#fff', cursor:'pointer' }}>Cancel</button>
          <button onClick={() => { if (!form.amount || !form.expense_date) { alert('Amount and date required'); return; } onSave(form); }}
            style={{ padding:'10px 20px', border:'none', borderRadius:'8px', background:'#2563eb', color:'#fff', cursor:'pointer', fontWeight:600 }}>Submit Expense</button>
        </div>
      </div>
    </div>
  );
}

export default function Expenses() {
  const navigate = useNavigate();
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => setToast({ msg, type });

  const fetchData = useCallback(async () => {
    try {
      const [expRes, catRes, statsRes, empRes] = await Promise.all([
        expenseApi.getExpenses(statusFilter ? { status: statusFilter } : {}),
        expenseApi.getCategories(),
        expenseApi.getStats(),
        getEmployees(),
      ]);
      if (expRes.data.success) setExpenses(expRes.data.data || []);
      if (catRes.data.success) setCategories(catRes.data.data || []);
      if (statsRes.data.success) setStats(statsRes.data.data || {});
      if (empRes.success) setEmployees(empRes.data?.employees || []);
    } catch (err) { console.error('Expenses fetch error:', err); }
    finally { setLoading(false); }
  }, [statusFilter]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleAdd = async (form) => {
    try {
      await expenseApi.createExpense(form);
      setShowAddModal(false);
      showToast('Expense submitted!');
      fetchData();
    } catch (err) { showToast(err.response?.data?.message || 'Error', 'error'); }
  };

  const handleReview = async (id, status) => {
    try {
      await expenseApi.reviewExpense(id, status);
      showToast(`Expense ${status.toLowerCase()}!`);
      fetchData();
    } catch (err) { showToast(err.response?.data?.message || 'Error', 'error'); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this pending expense?')) return;
    try {
      await expenseApi.deleteExpense(id);
      showToast('Expense deleted');
      fetchData();
    } catch (err) { showToast('Failed to delete', 'error'); }
  };

  const exportCSV = () => {
    if (!filtered.length) return;
    const headers = ['Name','Emp ID','Department','Category','Amount','Date','Description','Status'];
    const rows = filtered.map(e => [`${e.first_name || ''} ${e.last_name || ''}`, e.employee_code || '', e.department_name || '', e.category_name || '', e.amount, e.expense_date, e.description || '', e.status].join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type:'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'expenses.csv'; a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filtered.length} records`);
  };

  const filtered = expenses.filter(e => {
    if (!search) return true;
    const q = search.toLowerCase();
    return `${e.first_name || ''} ${e.last_name || ''}`.toLowerCase().includes(q) ||
      (e.category_name || '').toLowerCase().includes(q) || (e.description || '').toLowerCase().includes(q);
  });

  const fmtCurrency = (n) => n != null ? `₹${Number(n).toLocaleString('en-IN')}` : '—';
  const fmtDate = (d) => { try { return d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'; } catch { return d || '—'; } };

  const statusColor = (s) => {
    if (s === 'Approved') return { bg:'#dcfce7', color:'#059669' };
    if (s === 'Rejected') return { bg:'#fee2e2', color:'#ef4444' };
    return { bg:'#fef3c7', color:'#d97706' };
  };

  return (
    <div style={{ padding:'24px', fontFamily:'"Inter",sans-serif', background:'#f8fafc', minHeight:'100vh' }}>
      {toast && <Toast msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}
      {showAddModal && <AddExpenseModal categories={categories} employees={employees} onSave={handleAdd} onClose={() => setShowAddModal(false)} />}

      {/* Header */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'24px', flexWrap:'wrap', gap:'16px' }}>
        <div style={{ display:'flex', alignItems:'center', gap:'12px' }}>
          <button onClick={() => navigate(-1)} style={{ display:'inline-flex', alignItems:'center', gap:'6px', padding:'7px 14px', border:'1px solid #e2e8f0', borderRadius:'8px', background:'#fff', cursor:'pointer', fontSize:'13px' }}>
            <ArrowLeft size={14} /> Back
          </button>
          <div>
            <h1 style={{ margin:'0 0 4px', fontSize:'24px', fontWeight:800, color:'#0f172a', display:'flex', alignItems:'center', gap:'10px' }}>
              <Receipt size={24} color="#2563eb" /> Expenses
            </h1>
            <p style={{ margin:0, color:'#64748b', fontSize:'14px' }}>Manage employee expense claims and approvals.</p>
          </div>
        </div>
        <div style={{ display:'flex', gap:'8px' }}>
          <button onClick={exportCSV} style={{ padding:'9px 14px', border:'1px solid #e2e8f0', borderRadius:'8px', background:'#fff', cursor:'pointer', display:'flex', alignItems:'center', gap:'6px', fontSize:'13px' }}>
            <Download size={14} /> Export
          </button>
          <button onClick={() => setShowAddModal(true)} style={{ padding:'9px 16px', border:'none', borderRadius:'8px', background:'#2563eb', color:'#fff', cursor:'pointer', fontSize:'13px', fontWeight:600, display:'flex', alignItems:'center', gap:'6px' }}>
            <Plus size={14} /> Add Expense
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:'16px', marginBottom:'24px' }}>
        {[
          { label:'Total This Month', value: fmtCurrency(Number(stats.total_pending_amount || 0) + Number(stats.total_approved_amount || 0)), bg:'#eff6ff', color:'#2563eb' },
          { label:'Pending Approval', value: stats.pending || 0, bg:'#fef3c7', color:'#d97706' },
          { label:'Approved Amount', value: fmtCurrency(stats.total_approved_amount), bg:'#dcfce7', color:'#059669' },
          { label:'Rejected', value: stats.rejected || 0, bg:'#fee2e2', color:'#ef4444' },
        ].map(k => (
          <div key={k.label} style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:'10px', padding:'16px', boxShadow:'0 1px 3px rgba(0,0,0,0.05)' }}>
            <div style={{ fontSize:'22px', fontWeight:800, color:k.color }}>{k.value}</div>
            <div style={{ fontSize:'12px', color:'#64748b', marginTop:'4px' }}>{k.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:'12px', overflow:'hidden' }}>
        <div style={{ padding:'14px 16px', borderBottom:'1px solid #e5e7eb', display:'flex', gap:'12px', flexWrap:'wrap', alignItems:'center' }}>
          <div style={{ position:'relative', flex:'1 1 200px' }}>
            <Search size={15} style={{ position:'absolute', left:'12px', top:'50%', transform:'translateY(-50%)', color:'#9ca3af' }} />
            <input type="text" placeholder="Search employee, category…" value={search} onChange={e => setSearch(e.target.value)}
              style={{ width:'100%', boxSizing:'border-box', padding:'9px 12px 9px 36px', border:'1px solid #d1d5db', borderRadius:'8px', fontSize:'13px', outline:'none' }} />
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            style={{ padding:'9px 12px', border:'1px solid #d1d5db', borderRadius:'8px', fontSize:'13px', minWidth:'140px' }}>
            <option value="">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
          <span style={{ marginLeft:'auto', fontSize:'13px', color:'#64748b' }}>{filtered.length} records</span>
        </div>

        {/* Table */}
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'13px' }}>
            <thead>
              <tr style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                {['Employee', 'Category', 'Amount', 'Date', 'Description', 'Status', 'Actions'].map(h => (
                  <th key={h} style={{ padding:'12px 16px', textAlign:'left', color:'#6b7280', fontWeight:600 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="7" style={{ textAlign:'center', padding:'48px', color:'#94a3b8' }}>Loading expenses…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan="7" style={{ textAlign:'center', padding:'48px', color:'#94a3b8' }}>No expenses found. Click "Add Expense" to submit one.</td></tr>
              ) : filtered.map(e => {
                const sc = statusColor(e.status);
                return (
                  <tr key={e.id} style={{ borderBottom:'1px solid #f3f4f6' }}>
                    <td style={{ padding:'12px 16px' }}>
                      <div style={{ fontWeight:600, color:'#0f172a' }}>{e.first_name} {e.last_name}</div>
                      <div style={{ fontSize:'11px', color:'#94a3b8' }}>{e.employee_code || ''} {e.department_name ? `· ${e.department_name}` : ''}</div>
                    </td>
                    <td style={{ padding:'12px 16px', color:'#64748b' }}>{e.category_name || '—'}</td>
                    <td style={{ padding:'12px 16px', fontWeight:700, color:'#0f172a' }}>{fmtCurrency(e.amount)}</td>
                    <td style={{ padding:'12px 16px', color:'#64748b', whiteSpace:'nowrap' }}>{fmtDate(e.expense_date)}</td>
                    <td style={{ padding:'12px 16px', color:'#64748b', maxWidth:'200px' }}><span style={{ display:'block', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{e.description || '—'}</span></td>
                    <td style={{ padding:'12px 16px' }}>
                      <span style={{ padding:'4px 10px', borderRadius:'20px', fontSize:'12px', fontWeight:600, ...sc }}>{e.status}</span>
                    </td>
                    <td style={{ padding:'12px 16px' }}>
                      <div style={{ display:'flex', gap:'6px' }}>
                        {e.status === 'Pending' && (
                          <>
                            <button onClick={() => handleReview(e.id, 'Approved')} title="Approve"
                              style={{ padding:'5px 8px', border:'1px solid #6ee7b7', borderRadius:'6px', background:'#f0fdf4', cursor:'pointer', color:'#059669', display:'flex', alignItems:'center' }}>
                              <ThumbsUp size={13} />
                            </button>
                            <button onClick={() => handleReview(e.id, 'Rejected')} title="Reject"
                              style={{ padding:'5px 8px', border:'1px solid #fca5a5', borderRadius:'6px', background:'#fff', cursor:'pointer', color:'#ef4444', display:'flex', alignItems:'center' }}>
                              <ThumbsDown size={13} />
                            </button>
                            <button onClick={() => handleDelete(e.id)} title="Delete"
                              style={{ padding:'5px 8px', border:'1px solid #e5e7eb', borderRadius:'6px', background:'#fff', cursor:'pointer', color:'#64748b', display:'flex', alignItems:'center' }}>
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                        {e.status !== 'Pending' && (
                          <span style={{ fontSize:'12px', color:'#94a3b8' }}>
                            {e.status === 'Approved' ? `Approved by ${e.approved_by_first || ''} ${e.approved_by_last || ''}` : 'Rejected'}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
