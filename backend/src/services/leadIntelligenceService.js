/**
 * Lead Intelligence Service (Stella AI for the Sales CRM)
 *
 * Scores every "Book a Demo" request from the public website, writes a
 * one-line summary, recommends the next action and drafts a reply email,
 * so the sales team can work the hottest leads first without manual triage.
 *
 * Deterministic by design (same input -> same output), in line with the
 * rest of the Stella AI stack: no external LLM call is needed and nothing
 * is invented beyond what the requester submitted.
 */

const TEAM_SIZE_POINTS = {
  '1-10': 8,
  '11-50': 18,
  '51-200': 28,
  '201-500': 34,
  '500+': 40
};

const HIGH_INTENT_KEYWORDS = [
  'urgent', 'asap', 'immediately', 'this week', 'this month', 'replace', 'switch',
  'migrate', 'budget', 'pricing', 'quote', 'go live', 'rollout', 'multiple branches',
  'branches', 'payroll', 'compliance', 'pf', 'esic', 'biometric'
];

const FREE_EMAIL_DOMAINS = [
  'gmail.com', 'yahoo.com', 'yahoo.in', 'hotmail.com', 'outlook.com', 'live.com',
  'icloud.com', 'rediffmail.com', 'aol.com', 'protonmail.com', 'proton.me'
];

const INTEREST_LABELS = {
  attendance: 'QR & GPS attendance',
  payroll: 'Indian payroll & compliance',
  leave: 'Leave & holidays',
  roster: 'Shifts & rosters',
  ai: 'Stella AI assistant',
  mobile: 'Employee mobile app',
  recruitment: 'Recruitment & onboarding',
  household: 'Household staff management'
};

function normaliseInterests(interests) {
  if (!interests) return [];
  if (Array.isArray(interests)) return interests.map(String).filter(Boolean);
  return String(interests).split(',').map(s => s.trim()).filter(Boolean);
}

function scoreLead(lead) {
  const reasons = [];
  let score = 0;

  const segment = lead.segment === 'individual' ? 'individual' : 'business';
  const interests = normaliseInterests(lead.interests);
  const message = String(lead.message || '').toLowerCase();
  const emailDomain = String(lead.email || '').split('@')[1]?.toLowerCase() || '';

  // 1. Size of opportunity
  if (segment === 'business') {
    const sizePoints = TEAM_SIZE_POINTS[lead.team_size] ?? 12;
    score += sizePoints;
    if (sizePoints >= 28) reasons.push(`${lead.team_size} employees`);
  } else {
    score += 10;
  }

  // 2. Work email signals a real company evaluation
  if (emailDomain && !FREE_EMAIL_DOMAINS.includes(emailDomain)) {
    score += 15;
    reasons.push('company email');
  }

  // 3. Reachability
  if (lead.phone && String(lead.phone).replace(/\D/g, '').length >= 10) {
    score += 10;
    reasons.push('phone shared');
  }

  // 4. Scheduling intent
  if (lead.preferred_date) {
    score += 10;
    const days = Math.round((new Date(lead.preferred_date) - new Date()) / 86400000);
    if (days >= 0 && days <= 3) {
      score += 5;
      reasons.push('wants a demo within 3 days');
    } else {
      reasons.push('picked a demo date');
    }
  }

  // 5. Breadth of need
  score += Math.min(interests.length * 3, 12);
  if (interests.includes('payroll')) reasons.push('needs payroll');

  // 6. Buying language in the message
  const hits = HIGH_INTENT_KEYWORDS.filter(k => message.includes(k));
  if (hits.length > 0) {
    score += Math.min(hits.length * 4, 12);
    reasons.push(`mentions "${hits.slice(0, 2).join('", "')}"`);
  }
  if (message.length > 40) score += 3;

  score = Math.max(0, Math.min(100, score));
  const priority = score >= 60 ? 'hot' : score >= 35 ? 'warm' : 'cold';

  return { score, priority, reasons, segment, interests };
}

function buildSummary(lead, scored) {
  const who = scored.segment === 'business'
    ? `${lead.company_name || 'A company'}${lead.team_size ? ` (${lead.team_size} employees)` : ''}${lead.industry ? `, ${lead.industry}` : ''}`
    : `${lead.full_name} (individual / household)`;
  const wants = scored.interests.length
    ? scored.interests.map(i => INTEREST_LABELS[i] || i).join(', ')
    : 'a general walkthrough';
  const why = scored.reasons.length ? ` Signals: ${scored.reasons.join(', ')}.` : '';
  return `${who} wants ${wants}.${why}`;
}

function buildNextAction(lead, scored) {
  const firstName = String(lead.full_name || '').split(' ')[0] || 'them';
  if (scored.priority === 'hot') {
    return lead.phone
      ? `Call ${firstName} today on ${lead.phone} and confirm the demo slot${lead.preferred_slot ? ` (${lead.preferred_slot})` : ''}.`
      : `Email ${firstName} within 2 hours with two demo slots and a calendar invite.`;
  }
  if (scored.priority === 'warm') {
    return `Send the drafted reply to ${firstName} today and offer a 20-minute demo.`;
  }
  return scored.segment === 'individual'
    ? `Send ${firstName} the self-serve sign-up link and the mobile app guide.`
    : `Send ${firstName} the product overview and follow up in 3 days.`;
}

function buildReplyDraft(lead, scored) {
  const firstName = String(lead.full_name || '').split(' ')[0] || 'there';
  const interests = scored.interests.map(i => INTEREST_LABELS[i] || i);
  const focus = interests.length ? interests.slice(0, 3).join(', ') : 'attendance, leave and payroll';
  const slot = lead.preferred_date
    ? `You asked for ${new Date(lead.preferred_date).toDateString()}${lead.preferred_slot ? ` (${lead.preferred_slot})` : ''}. We will confirm that slot shortly.`
    : 'Reply with a time that suits you and I will send a calendar invite.';

  if (scored.segment === 'individual') {
    return `Hi ${firstName},\n\nThanks for your interest in JMK HRMS. You can start right away: create your free workspace at /signup?type=individual, add your staff, and they can mark attendance from their phone.\n\nIf you would like a quick walkthrough of ${focus}, ${slot}\n\nWarm regards,\nTeam JMK HRMS`;
  }

  return `Hi ${firstName},\n\nThank you for requesting a demo of JMK HRMS${lead.company_name ? ` for ${lead.company_name}` : ''}. In a 20-minute session we will show you ${focus}, set up on data that looks like yours${lead.team_size ? ` (${lead.team_size} employees)` : ''}.\n\n${slot}\n\nWarm regards,\nTeam JMK HRMS`;
}

/**
 * Analyse a lead and return the AI fields to store with it.
 */
function analyseLead(lead) {
  const scored = scoreLead(lead);
  return {
    ai_score: scored.score,
    ai_priority: scored.priority,
    ai_summary: buildSummary(lead, scored),
    ai_next_action: buildNextAction(lead, scored),
    ai_reply_draft: buildReplyDraft(lead, scored)
  };
}

module.exports = {
  analyseLead,
  scoreLead,
  normaliseInterests,
  INTEREST_LABELS
};
