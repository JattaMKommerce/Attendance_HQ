/**
 * Conversation understanding for Stella: reads a message in the light of the conversation so far.
 *
 * - isAffirmative / isNegative: "yes, onboard him", "go ahead", "no, cancel".
 * - rewriteFollowUp: turns a follow-up ("yes onboard him", "and her leave balance?") into a
 *   standalone command using the recent messages, so the normal command pipeline understands it.
 * - extractEmployeeDetails / extractEmployees: reads onboarding details from free text
 *   ("his name is Nithin, joins Monday as Sales Executive in Marketing, nithin@x.com").
 *
 * The language model does the reading when it is configured; simple local rules cover the rest,
 * so Stella still works when the model is unavailable or rate limited.
 */
const { istDateOf } = require('../../utils/istTime');

const YES = /^(?:yes|yeah|yep|yup|ya|haan|ha|ok(?:ay)?|sure|confirm(?:ed)?|go\s+ahead|proceed|do\s+it|please\s+do|approved?|correct|right|done|fine|y)\b/i;
const NO = /^(?:no|nope|nah|cancel|stop|abort|don'?t|do\s+not|never\s*mind|nevermind|wait)\b/i;
const EMAIL = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

const isAffirmative = text => YES.test(String(text || '').trim());
const isNegative = text => NO.test(String(text || '').trim());

/** A message that only makes sense with the conversation before it. */
function looksLikeFollowUp(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return false;
  if (isAffirmative(t) || isNegative(t)) return true;
  if (/\b(him|her|them|his|hers|their|it|that|this|those|these|same|above|previous|last one|the one)\b/.test(t)) return true;
  if (/^(and|also|then|what about|how about|instead)\b/.test(t)) return true;
  return t.split(/\s+/).length <= 3 && !/\?$/.test(t);
}

function historyText(history, limit = 8) {
  return history.slice(-limit)
    .map(m => `${m.role === 'assistant' ? 'Stella' : 'HR user'}: ${String(m.content || '').slice(0, 600)}`)
    .join('\n');
}

/**
 * Standalone version of a follow-up message, or null when it is already standalone / unclear.
 * @param provider object with completeJson (may be missing)
 * @param history [{ role, content }] oldest first, NOT including the current message
 */
async function rewriteFollowUp(provider, text, history) {
  if (!history.length || !looksLikeFollowUp(text)) return null;

  if (provider && typeof provider.completeJson === 'function') {
    const out = await provider.completeJson(
      `You help Stella, an HR assistant inside an HRMS, understand follow-up messages.
Given the recent conversation and the HR user's newest message, rewrite the newest message as ONE
standalone HR command that keeps every concrete detail from the conversation (names, emails,
employee codes, departments, designations, dates, numbers). Examples:
- Stella said no employee matches "nithin@x.com"; user says "yes onboard him" -> "Onboard employee with email nithin@x.com"
- Talking about Priya's attendance; user says "and her leave balance?" -> "Show Priya's leave balance"
If the newest message is already standalone, return it unchanged. Never invent details.
Reply as JSON: {"standalone": "<command>"}`,
      `Conversation:\n${historyText(history)}\n\nNewest message: ${text}`,
      { maxTokens: 200 }
    );
    const standalone = typeof out?.standalone === 'string' ? out.standalone.trim() : '';
    if (standalone && standalone.toLowerCase() !== String(text).trim().toLowerCase()) return standalone;
    if (standalone) return null;
  }

  // Local fallback: "onboard him/her/them" after a message that mentioned an email address.
  if (/\b(onboard|add|create|hire)\b/i.test(text)) {
    for (let i = history.length - 1; i >= 0; i--) {
      const email = String(history[i].content || '').match(EMAIL);
      if (email) return `Onboard employee with email ${email[0]}`;
    }
  }
  return null;
}

const DETAIL_FIELDS = `firstName, lastName, email, phone (10-digit Indian mobile), department, designation,
joiningDate (YYYY-MM-DD), employmentType (full_time | part_time | contract | intern), basicSalary (number)`;

function cleanDetails(raw = {}) {
  const out = {};
  for (const k of ['firstName', 'lastName', 'email', 'phone', 'department', 'designation', 'joiningDate', 'employmentType']) {
    const v = raw[k];
    if (typeof v === 'string' && v.trim() && !/^(null|none|n\/?a|unknown|-)$/i.test(v.trim())) out[k] = v.trim();
  }
  if (out.email && !EMAIL.test(out.email)) delete out.email;
  if (out.phone) {
    const digits = out.phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (/^[6-9]\d{9}$/.test(digits)) out.phone = digits; else delete out.phone;
  }
  if (out.joiningDate && !/^\d{4}-\d{2}-\d{2}$/.test(out.joiningDate)) delete out.joiningDate;
  const salary = Number(raw.basicSalary);
  if (Number.isFinite(salary) && salary > 0) out.basicSalary = salary;
  return out;
}

/** Onboarding details for one employee mentioned in `text` (only what is actually there). */
async function extractEmployeeDetails(provider, text, history = []) {
  if (!provider || typeof provider.completeJson !== 'function') return {};
  const out = await provider.completeJson(
    `Extract new-employee onboarding details from the HR user's message for an HRMS.
Today is ${istDateOf()} (India). Fields: ${DETAIL_FIELDS}.
Convert relative dates ("today", "tomorrow", "next Monday", "1st Jan") to YYYY-MM-DD.
Include only fields the message actually states; never guess. Use the conversation only to know which
employee is meant. Reply as JSON: {"employee": {<fields>}}`,
    `${history.length ? `Conversation so far:\n${historyText(history, 6)}\n\n` : ''}Message: ${text}`,
    { maxTokens: 300 }
  );
  return cleanDetails(out?.employee || {});
}

/** Several employees in one message (bulk onboarding), or [] when there are fewer than two. */
async function extractEmployees(provider, text) {
  if (!provider || typeof provider.completeJson !== 'function') return [];
  const out = await provider.completeJson(
    `Extract every new employee listed in the HR user's message for bulk onboarding in an HRMS.
Today is ${istDateOf()} (India). For each employee give: ${DETAIL_FIELDS}.
A detail written once for everyone ("all in Sales, joining Monday") applies to each employee.
Include only stated details; never guess. Reply as JSON: {"employees": [{<fields>}, ...]}`,
    `Message: ${text}`,
    { maxTokens: 1500, timeoutMs: 20000 }
  );
  const list = Array.isArray(out?.employees) ? out.employees.map(cleanDetails) : [];
  return list.filter(e => e.firstName || e.email);
}

module.exports = {
  isAffirmative, isNegative, looksLikeFollowUp, rewriteFollowUp, extractEmployeeDetails, extractEmployees
};
