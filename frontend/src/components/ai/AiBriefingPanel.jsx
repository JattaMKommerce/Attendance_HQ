import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles, RefreshCw, ArrowRight, CheckCircle2, Clock, ChevronDown, ChevronUp, Loader2, X
} from 'lucide-react';
import aiApi from '../../services/aiApi';
import './AiBriefingPanel.css';

const PRIORITY_LABEL = { high: 'Do first', medium: 'Today', low: 'When free' };

/**
 * Stella AI daily briefing: one ranked list of everything waiting on the user,
 * with one-click actions. Used on the admin dashboard and the Stella AI page.
 */
export default function AiBriefingPanel({ onActionComplete, compact = false }) {
  const navigate = useNavigate();
  const [briefing, setBriefing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // `${itemId}:${index}` while an action runs
  const [result, setResult] = useState(null); // { ok, text }
  const [expanded, setExpanded] = useState({});
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await aiApi.getBriefing();
      if (res?.success) setBriefing(res.data);
      else setError(res?.message || 'Stella could not prepare your briefing.');
    } catch (err) {
      setError(err?.response?.data?.message || 'Stella could not prepare your briefing right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const runAction = async (item, action, index) => {
    const key = `${item.id}:${index}`;
    if (action.type === 'navigate') {
      navigate(action.to);
      return;
    }
    if (action.confirm && !window.confirm(action.confirm)) return;

    setBusy(key);
    setResult(null);
    try {
      let res;
      if (action.type === 'execute') {
        res = await aiApi.runBriefingAction(action.action);
      } else if (action.type === 'ask') {
        res = await aiApi.sendCommand(action.command);
      }
      setResult({ ok: res?.success !== false, text: res?.message || 'Done.' });
      if (action.type === 'execute' || /check (in|out)/i.test(action.command || '')) {
        await load();
        onActionComplete?.();
      }
    } catch (err) {
      setResult({ ok: false, text: err?.response?.data?.message || 'That action could not be completed.' });
    } finally {
      setBusy(null);
    }
  };

  const items = briefing?.items || [];
  const limited = showAll ? items : items.slice(0, compact ? 3 : 5);
  const hidden = items.length - limited.length;

  return (
    <section className="sb-panel" aria-labelledby="sb-title">
      <header className="sb-head">
        <span className="sb-avatar"><Sparkles size={18} /></span>
        <div className="sb-head-text">
          <h3 id="sb-title">
            {briefing ? `${briefing.greeting}! Here is your day` : 'Stella’s briefing'}
          </h3>
          <p>{loading ? 'Stella is checking leave, attendance and alerts…' : error || briefing?.headline}</p>
        </div>
        {briefing?.estimated_minutes_saved > 0 && (
          <span className="sb-saved" title="Approximate time saved versus doing these by hand">
            <Clock size={13} /> ~{briefing.estimated_minutes_saved} min saved
          </span>
        )}
        <button type="button" className="sb-refresh" onClick={load} disabled={loading} aria-label="Refresh briefing">
          <RefreshCw size={15} className={loading ? 'sb-spin' : ''} />
        </button>
      </header>

      {result && (
        <div className={`sb-result ${result.ok ? 'is-ok' : 'is-error'}`} role="status">
          {result.ok ? <CheckCircle2 size={16} /> : <X size={16} />}
          <span>{result.text}</span>
          <button type="button" onClick={() => setResult(null)} aria-label="Dismiss"><X size={14} /></button>
        </div>
      )}

      {loading && !briefing ? (
        <div className="sb-skeletons">
          {[0, 1, 2].map(i => <div key={i} className="sb-skeleton" />)}
        </div>
      ) : items.length === 0 && !error ? (
        <div className="sb-empty">
          <CheckCircle2 size={22} />
          <div>
            <strong>All caught up</strong>
            <span>Nothing needs you right now. Stella will flag anything new here.</span>
          </div>
        </div>
      ) : (
        <ul className="sb-list">
          {limited.map(item => {
            const isOpen = expanded[item.id];
            return (
              <li key={item.id} className={`sb-item sb-${item.priority}`}>
                <div className="sb-item-main">
                  <span className="sb-priority">{PRIORITY_LABEL[item.priority]}</span>
                  <div className="sb-item-text">
                    <strong>{item.title}</strong>
                    <p>{item.detail}</p>
                    {item.preview?.length > 0 && (
                      <button
                        type="button"
                        className="sb-toggle"
                        onClick={() => setExpanded(e => ({ ...e, [item.id]: !e[item.id] }))}
                        aria-expanded={!!isOpen}
                      >
                        {isOpen ? <>Hide details <ChevronUp size={13} /></> : <>Show who <ChevronDown size={13} /></>}
                      </button>
                    )}
                  </div>
                  <div className="sb-actions">
                    {item.actions.map((action, i) => {
                      const key = `${item.id}:${i}`;
                      return (
                        <button
                          key={key}
                          type="button"
                          className={i === 0 ? 'sb-btn sb-btn-primary' : 'sb-btn'}
                          onClick={() => runAction(item, action, i)}
                          disabled={busy !== null}
                        >
                          {busy === key ? <Loader2 size={14} className="sb-spin" /> : null}
                          {action.label}
                          {action.type === 'navigate' && busy !== key && <ArrowRight size={13} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {isOpen && item.preview?.length > 0 && (
                  <ul className="sb-preview">
                    {item.preview.map((p, i) => (
                      <li key={i}>
                        <span>{p.label}</span>
                        {p.meta && <em>{p.meta}</em>}
                        {p.tag && <b className={p.tag === 'Low risk' ? 'is-low' : ''}>{p.tag}</b>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {hidden > 0 && (
        <button type="button" className="sb-more" onClick={() => setShowAll(true)}>
          Show {hidden} more
        </button>
      )}
    </section>
  );
}
