/**
 * AI Command Assistant Controller (Phase 2)
 */

const aiService = require('../services/ai/aiService');
const conversationService = require('../services/ai/conversationService');
const db = require('../config/db');
const briefingService = require('../services/ai/briefingService');
const autopilot = require('../services/automation/autopilot');
const { logAiAction } = require('../services/ai/auditLogger');

class AiController {
  /**
   * Handle natural language command execution
   */
  async handleCommand(req, res, next) {
    try {
      const { command, message, query, text, conversation_id, conversationId } = req.body;
      const cmdText = command || message || query || text;

      if (!cmdText || !cmdText.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Please provide a natural language command.'
        });
      }

      const activeConvId = conversation_id || conversationId || null;
      const result = await aiService.processCommand(cmdText.trim(), req.user, activeConvId);
      const httpStatus = result.status || (result.success === false ? 400 : 200);
      const replyText = result.reply || result.message || result.confirmation_prompt || (result.data && result.data.message) || '';
      return res.status(httpStatus).json({
        success: result.success !== false,
        ...result,
        reply: replyText
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Handle confirmation callback for sensitive actions
   */
  async handleConfirm(req, res, next) {
    try {
      const { confirmation_id, confirmed } = req.body;

      if (!confirmation_id) {
        return res.status(400).json({
          success: false,
          message: 'Confirmation ID is required.'
        });
      }

      const result = await aiService.handleConfirmation(
        confirmation_id,
        confirmed === true || confirmed === 'true',
        req.user
      );

      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Get role-tailored prompt suggestions
   */
  async getSuggestions(req, res, next) {
    try {
      const suggestions = aiService.getSuggestions(req.user);
      return res.status(200).json({
        success: true,
        data: suggestions
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Get recent AI command history for this user
   */
  async getHistory(req, res, next) {
    try {
      const userId = req.user.id;
      const organizationId = req.user.organization_id;

      const [rows] = await db.query(
        `SELECT id, action_type, context, result, created_at
         FROM ai_action_logs
         WHERE user_id = ? AND organization_id = ?
         ORDER BY created_at DESC
         LIMIT 20`,
        [userId, organizationId]
      );

      const history = rows.map(r => {
        let ctx = {};
        let resData = {};
        try {
          ctx = typeof r.context === 'string' ? JSON.parse(r.context) : r.context || {};
        } catch (e) {}
        try {
          resData = typeof r.result === 'string' ? JSON.parse(r.result) : r.result || {};
        } catch (e) {}

        return {
          id: r.id,
          action: r.action_type,
          command: ctx.original_command || r.action_type,
          status: resData.status || 'completed',
          message: resData.message || null,
          created_at: r.created_at
        };
      });

      return res.status(200).json({
        success: true,
        data: history
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Get list of conversations for current user
   */
  async getConversations(req, res, next) {
    try {
      const userId = req.user.id;
      const organizationId = req.user.organization_id;
      const includeArchived = req.query.include_archived === 'true';

      const conversations = await conversationService.listConversations(
        organizationId,
        userId,
        { includeArchived }
      );

      return res.status(200).json({
        success: true,
        data: conversations
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Create a new conversation thread
   */
  async createConversation(req, res, next) {
    try {
      const userId = req.user.id;
      const organizationId = req.user.organization_id;
      const { title } = req.body || {};

      const conversation = await conversationService.createConversation(
        organizationId,
        userId,
        title || 'New Conversation'
      );

      return res.status(201).json({
        success: true,
        data: conversation
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Get messages and authoritative state for a specific conversation
   */
  async getConversationMessages(req, res, next) {
    try {
      const conversationId = req.params.id;
      const userId = req.user.id;
      const organizationId = req.user.organization_id;

      const details = await conversationService.getConversationDetails(
        conversationId,
        organizationId,
        userId,
        100
      );

      return res.status(200).json({
        success: true,
        data: details.messages,
        conversation: details.conversation,
        workflow_state: details.workflow_state,
        active_confirmation: details.active_confirmation,
        messages: details.messages
      });
    } catch (error) {
      if (error.code === 'CONVERSATION_NOT_FOUND' || error.status === 404) {
        return res.status(404).json({
          success: false,
          message: 'Conversation not found.'
        });
      }
      next(error);
    }
  }

  /**
   * Update conversation metadata (e.g. rename title)
   */
  async updateConversation(req, res, next) {
    try {
      const conversationId = req.params.id;
      const userId = req.user.id;
      const organizationId = req.user.organization_id;
      const { title } = req.body || {};

      if (!title || !title.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Title is required.'
        });
      }

      const updated = await conversationService.updateConversation(
        conversationId,
        organizationId,
        userId,
        { title: title.trim() }
      );

      return res.status(200).json({
        success: true,
        data: updated
      });
    } catch (error) {
      if (error.code === 'CONVERSATION_NOT_FOUND' || error.status === 404) {
        return res.status(404).json({
          success: false,
          message: 'Conversation not found.'
        });
      }
      next(error);
    }
  }

  /**
   * Archive a conversation thread (soft delete)
   */
  async archiveConversation(req, res, next) {
    try {
      const conversationId = req.params.id;
      const userId = req.user.id;
      const organizationId = req.user.organization_id;

      const result = await conversationService.archiveConversation(
        conversationId,
        organizationId,
        userId
      );

      return res.status(200).json(result);
    } catch (error) {
      if (error.code === 'CONVERSATION_NOT_FOUND' || error.status === 404) {
        return res.status(404).json({
          success: false,
          message: 'Conversation not found.'
        });
      }
      next(error);
    }
  }

  /**
   * Stella daily briefing: ranked to-do list with one-click actions
   */
  async getBriefing(req, res, next) {
    try {
      const data = await briefingService.getBriefing(req.user);
      return res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Run a one-click briefing action (bulk approve low-risk leaves, punch reminders)
   */
  async runBriefingAction(req, res, next) {
    try {
      const action = String(req.body?.action || '');
      const result = await briefingService.runAction(req.user, action);
      await logAiAction({
        organizationId: req.user.organization_id,
        userId: req.user.id,
        userRole: req.user.roles?.[0],
        originalCommand: `[briefing] ${action}`,
        intent: action,
        toolName: `briefing.${action}`,
        status: result.success ? 'success' : 'failed',
        confirmationStatus: 'confirmed',
        result,
        errorMessage: result.success ? null : result.message
      });
      return res.status(result.status || 200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /** Stella autopilot: which routine follow-ups run on their own, and when they last ran. */
  async getAutopilot(req, res, next) {
    try {
      res.json({ success: true, data: await autopilot.describe(req.user.organization_id) });
    } catch (error) { next(error); }
  }

  async updateAutopilot(req, res, next) {
    try {
      await autopilot.saveSettings(req.user.organization_id, req.body || {}, req.user.id);
      res.json({ success: true, message: 'Autopilot updated', data: await autopilot.describe(req.user.organization_id) });
    } catch (error) { next(error); }
  }

  /** Run one scheduled job now (does not count as today's automatic run). */
  async runAutopilotJob(req, res, next) {
    try {
      const run = autopilot.RUNNERS[req.params.key];
      if (!run) return res.status(404).json({ success: false, message: 'Unknown autopilot job' });
      const result = await run(req.user.organization_id);
      await logAiAction({
        userId: req.user.id, organizationId: req.user.organization_id, userRole: req.user.roles?.[0],
        intent: `autopilot_${req.params.key}`, toolName: 'autopilot', status: 'success', result: { message: result }
      });
      res.json({ success: true, message: result || 'Done' });
    } catch (error) { next(error); }
  }
}

module.exports = new AiController();
