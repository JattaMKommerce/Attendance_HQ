import React, { useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { UserRound, ArrowRight } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import { getActorName, setActorName, ACTOR_CHANGED, colourFor, initialsOf } from '../../utils/actorIdentity';
import './presence.css';

const STAFF_ROLES = ['SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN', 'MANAGER', 'PAYROLL_MANAGER', 'FINANCE'];

/**
 * Asks "Who are you?" once per browser after signing in. Several people share one admin login
 * while the company tests the HRMS; the name shows who is online and who made each change.
 */
export default function WhoAreYouCard() {
  const { user } = useContext(AuthContext);
  const { pathname } = useLocation();
  const [name, setName] = useState(getActorName);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    const onChange = (e) => setName(e.detail || '');
    window.addEventListener(ACTOR_CHANGED, onChange);
    return () => window.removeEventListener(ACTOR_CHANGED, onChange);
  }, []);

  const isStaff = Boolean(user?.roles?.some(r => STAFF_ROLES.includes(r)));
  const inApp = /^\/(app|platform)(\/|$)/.test(pathname) && !/^\/app\/employee(\/|$)/.test(pathname);
  if (!user || user.must_change_password || !isStaff || name || !inApp) return null;

  const clean = draft.replace(/\s+/g, ' ').trim();
  const submit = (e) => {
    e.preventDefault();
    if (clean.length >= 2) setActorName(clean);
  };

  return (
    <div className="way-overlay" role="dialog" aria-modal="true" aria-labelledby="way-title">
      <form className="way-card" onSubmit={submit}>
        <div className="way-icon"><UserRound size={22} /></div>
        <h2 id="way-title">Who's using the HRMS?</h2>
        <p className="way-lead">
          Several people share this login while we test. Type your name so everyone can see who is online
          and who made each change.
        </p>
        <label className="way-field">
          Your name
          <div className="way-input">
            {clean && <span className="way-preview" style={{ background: colourFor(clean) }}>{initialsOf(clean)}</span>}
            <input
              autoFocus
              value={draft}
              maxLength={60}
              placeholder="e.g. Priya Sharma"
              onChange={(e) => setDraft(e.target.value)}
            />
          </div>
        </label>
        <button type="submit" className="way-submit" disabled={clean.length < 2}>
          Continue <ArrowRight size={16} />
        </button>
        <p className="way-note">Saved on this computer. You can change it from the coloured circles at the top.</p>
      </form>
    </div>
  );
}
