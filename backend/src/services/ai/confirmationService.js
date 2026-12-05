/**
 * Dangerous Action Confirmation Service
 * 
 * Intercepts destructive/sensitive operations and generates confirmation tokens.
 * Only executes the target operation after explicit confirmation from the authenticated user.
 */

const crypto = require('crypto');
const db = require('../../config/db');

// Pending confirmations live in the database (ai_confirmations) so a "Yes" works on any server
// instance, and survives a restart. Each one expires after 10 minutes and can be used once.

const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Creates a pending confirmation for a sensitive action.
 * 
 * @param {object} options
 * @param {number} options.organizationId
 * @param {number} options.userId
 * @param {string} options.intent
 * @param {string} options.toolName
 * @param {object} options.params
 * @param {string} options.promptMessage
 * @param {string} options.entityLabel
 * @param {string} options.impactDescription
 * @param {string} options.originalCommand
 * @returns {object} confirmation details payload for client
 */
async function createPendingConfirmation(options) {
  const confirmationId = `conf_${crypto.randomBytes(16).toString('hex')}`;
  const now = Date.now();

  const record = {
    id: confirmationId,
    organizationId: options.organizationId,
    userId: options.userId,
    intent: options.intent,
    toolName: options.toolName,
    params: options.params,
    promptMessage: options.promptMessage,
    entityLabel: options.entityLabel,
    impactDescription: options.impactDescription,
    originalCommand: options.originalCommand,
    createdAt: now,
    expiresAt: now + CONFIRMATION_TTL_MS
  };

  await db.query(
    'INSERT INTO ai_confirmations (id, organization_id, user_id, record, expires_at) VALUES (?, ?, ?, ?, FROM_UNIXTIME(?))',
    [confirmationId, record.organizationId, record.userId, JSON.stringify(record), Math.floor(record.expiresAt / 1000)]
  );

  return {
    success: true,
    requires_confirmation: true,
    confirmation_id: confirmationId,
    confirmation_prompt: options.promptMessage,
    summary: options.summary || options.details || null,
    confirmation_details: {
      action: options.intent,
      target_entity: options.entityLabel,
      impact: options.impactDescription,
      summary: options.summary || options.details || null
    }
  };
}

/**
 * Validate and consume a pending confirmation.
 * 
 * @param {string} confirmationId
 * @param {number} userId
 * @param {number} organizationId
 * @returns {{ valid: boolean, confirmation?: object, reason?: string }}
 */
async function getPendingConfirmation(confirmationId) {
  if (!confirmationId) return null;
  const [rows] = await db.query('SELECT record FROM ai_confirmations WHERE id = ? AND expires_at > NOW()', [String(confirmationId).slice(0, 64)]);
  if (!rows.length) return null;
  try {
    return typeof rows[0].record === 'string' ? JSON.parse(rows[0].record) : rows[0].record;
  } catch (e) {
    return null;
  }
}

async function consumeConfirmation(confirmationId, userId, organizationId) {
  const record = await getPendingConfirmation(confirmationId);
  if (!record) {
    return { valid: false, reason: 'Confirmation request has expired or is invalid. Please try again.' };
  }
  if (record.userId !== userId || record.organizationId !== organizationId) {
    return { valid: false, reason: 'Unauthorized: confirmation token does not match active session.' };
  }
  // Single use: only the request that deletes the row may run the action (no replay, no double run).
  const [del] = await db.query('DELETE FROM ai_confirmations WHERE id = ? AND user_id = ?', [confirmationId, userId]);
  if (!del.affectedRows) {
    return { valid: false, reason: 'This confirmation was already used.' };
  }
  return { valid: true, confirmation: record };
}

async function cancelConfirmation(confirmationId, userId, organizationId) {
  if (!confirmationId) return false;
  const [del] = await db.query(
    'DELETE FROM ai_confirmations WHERE id = ? AND user_id = ? AND organization_id = ?',
    [String(confirmationId).slice(0, 64), userId, organizationId]
  );
  return del.affectedRows > 0;
}

async function purgeExpired() {
  await db.query('DELETE FROM ai_confirmations WHERE expires_at < NOW() - INTERVAL 1 DAY');
}

module.exports = {
  createPendingConfirmation,
  consumeConfirmation,
  cancelConfirmation,
  getPendingConfirmation,
  purgeExpired
};
