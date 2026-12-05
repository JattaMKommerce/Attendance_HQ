/**
 * Central AI Command Assistant Service Orchestrator (Phase 2)
 * 
 * Pipeline:
 * User Request
 *   ↓
 * Authentication & Tenant Context (req.user)
 *   ↓
 * Role & Identity Extraction
 *   ↓
 * Multi-Turn Conversation Context & Active Workflow State Check
 *   ↓
 * AI Intent Resolution (AIProvider / SmartNLU)
 *   ↓
 * Tool Registry Verification (Strict 400 UNREGISTERED_TOOL Defense)
 *   ↓
 * Centralized RBAC Permission Validation (403 Defense)
 *   ↓
 * Entity & Date Resolution (Without Guessing / Ambiguity Detection)
 *   ↓
 * Slot Filling & Dangerous Action Interceptor (Summary + Confirmation Token)
 *   ↓
 * Approved HRMS Tool / Function Execution
 *   ↓
 * Dual Audit Logging (ai_action_logs & audit_logs)
 *   ↓
 * Human-Readable Structured AI Response
 */

const db = require('../../config/db');
const { istDateOf } = require('../../utils/istTime');
const { getProvider } = require('./aiProviderFactory');
const { checkPermission, getAllowedIntents } = require('./aiPermissions');
const { isToolRegistered, getToolContract } = require('./toolRegistry');
const { resolveEmployee, resolveDepartment, resolveDesignation, resolveLeaveType } = require('./entityResolver');
const { resolveDate } = require('./dateResolver');
const { createPendingConfirmation, consumeConfirmation, cancelConfirmation } = require('./confirmationService');
const { logAiAction } = require('./auditLogger');
const conversationService = require('./conversationService');
const briefingService = require('./briefingService');
const understanding = require('./conversationUnderstanding');

// Controlled Backend Tool Implementations
const employeeTools = require('./tools/employeeTools');
const attendanceTools = require('./tools/attendanceTools');
const leaveTools = require('./tools/leaveTools');
const payrollTools = require('./tools/payrollTools');
const documentTools = require('./tools/documentTools');
const departmentTools = require('./tools/departmentTools');
const taskTools = require('./tools/taskTools');
const onboardingTools = require('./tools/onboardingTools');
const analyticsTools = require('./tools/analyticsTools');
const insightTools = require('./tools/insightTools');
const workplaceTools = require('./tools/workplaceTools');


/**
 * Helper to extract onboarding slots from natural language text (single employee)
 */
function extractOnboardingSlots(text, currentSlots = {}) {
  const slots = { ...currentSlots };
  if (!text || typeof text !== 'string') return slots;

  try {
    // 0. Name: Extract candidate employee name if not present
    if (!slots.firstName && !slots.name) {
      const nameMatch = text.match(/(?:onboard|add\s+employee|create\s+employee|name(?:\s+is|\s*:)?)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)(?=\s+as|\s+in|\s+with|\s+to|\s*,|\s+email|$)/i);
      if (nameMatch && !/^(next|this|that|the|a|an|employee|user|him|her|them|he|she|it|someone|somebody|new|new employee|a new employee)$/i.test(nameMatch[1].trim())) {
        const parts = nameMatch[1].trim().split(/\s+/);
        slots.firstName = parts[0];
        if (parts.length > 1) {
          slots.lastName = parts.slice(1).join(' ');
        }
      }
    }

    // 1. Email: standard email regex
    const emailMatch = text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    if (emailMatch) {
      slots.email = emailMatch[1];
    }

    // 2. Department
    const deptMatch = text.match(/(?:department(?:\s+is|\s*:)?|\bdept(?:\s+is|\s*:)?|\bin\b)\s+([A-Za-z0-9 &_-]+?)(?=(?:\s+and\s+|\s*,|\s+designation|\s+role|\s+joining|\s+email|\s+phone|$))/i);
    if (deptMatch && !['next', 'this', 'the', 'a', 'an'].includes(deptMatch[1].trim().toLowerCase())) {
      slots.department = deptMatch[1].trim();
    } else if (!slots.department) {
      const knownDepts = text.match(/\b(IT|Information Technology|Technology|Engineering|HR|Human Resources|Sales|Marketing|Finance|Operations|Legal|Support)\b/i);
      if (knownDepts) {
        slots.department = knownDepts[1];
      }
    }

    // 3. Designation
    const desigMatch = text.match(/(?:designation(?:\s+is|\s*:)?|\brole(?:\s+is|\s*:)?|\bas\b)\s+([A-Za-z0-9 &_-]+?)(?=(?:\s+and\s+|\s*,|\s+department|\s+dept|\s+in\b|\s+joining|\s+email|\s+phone|$))/i);
    if (desigMatch && !['next', 'this', 'the', 'a', 'an', 'it', 'hr'].includes(desigMatch[1].trim().toLowerCase())) {
      slots.designation = desigMatch[1].trim();
    }

    // 4. Joining Date
    const joinMatch = text.match(/(?:joining\s*date(?:\s+is|\s*:)?|starts?(?:\s+on)?|starting(?:\s+on)?)\s+([A-Za-z0-9 -]+?)(?=(?:\s+and\s+|\s*,|\s+email|\s+phone|$))/i);
    if (joinMatch) {
      const parsed = resolveDate(joinMatch[1].trim());
      if (parsed && parsed.resolved && parsed.date) {
        slots.joiningDate = parsed.date;
      }
    } else {
      const parsedDate = resolveDate(text, { strict: true });
      if (parsedDate && parsedDate.resolved && parsedDate.date && !slots.joiningDate) {
        slots.joiningDate = parsedDate.date;
      }
    }

    // 5. Phone / Mobile Number
    const phoneMatch = text.match(/(?:phone|mobile|contact(?:\s+number)?)(?:\s+is|\s*:)?\s*(\+?91[\-\s]?\d{10}|[6-9]\d{9})/i);
    if (phoneMatch) {
      slots.phone = phoneMatch[1].replace(/[\s\-]/g, '');
    }

    // 6. Emergency Contact Name & Phone & Relationship
    const emgNameMatch = text.match(/(?:emergency\s*contact(?:\s*name)?(?:\s+is|\s*:)?)\s*([A-Za-z\s]+?)(?=(?:,|\s+phone|\s+number|\s+email|$))/i);
    if (emgNameMatch && !['none', 'na', 'null'].includes(emgNameMatch[1].trim().toLowerCase())) {
      slots.emergencyContactName = emgNameMatch[1].trim();
    }
    const emgPhoneMatch = text.match(/(?:emergency\s*(?:contact\s*)?(?:phone|number|mobile)(?:\s+is|\s*:)?)\s*(\+?91[\-\s]?\d{10}|[6-9]\d{9})/i);
    if (emgPhoneMatch) {
      slots.emergencyContactPhone = emgPhoneMatch[1].replace(/[\s\-]/g, '');
    }
    const emgRelMatch = text.match(/(?:emergency\s*(?:contact\s*)?relation(?:ship)?(?:\s+is|\s*:)?)\s*([A-Za-z]+)/i);
    if (emgRelMatch) {
      slots.emergencyContactRelationship = emgRelMatch[1].trim();
    }

    // 7. Statutory & KYC Details (PAN, Aadhaar, UAN, Nominee, PF)
    const panMatch = text.match(/(?:PAN(?:\s+number)?(?:\s+is|\s*:)?)\s*([A-Z]{5}[0-9]{4}[A-Z])/i);
    if (panMatch) {
      slots.panNumber = panMatch[1].toUpperCase();
    }
    const aadhaarMatch = text.match(/(?:aadhaar|aadhar)(?:\s+number)?(?:\s+is|\s*:)?\s*(\d{4}\s*\d{4}\s*\d{4}|\d{12})/i);
    if (aadhaarMatch) {
      slots.aadhaarNumber = aadhaarMatch[1].replace(/\s+/g, '');
    }
    const uanMatch = text.match(/(?:UAN(?:\s+number)?(?:\s+is|\s*:)?)\s*(\d{12})/i);
    if (uanMatch) {
      slots.uanNumber = uanMatch[1];
    }
    const nomineeMatch = text.match(/(?:nominee(?:\s+name)?(?:\s+is|\s*:)?)\s*([A-Za-z\s]+?)(?=(?:,|\s+relation|\s+phone|\s+dob|$))/i);
    if (nomineeMatch) {
      slots.nomineeName = nomineeMatch[1].trim();
    }
    const nomineeRelMatch = text.match(/(?:nominee\s*relation(?:ship)?(?:\s+is|\s*:)?)\s*([A-Za-z]+)/i);
    if (nomineeRelMatch) {
      slots.nomineeRelationship = nomineeRelMatch[1].trim();
    }
    const pfMatch = text.match(/(?:pf|provident\s*fund)\s*(?:is\s*)?(enabled|disabled|applicable|not\s*applicable|true|false|yes|no)/i);
    if (pfMatch) {
      const v = pfMatch[1].toLowerCase();
      slots.pfApplicable = !(v.includes('dis') || v.includes('not') || v === 'false' || v === 'no');
    }
  } catch (err) {
    console.warn('[extractOnboardingSlots] Warning parsing slots:', err.message);
  }

  return slots;
}

/**
 * Extract multiple employees from a batch onboarding command.
 * 
 * Supports formats like:
 * - "Onboard 3 employees: John Smith - Sales - Manager - john@co.com, Jane Doe - IT - Developer - jane@co.com"
 * - "Add employees: Name: John Smith, Dept: Sales, Role: Manager, Email: john@co.com | Name: Jane..."
 * - Natural numbered lists: "1. John Smith, Sales, Manager, john@co.com"
 * - JSON-like if LLM provides it
 * 
 * Returns array of slot objects or null if no multi-employee pattern detected.
 */
function extractBatchEmployees(text) {
  // Detect batch intent keywords
  const batchKeywords = /\b(onboard|add|create|hire)\s+(\d+)\s+employees?\b/i;
  const listKeywords = /\b(employees?|people|team members?|staff)\s*[:\-]\s*\n?(.+)/is;
  const hasMultiple = text.includes('\n') || text.includes('|') || /,\s*\d+\.\s/.test(text) || /\d\.\s+[A-Z]/.test(text);
  
  if (!batchKeywords.test(text) && !hasMultiple && !text.toLowerCase().includes('employees:') && !text.toLowerCase().includes('employees :')) {
    return null; // Not a batch command
  }

  const employees = [];
  const today = istDateOf();
  
  // Strategy 1: Numbered list "1. Name, Dept, Designation, Email" or "1. Name - Dept - Designation - Email"
  const numberedPattern = /(?:^|\n)\s*\d+[\.\)]\s*([A-Za-z][\w\s]+?)[\s,-]+([A-Za-z][\w\s]+?)[\s,-]+([A-Za-z][\w\s]+?)[\s,-]+([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gm;
  let match;
  while ((match = numberedPattern.exec(text)) !== null) {
    const nameParts = match[1].trim().split(/\s+/);
    employees.push({
      firstName: nameParts[0],
      lastName: nameParts.slice(1).join(' ') || '',
      name: match[1].trim(),
      department: match[2].trim(),
      designation: match[3].trim(),
      email: match[4].trim(),
      joiningDate: today
    });
  }
  if (employees.length > 0) return employees;

  // Strategy 2: Pipe or comma separated "Name | Dept | Designation | Email"
  const pipeLines = text.split(/\||;|\n/).map(l => l.trim()).filter(l => l.length > 5);
  for (const line of pipeLines) {
    const parts = line.split(/[\s,\-]+(?=[A-Z@])/).filter(p => p.trim());
    const emailInLine = line.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    if (parts.length >= 3 && emailInLine) {
      const allWords = parts[0].trim().split(/\s+/);
      employees.push({
        firstName: allWords[0],
        lastName: allWords.slice(1).join(' ') || '',
        name: parts[0].trim(),
        department: parts[1]?.trim() || '',
        designation: parts[2]?.trim() || '',
        email: emailInLine[1],
        joiningDate: today
      });
    }
  }
  if (employees.length > 0) return employees;

  // Strategy 3: Line-by-line "Name - Dept - Designation - Email, joining Date"
  const linePattern = /([A-Za-z][\w\s]{2,}?)\s*[-,]\s*([A-Za-z][\w\s]{2,}?)\s*[-,]\s*([A-Za-z][\w\s]{2,}?)\s*[-,]\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gm;
  while ((match = linePattern.exec(text)) !== null) {
    const nameParts = match[1].trim().split(/\s+/);
    employees.push({
      firstName: nameParts[0],
      lastName: nameParts.slice(1).join(' ') || '',
      name: match[1].trim(),
      department: match[2].trim(),
      designation: match[3].trim(),
      email: match[4].trim(),
      joiningDate: today
    });
  }
  if (employees.length > 0) return employees;

  return null; // Could not parse
}

class AiService {
  /**
   * Process a natural language command from the user.
   * 
   * @param {string} commandText - User prompt
   * @param {object} userContext - req.user ({ id, employee_id, organization_id, roles, permissions })
   * @param {number|null} conversationId - Optional conversation ID
   * @returns {Promise<object>} execution response
   */
  async processCommand(commandText, userContext, conversationId = null) {
    if (!commandText || !commandText.trim()) {
      return {
        success: false,
        status: 400,
        message: 'Please provide a command or question for the AI assistant.'
      };
    }

    // 1. Validate Authentication & Organization Context (Strict Tenant Boundary)
    if (!userContext || !userContext.organization_id) {
      return {
        success: false,
        status: 401,
        message: 'Authentication required with valid organization context.'
      };
    }

    const organizationId = userContext.organization_id;
    const userRole = (userContext.roles && userContext.roles[0]) || 'EMPLOYEE';

    // 2. Retrieve or create conversation for multi-turn tracking
    let conversation;
    try {
      conversation = await conversationService.getOrCreateConversation(
        organizationId,
        userContext.id,
        conversationId
      );
    } catch (convErr) {
      console.error('[AiService] Conversation error:', convErr);
      return {
        success: false,
        status: 403,
        message: 'Unable to access conversation in this organization.'
      };
    }

    const activeConversationId = conversation.id;

    // Check if conversation is archived
    if (conversation.status === 'archived') {
      return {
        success: false,
        status: 400,
        conversation_id: activeConversationId,
        message: 'This conversation is archived and cannot receive new commands. Please start a new conversation.'
      };
    }

    // Auto-update conversation title from first command if currently default
    if (conversation.title === 'Command Center Session' || conversation.title === 'New Conversation' || !conversation.title) {
      const autoTitle = conversationService.generateConversationTitle(commandText.trim());
      await conversationService.updateConversation(activeConversationId, organizationId, userContext.id, { title: autoTitle }).catch(() => {});
      conversation.title = autoTitle;
    }

    // Record incoming user message
    await conversationService.addMessage(activeConversationId, organizationId, 'user', commandText.trim());

    // 3. Check for Active Multi-Turn Workflow State (e.g. Onboarding Slot Filling)
    const workflowState = await conversationService.getWorkflowState(
      activeConversationId,
      organizationId,
      userContext.id
    );

    const provider = getProvider();
    const ctx = { conversationId: activeConversationId, organizationId, userContext, commandText };
    const history = await this._recentHistory(activeConversationId, organizationId, commandText);

    // 3a. A pending confirmation answered in chat ("yes", "go ahead", "no, cancel")
    if (workflowState && workflowState.confirmationId && workflowState.step === 'awaiting_confirmation') {
      if (understanding.isAffirmative(commandText) || understanding.isNegative(commandText)) {
        const confirmed = understanding.isAffirmative(commandText);
        const result = await this.handleConfirmation(workflowState.confirmationId, confirmed, userContext);
        const msg = result.message || result.reply || (result.success ? 'Done.' : 'That could not be completed.');
        await conversationService.addMessage(activeConversationId, organizationId, 'assistant', msg);
        return { ...result, message: msg, conversation_id: activeConversationId };
      }
    }

    // 3b. Stella offered to onboard someone it could not find ("Do you want me to onboard them?")
    if (workflowState && workflowState.workflow === 'offer_onboarding') {
      await conversationService.clearWorkflowState(activeConversationId, organizationId, userContext.id);
      if (understanding.isAffirmative(commandText)) {
        const slots = { ...(workflowState.slots || {}), ...extractOnboardingSlots(commandText, {}) };
        Object.assign(slots, await understanding.extractEmployeeDetails(provider, commandText, history));
        return this._onboardingStep(ctx, slots);
      }
      if (understanding.isNegative(commandText)) {
        return this._say(ctx, 'Okay, I will not onboard anyone.');
      }
    }

    // 3c. Onboarding in progress: every message with details is added to the new employee
    if (workflowState && workflowState.workflow === 'onboarding') {
      const lowerCmd = commandText.trim().toLowerCase();
      if (['cancel', 'abort', 'stop', 'quit', 'nevermind', 'never mind'].includes(lowerCmd) || understanding.isNegative(lowerCmd)) {
        if (workflowState.confirmationId) await cancelConfirmation(workflowState.confirmationId, userContext.id, organizationId);
        await conversationService.clearWorkflowState(activeConversationId, organizationId, userContext.id);
        return this._say(ctx, 'Onboarding cancelled. No employee was created.');
      }

      const current = workflowState.slots || {};
      const updated = extractOnboardingSlots(commandText.trim(), current);
      Object.assign(updated, await understanding.extractEmployeeDetails(provider, commandText.trim(), history));
      const gotNewDetails = JSON.stringify(updated) !== JSON.stringify(current);

      let switchedCommand = false;
      if (!gotNewDetails && provider) {
        // No onboarding details in this message: maybe the user moved on to something else.
        try {
          const quickParse = await provider.resolveIntent(commandText.trim(), userContext);
          const stayIntents = ['unknown', 'create_employee', 'onboard_employee', 'bulk_onboard_employees', 'get_employee', 'get_employee_details', 'stella_greeting'];
          if (quickParse && quickParse.intent && !stayIntents.includes(quickParse.intent)) switchedCommand = true;
        } catch (e) {}
      }

      if (switchedCommand) {
        if (workflowState.confirmationId) await cancelConfirmation(workflowState.confirmationId, userContext.id, organizationId);
        await conversationService.clearWorkflowState(activeConversationId, organizationId, userContext.id);
      } else {
        if (gotNewDetails && workflowState.confirmationId) {
          await cancelConfirmation(workflowState.confirmationId, userContext.id, organizationId);
        }
        return this._onboardingStep(ctx, updated);
      }
    }

    // 3d. Follow-ups ("yes onboard him", "and her leave balance?") become standalone commands
    const standalone = await understanding.rewriteFollowUp(provider, commandText.trim(), history);
    if (standalone) {
      console.log(`[AiService] Follow-up understood as: "${standalone.slice(0, 120)}"`);
      commandText = standalone;
      ctx.commandText = standalone;
    }

    // 4. Check AI Provider Configuration
    if (!provider) {
      return {
        success: false,
        status: 503,
        error: 'AI_PROVIDER_NOT_CONFIGURED',
        message: 'No AI provider is currently configured. Please configure an AI provider (e.g. set AI_PROVIDER=smart_nlu or GEMINI_API_KEY) in the backend environment.'
      };
    }

    // 5. Detect Intent and Parameters
    let parseResult;
    try {
      parseResult = await provider.resolveIntent(commandText.trim(), userContext);
    } catch (parseErr) {
      console.error('[AiService] Parse error:', parseErr);
      return {
        success: false,
        status: 500,
        message: "I couldn't process that command right now. Please try rephrasing your request."
      };
    }

    let { intent, params = {} } = parseResult || {};

    // Safety: a question must never trigger an action. If the model picked an action for
    // something phrased as a question, answer with the matching read-only view instead.
    const QUESTION_SAFE_ALTERNATIVE = {
      remind_missing_punch: 'get_missing_punch',
      approve_low_risk_leaves: 'get_leave_requests',
      check_in: 'get_my_attendance',
      check_out: 'get_my_attendance',
      apply_leave: 'get_my_leave_balance',
      cancel_my_leave: 'get_my_leave_requests',
      update_my_profile: 'get_my_profile',
      update_employee: 'get_employee_details',
      update_employee_salary: 'get_payroll_information',
      deactivate_employee: 'get_employee_details',
      create_employee: 'list_employees',
      bulk_onboard_employees: 'list_employees'
    };
    const isQuestion = /\?\s*$/.test(commandText.trim()) ||
      /^(who|what|which|when|where|why|how|is|are|am|did|does|do|has|have|had|was|were|any)\b/i.test(commandText.trim());
    const isPoliteRequest = /^(can|could|would|will)\s+(you|u|stella)\b|^please\b/i.test(commandText.trim());
    if (intent && QUESTION_SAFE_ALTERNATIVE[intent] && isQuestion && !isPoliteRequest) {
      console.warn(`[AiService] Question "${commandText.slice(0, 80)}" resolved to action ${intent}; answering read-only instead.`);
      intent = QUESTION_SAFE_ALTERNATIVE[intent];
    }

    if (!intent || intent === 'unknown') {
      const unkMsg = "I didn't understand that command. Try asking to view attendance, apply for leave, check salary, manage employees, or view your profile.";
      await conversationService.addMessage(activeConversationId, organizationId, 'assistant', unkMsg);
      return {
        success: false,
        status: 400,
        conversation_id: activeConversationId,
        message: unkMsg
      };
    }

    // 6. Tool Registry Verification (LLM Tool Hallucination Defense)
    if (!isToolRegistered(intent)) {
      const unregMsg = `Tool "${intent}" is not a registered AI command.`;
      return {
        success: false,
        status: 400,
        error: 'UNREGISTERED_TOOL',
        conversation_id: activeConversationId,
        message: unregMsg
      };
    }

    // 7. Prevent Parameter Injection / Tenant Overriding
    params.organization_id = organizationId;
    if (params.user_id && userRole === 'EMPLOYEE') {
      params.user_id = userContext.id;
    }

    // 8. Authorize Intent with Role & Permissions Layer (403 Defense)
    const authCheck = checkPermission(intent, userContext, params);
    if (!authCheck.authorized) {
      await logAiAction({
        organizationId,
        userId: userContext.id,
        userRole,
        originalCommand: commandText,
        intent,
        toolName: intent,
        status: 'denied',
        errorMessage: authCheck.reason
      });

      const deniedMsg = authCheck.reason || "You don't have permission to perform that action.";
      await conversationService.addMessage(activeConversationId, organizationId, 'assistant', deniedMsg);

      return {
        success: false,
        status: authCheck.status || 403,
        conversation_id: activeConversationId,
        message: deniedMsg
      };
    }

    // 9. Onboarding Interceptor for Admin Intent: Check Slot Completeness
    // 9a. BULK ONBOARDING — detect multiple employees first
    const ONBOARD_INTENTS = ['onboard_employee', 'create_employee', 'bulk_onboard_employees'];
    let batchEmployees = null;
    if (ONBOARD_INTENTS.includes(intent)) {
      const looksBulk = intent === 'bulk_onboard_employees' || params.employees?.length > 1 || extractBatchEmployees(commandText);
      if (looksBulk) {
        const llmList = await understanding.extractEmployees(provider, commandText);
        batchEmployees = (llmList.length > 1 ? llmList : null) ||
          (params.employees?.length > 1 ? params.employees : null) ||
          extractBatchEmployees(commandText);
        batchEmployees = (batchEmployees || []).map(e => {
          const name = e.name || `${e.firstName || ''} ${e.lastName || ''}`.trim();
          const [first, ...rest] = name.split(/\s+/);
          return { ...e, name, firstName: e.firstName || first, lastName: e.lastName ?? rest.join(' '), joiningDate: e.joiningDate || istDateOf() };
        });
      }
    }
    if (batchEmployees && batchEmployees.length > 0) {

      if (batchEmployees && batchEmployees.length > 1) {
        // Build preview summary for all employees
        const bulletList = batchEmployees.map((e, i) => {
          const name = e.name || `${e.firstName || ''} ${e.lastName || ''}`.trim() || `Employee ${i+1}`;
          return `${i+1}. ${name} — ${e.designation || '?'} @ ${e.department || '?'} — ${e.email || '?'}`;
        }).join('\n');

        const missingInfo = batchEmployees.filter(e => !e.email || !e.department || !e.designation || (!e.name && !e.firstName));
        if (missingInfo.length > 0) {
          const names = missingInfo.map((e, i) => e.name || e.firstName || `Employee #${i+1}`).join(', ');
          const incompleteMsg = `I detected ${batchEmployees.length} employees to onboard, but some entries have missing info (${names}). Please provide: Name, Department, Designation, and Email for each employee.\n\nFormat:\n1. Name - Department - Designation - email@company.com\n2. Name - Department - Designation - email@company.com`;
          await conversationService.addMessage(activeConversationId, organizationId, 'assistant', incompleteMsg);
          return { success: false, conversation_id: activeConversationId, message: incompleteMsg };
        }

        const pending = await createPendingConfirmation({
          organizationId,
          userId: userContext.id,
          intent: 'bulk_onboard_employees',
          toolName: 'bulk_onboard_employees',
          params: { employees: batchEmployees },
          promptMessage: `Confirm bulk onboarding of ${batchEmployees.length} employees`,
          entityLabel: `${batchEmployees.length} employees`,
          impactDescription: `This will create ${batchEmployees.length} user accounts, employee profiles, initialize leave balances, and generate onboarding checklists for each.`,
          originalCommand: commandText,
          summary: { employees: batchEmployees }
        });

        await conversationService.setWorkflowState(activeConversationId, organizationId, userContext.id, {
          workflow: 'bulk_onboarding',
          step: 'awaiting_confirmation',
          confirmationId: pending.confirmation_id,
          employees: batchEmployees
        });

        const assistantMsg = `I'll onboard **${batchEmployees.length} employees** for you. Here's the summary:\n\n${bulletList}\n\nPlease confirm to proceed with creating all ${batchEmployees.length} employee accounts.`;
        await conversationService.addMessage(activeConversationId, organizationId, 'assistant', assistantMsg);
        return {
          ...pending,
          conversation_id: activeConversationId,
          message: assistantMsg,
          summary: { employees: batchEmployees },
          isBulk: true,
          employeeCount: batchEmployees.length
        };
      }
    }

    // 9b. Check for active bulk onboarding workflow state
    if (workflowState && workflowState.workflow === 'bulk_onboarding') {
      // Already handled above in step 3 — but this catches any follow-up
      const lowerCmd = commandText.trim().toLowerCase();
      if (['cancel', 'abort', 'stop', 'quit'].includes(lowerCmd)) {
        await conversationService.clearWorkflowState(activeConversationId, organizationId, userContext.id);
        const msg = 'Bulk onboarding cancelled. No employees were created.';
        await conversationService.addMessage(activeConversationId, organizationId, 'assistant', msg);
        return { success: true, conversation_id: activeConversationId, message: msg };
      }
    }

    // 9c. Single employee onboarding: collect the details, then confirm
    if (intent === 'onboard_employee' || intent === 'create_employee') {
      const name = params.name || params.employee || '';
      let slots = {
        firstName: params.firstName || (name ? name.split(' ')[0] : ''),
        lastName: params.lastName || (name.includes(' ') ? name.split(' ').slice(1).join(' ') : ''),
        department: params.department || params.departmentName || null,
        designation: params.designation || params.designationName || null,
        joiningDate: params.joiningDate || (params.rawDateText ? resolveDate(params.rawDateText, { strict: true })?.date : null),
        email: params.email || null
      };
      slots = extractOnboardingSlots(commandText.trim(), slots);
      Object.assign(slots, await understanding.extractEmployeeDetails(provider, commandText.trim(), history));
      return this._onboardingStep(ctx, slots);
    }

    // 10. Entity & Date Resolution
    const resolvedData = {};

    // 10.1 Date Resolution (Strict Mode - Never Invent Dates)
    if (params.date || params.rawDateText || params.rawText || [
      'apply_leave', 'apply_my_leave', 'get_my_attendance', 'get_attendance', 
      'get_my_payslip', 'get_my_salary_slip', 'get_payroll_information', 
      'generate_payroll_report', 'get_joined_this_month', 'get_absent_today', 
      'get_department_attendance'
    ].includes(intent)) {
      const dateTextToResolve = params.date || params.rawDateText || params.rawText || commandText;
      resolvedData.dates = resolveDate(dateTextToResolve);
    }

    // 10.2 Employee Resolution (With Ambiguity Detection & Qualification)
    if (params.employee && !authCheck.selfScoped) {
      const empRes = await resolveEmployee(organizationId, params.employee, userContext);
      const isAdmin = (userContext.roles || []).some(r => ['SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN'].includes(r));
      if (!empRes.resolved && !empRes.isAmbiguous && isAdmin && ['get_employee', 'get_employee_details'].includes(intent)) {
        const who = String(params.employee).trim();
        const isEmail = /@/.test(who);
        const slots = isEmail ? { email: who } : { firstName: who.split(/\s+/)[0], lastName: who.split(/\s+/).slice(1).join(' ') };
        await conversationService.setWorkflowState(activeConversationId, organizationId, userContext.id, { workflow: 'offer_onboarding', slots });
        return this._say(ctx, `${empRes.reason} Do you want me to onboard ${isEmail ? 'them' : who} as a new employee? Reply "yes" and I will ask for the details.`);
      }
      if (!empRes.resolved) {
        const ambiguityMsg = empRes.reason;
        await conversationService.addMessage(activeConversationId, organizationId, 'assistant', ambiguityMsg);
        return {
          success: false,
          status: 400,
          conversation_id: activeConversationId,
          message: ambiguityMsg,
          isAmbiguous: empRes.isAmbiguous || false,
          candidates: empRes.matches || []
        };
      }
      resolvedData.targetEmployee = empRes.employee;
    }

    // 10.3 Department Resolution
    if (params.department) {
      const deptRes = await resolveDepartment(organizationId, params.department);
      if (!deptRes.resolved && intent !== 'create_department') {
        await conversationService.addMessage(activeConversationId, organizationId, 'assistant', deptRes.reason);
        return {
          success: false,
          status: 400,
          conversation_id: activeConversationId,
          message: deptRes.reason,
          isAmbiguous: deptRes.isAmbiguous || false,
          candidates: deptRes.matches || []
        };
      }
      resolvedData.department = deptRes.department;
    }

    // 10.3b Dual Department Resolution (Comparison Queries)
    if (params.department1) {
      const d1Res = await resolveDepartment(organizationId, params.department1);
      if (!d1Res.resolved) {
        await conversationService.addMessage(activeConversationId, organizationId, 'assistant', d1Res.reason);
        return {
          success: false,
          status: 400,
          conversation_id: activeConversationId,
          message: d1Res.reason,
          isAmbiguous: d1Res.isAmbiguous || false,
          candidates: d1Res.matches || []
        };
      }
      resolvedData.department1 = d1Res.department;
    }

    if (params.department2) {
      const d2Res = await resolveDepartment(organizationId, params.department2);
      if (!d2Res.resolved) {
        await conversationService.addMessage(activeConversationId, organizationId, 'assistant', d2Res.reason);
        return {
          success: false,
          status: 400,
          conversation_id: activeConversationId,
          message: d2Res.reason,
          isAmbiguous: d2Res.isAmbiguous || false,
          candidates: d2Res.matches || []
        };
      }
      resolvedData.department2 = d2Res.department;
    }

    // 10.3c Date Range Validation
    const effectiveStart = params.startDate || resolvedData.dates?.startDate;
    const effectiveEnd = params.endDate || resolvedData.dates?.endDate;
    if (effectiveStart && effectiveEnd) {
      const s = new Date(effectiveStart);
      const e = new Date(effectiveEnd);
      if (!isNaN(s.getTime()) && !isNaN(e.getTime()) && s > e) {
        const dateErrMsg = 'Invalid date range: start date must be before or equal to end date.';
        await conversationService.addMessage(activeConversationId, organizationId, 'assistant', dateErrMsg);
        return {
          success: false,
          status: 400,
          conversation_id: activeConversationId,
          message: dateErrMsg
        };
      }
    }

    // 10.4 Designation Resolution
    if (params.designation) {
      const desigRes = await resolveDesignation(organizationId, params.designation);
      if (desigRes.resolved) {
        resolvedData.designation = desigRes.designation;
      }
    }

    // 10.5 Leave Type Resolution
    if (params.leaveType || params.type) {
      const ltRes = await resolveLeaveType(organizationId, params.leaveType || params.type);
      if (ltRes.resolved) {
        resolvedData.leaveType = ltRes.leaveType;
      }
    }

    // 11. Dangerous Action Interceptor (Deactivate, Salary Update)
    if (authCheck.requiresConfirmation) {
      const emp = resolvedData.targetEmployee;
      let promptMessage = '';
      let impactDescription = '';
      let entityLabel = '';
      let summary = null;

      if (intent === 'deactivate_employee') {
        entityLabel = emp ? `${emp.first_name} ${emp.last_name} (${emp.employee_code})` : params.employee;
        impactDescription = 'Deactivating the employee will disable their account and revoke system access.';
        promptMessage = `I found ${entityLabel}. Deactivating the employee will disable their account. Do you want to continue?`;
        summary = {
          name: entityLabel,
          action: 'Deactivate Employee Account',
          impact: impactDescription
        };
      } else if (intent === 'approve_low_risk_leaves') {
        const lowRisk = (await briefingService.assessPendingLeaves(organizationId)).filter(l => l.risk === 'low');
        if (lowRisk.length === 0) {
          const noneMsg = 'There are no low-risk leave requests to approve right now. Anything still pending needs a manual review.';
          await conversationService.addMessage(activeConversationId, organizationId, 'assistant', noneMsg);
          return { success: true, conversation_id: activeConversationId, message: noneMsg };
        }
        entityLabel = `${lowRisk.length} low-risk leave request(s)`;
        impactDescription = `Approves leave for ${lowRisk.map(l => l.employee).join(', ')}.`;
        promptMessage = `I found ${entityLabel}: ${lowRisk.map(l => `${l.employee} (${l.days} day(s) from ${l.start_date})`).join(', ')}. Each is 2 days or less, has balance and no teammate already off. Approve all of them?`;
        summary = {
          name: entityLabel,
          action: 'Approve Low-Risk Leaves',
          impact: impactDescription
        };
      } else if (intent === 'remind_missing_punch') {
        const missing = await briefingService.employeesWithoutPunch(organizationId);
        if (missing.length === 0) {
          const noneMsg = 'Everyone has punched in or is on approved leave. No reminders needed.';
          await conversationService.addMessage(activeConversationId, organizationId, 'assistant', noneMsg);
          return { success: true, conversation_id: activeConversationId, message: noneMsg };
        }
        const names = missing.map(m => `${m.first_name} ${m.last_name || ''}`.trim());
        entityLabel = `${missing.length} employee(s)`;
        impactDescription = `Sends a punch-in reminder to ${names.slice(0, 10).join(', ')}${names.length > 10 ? ` and ${names.length - 10} more` : ''}.`;
        promptMessage = `${missing.length} employee(s) have not punched in today: ${names.slice(0, 10).join(', ')}${names.length > 10 ? ` and ${names.length - 10} more` : ''}. Send each of them a reminder?`;
        summary = { name: entityLabel, action: 'Send punch-in reminders', impact: impactDescription };
      } else if (intent === 'update_employee_salary') {
        entityLabel = emp ? `${emp.first_name} ${emp.last_name} (${emp.employee_code})` : 'Employee';
        impactDescription = `Modifies employee salary to ₹${params.newSalary || params.basicSalary}.`;
        promptMessage = `This will update compensation for ${entityLabel} to ₹${params.newSalary || params.basicSalary}. Do you want to continue?`;
        summary = {
          name: entityLabel,
          new_salary: params.newSalary || params.basicSalary,
          impact: impactDescription
        };
      }

      const pending = await createPendingConfirmation({
        organizationId,
        userId: userContext.id,
        intent,
        toolName: intent,
        params: {
          employeeId: emp?.id,
          employeeCode: emp?.employee_code,
          employeeName: emp ? `${emp.first_name} ${emp.last_name}` : null,
          ...params
        },
        promptMessage,
        entityLabel,
        impactDescription,
        originalCommand: commandText,
        summary
      });

      await logAiAction({
        organizationId,
        userId: userContext.id,
        userRole,
        originalCommand: commandText,
        intent,
        toolName: intent,
        targetId: emp?.id,
        targetEntity: entityLabel,
        status: 'pending_confirmation',
        confirmationStatus: 'pending'
      });

      // Persist pending confirmation to conversation workflow state so it can be restored on reload
      await conversationService.setWorkflowState(activeConversationId, organizationId, userContext.id, {
        workflow: 'confirmation',
        step: 'awaiting_confirmation',
        confirmationId: pending.confirmation_id,
        intent,
        details: pending.confirmation_details || summary
      });

      await conversationService.addMessage(activeConversationId, organizationId, 'assistant', promptMessage);

      return {
        ...pending,
        conversation_id: activeConversationId
      };
    }

    // 12. Execute Approved HRMS Tool
    let toolResult;
    try {
      toolResult = await this.executeTool(intent, organizationId, userContext, params, resolvedData);
    } catch (execErr) {
      console.error(`[AiService] Execution error for ${intent}:`, execErr);
      toolResult = {
        success: false,
        status: 500,
        message: `An unexpected error occurred while executing ${intent}: ${execErr.message}`
      };
    }

    // 13. Dual Audit Logging (ai_action_logs & audit_logs)
    await logAiAction({
      organizationId,
      userId: userContext.id,
      userRole,
      originalCommand: commandText,
      intent,
      toolName: intent,
      targetId: resolvedData.targetEmployee?.id || userContext.employee_id || null,
      targetEntity: resolvedData.targetEmployee ? `${resolvedData.targetEmployee.first_name} ${resolvedData.targetEmployee.last_name}` : null,
      status: toolResult.success ? 'success' : 'failed',
      confirmationStatus: 'none',
      result: toolResult,
      errorMessage: toolResult.success ? null : toolResult.message
    });

    if (toolResult.message) {
      await conversationService.addMessage(activeConversationId, organizationId, 'assistant', toolResult.message);
    }

    return {
      ...toolResult,
      conversation_id: activeConversationId
    };
  }

  /** Stella replies with a message (saved to the conversation). */
  async _say(ctx, message, extra = {}) {
    await conversationService.addMessage(ctx.conversationId, ctx.organizationId, 'assistant', message);
    return { success: true, conversation_id: ctx.conversationId, message, reply: message, ...extra };
  }

  /** The last few messages before the current one, oldest first. */
  async _recentHistory(conversationId, organizationId, currentText) {
    try {
      const [rows] = await db.query(
        'SELECT role, content FROM ai_messages WHERE conversation_id = ? AND organization_id = ? ORDER BY id DESC LIMIT 11',
        [conversationId, organizationId]
      );
      const list = rows.reverse();
      const last = list[list.length - 1];
      if (last && last.role === 'user' && String(last.content).trim() === String(currentText).trim()) list.pop();
      return list.slice(-10);
    } catch (e) {
      return [];
    }
  }

  /**
   * One step of single-employee onboarding: ask for whatever is still missing, or show the summary
   * and wait for confirmation (a "yes" in chat or the Confirm button).
   */
  async _onboardingStep(ctx, slots) {
    const { conversationId, organizationId, userContext, commandText } = ctx;
    const missing = [];
    if (!slots.firstName) missing.push('Full name');
    if (!slots.email) missing.push('Email');
    if (!slots.department) missing.push('Department');
    if (!slots.designation) missing.push('Designation');
    if (!slots.joiningDate) missing.push('Joining date');
    const empName = `${slots.firstName || ''} ${slots.lastName || ''}`.trim();

    if (missing.length > 0) {
      await conversationService.setWorkflowState(conversationId, organizationId, userContext.id, {
        workflow: 'onboarding', step: 'collecting_slots', slots
      });
      const known = [
        empName && `Name: ${empName}`, slots.email && `Email: ${slots.email}`, slots.phone && `Phone: ${slots.phone}`,
        slots.department && `Department: ${slots.department}`, slots.designation && `Designation: ${slots.designation}`,
        slots.joiningDate && `Joining date: ${slots.joiningDate}`
      ].filter(Boolean);
      const msg = `${known.length ? `Got it so far:\n${known.map(k => `- ${k}`).join('\n')}\n\n` : ''}To onboard ${empName || 'the new employee'} I still need:\n${missing.map((m, i) => `${i + 1}. ${m}`).join('\n')}\n\nYou can send them all in one message, e.g. "Rahul Sharma, rahul@company.com, Sales Executive in Sales, joining Monday". Say "cancel" to stop.`;
      return this._say(ctx, msg, { step: 'collecting_slots', missing_slots: missing, slots });
    }

    const lines = [
      `- Name: ${empName}`, `- Email: ${slots.email}`, slots.phone && `- Phone: ${slots.phone}`,
      `- Department: ${slots.department}`, `- Designation: ${slots.designation}`, `- Joining date: ${slots.joiningDate}`
    ].filter(Boolean).join('\n');
    const summary = {
      name: empName, department: slots.department, designation: slots.designation,
      joining_date: slots.joiningDate, email: slots.email, phone: slots.phone || null,
      employee_code_preview: 'Generated automatically',
      default_password_notice: 'A temporary password is emailed; the employee sets their own at first sign-in',
      checklist: ['Create user account', 'Create employee profile', `Assign department (${slots.department})`,
        `Assign designation (${slots.designation})`, 'Initialize leave balance', 'Generate onboarding checklist', 'Send welcome email']
    };
    const pending = await createPendingConfirmation({
      organizationId, userId: userContext.id, intent: 'onboard_employee', toolName: 'onboard_employee', params: slots,
      promptMessage: `Please confirm to create this employee:\n${lines}`, entityLabel: empName,
      impactDescription: 'Creates the user account and employee profile, assigns department and designation, sets up leave balances and the onboarding checklist, and emails the login details.',
      originalCommand: commandText, summary
    });
    await conversationService.setWorkflowState(conversationId, organizationId, userContext.id, {
      workflow: 'onboarding', step: 'awaiting_confirmation', confirmationId: pending.confirmation_id, slots
    });
    const msg = `Here is the onboarding summary:\n${lines}\n\nShall I create this employee? Reply "yes" (or press Confirm). You can also correct anything, e.g. "designation is Team Lead".`;
    await conversationService.addMessage(conversationId, organizationId, 'assistant', msg);
    return { ...pending, conversation_id: conversationId, message: msg, reply: msg, summary };
  }

  /**
   * Route intent to the appropriate tool function.
   */
  async executeTool(intent, organizationId, userContext, params, resolvedData) {
    switch (intent) {
      // ── General / Greetings ──
      case 'stella_greeting': {
        const isAdmin = ['SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN'].some(r => userContext.roles?.includes(r));
        const adminOptions = isAdmin ? '\n- 👥 View employees, absent lists, and department reports\n- 🚀 Onboard new employees\n- ✅ Approve all low-risk leaves in one go\n- 🔔 Remind everyone who has not punched in' : '';
        return {
          success: true,
          message: `Hello! I'm Stella, your HRMS AI Assistant. 🌟\n\nI can help you with:\n- ☀️ Your daily briefing: ask \"what should I do today?\"\n- 📅 Checking your attendance & clocking in/out\n- 🌴 Checking leave balances & applying for leave\n- 💰 Viewing payslip details\n- 👤 Viewing your profile${adminOptions}\n\nHow can I help you today?`
        };
      }

      // ── Employee Self Tools ──
      case 'get_my_profile':
        return await employeeTools.getMyProfile(organizationId, userContext);

      case 'update_my_profile':
        return await employeeTools.updateMyProfile(organizationId, userContext, params);

      case 'get_my_attendance':
        return await attendanceTools.getMyAttendance(organizationId, userContext, resolvedData.dates);

      case 'check_in':
        return await attendanceTools.checkIn(organizationId, userContext);

      case 'check_out':
        return await attendanceTools.checkOut(organizationId, userContext);

      case 'get_my_leave_balance':
        return await leaveTools.getMyLeaveBalance(organizationId, userContext);

      case 'get_my_leave_requests':
        return await leaveTools.getMyLeaveRequests(organizationId, userContext);

      case 'apply_leave':
      case 'apply_my_leave':
        return await leaveTools.applyMyLeave(
          organizationId,
          userContext,
          resolvedData.dates,
          params.reason,
          resolvedData.leaveType
        );

      case 'cancel_my_leave':
        return await leaveTools.cancelMyLeave(organizationId, userContext);

      case 'get_my_payslip':
      case 'get_my_salary_slip':
        return await payrollTools.getMySalarySlip(organizationId, userContext, resolvedData.dates);

      case 'get_my_documents':
        return await documentTools.getMyDocuments(organizationId, userContext);

      case 'get_my_onboarding_status':
        return await onboardingTools.getMyOnboardingStatus(organizationId, userContext);

      case 'bulk_onboard_employees':
      case 'onboard_employees': {
        const employees = params.employees || [];
        return await onboardingTools.executeBulkOnboardWorkflow(organizationId, employees, userContext);
      }

      case 'get_my_tasks':
        return await taskTools.getMyTasks(organizationId, userContext);

      // ── Admin Tools ──
      case 'get_employee':
      case 'get_employee_details':
        return await employeeTools.getEmployeeDetails(organizationId, resolvedData.targetEmployee);

      case 'list_employees':
        return await employeeTools.listEmployees(organizationId, params);

      case 'create_employee':
      case 'onboard_employee':
        return await onboardingTools.executeOnboardWorkflow(organizationId, params, userContext);

      case 'update_employee': {
        const updateFields = {};
        if (resolvedData.designation) {
          updateFields.designation_id = resolvedData.designation.id;
          updateFields.designation_name = resolvedData.designation.name;
        } else if (params.designation) {
          updateFields.designation_name = params.designation;
        }
        if (resolvedData.department) {
          updateFields.department_id = resolvedData.department.id;
          updateFields.department_name = resolvedData.department.name;
        }
        if (params.phone) updateFields.phone = params.phone;

        return await employeeTools.updateEmployee(organizationId, resolvedData.targetEmployee, updateFields);
      }

      case 'get_attendance':
        return await attendanceTools.getAttendance(organizationId, params, resolvedData);

      case 'get_absent_today': {
        const targetDate = resolvedData.dates?.date || params.date || null;
        return await attendanceTools.getAbsentToday(organizationId, targetDate);
      }

      case 'get_department_attendance':
        return await attendanceTools.getDepartmentAttendance(
          organizationId,
          resolvedData.department,
          resolvedData.dates?.date
        );

      case 'get_leave_requests':
        return await leaveTools.getLeaveRequests(organizationId, params, userContext, resolvedData);

      case 'approve_leave':
        return await leaveTools.approveLeave(organizationId, resolvedData.targetEmployee, userContext);

      case 'reject_leave':
        return await leaveTools.rejectLeave(organizationId, resolvedData.targetEmployee, userContext);

      case 'get_payroll_information':
      case 'generate_payroll_report':
        return await payrollTools.generatePayrollReport(organizationId, resolvedData.dates);

      case 'assign_employee_department':
        return await departmentTools.assignEmployeeDepartment(
          organizationId,
          resolvedData.targetEmployee,
          resolvedData.department
        );

      case 'create_department':
        return await departmentTools.createDepartment(organizationId, params.departmentName);

      case 'get_missing_documents':
        return await documentTools.getMissingDocuments(organizationId);

      case 'get_joined_this_month':
        return await employeeTools.getJoinedThisMonth(organizationId, resolvedData.dates);

      case 'get_employees_by_department':
        return await employeeTools.getEmployeesByDepartment(organizationId, resolvedData.department);

      // ── Analytics Tools (Phase 3B) ──
      case 'compare_department_attendance':
        return await analyticsTools.compareDepartmentAttendance(organizationId, params, resolvedData);

      case 'get_absenteeism_rate':
        return await analyticsTools.getAbsenteeismRate(organizationId, params, resolvedData);

      case 'get_leave_utilization':
        return await analyticsTools.getLeaveUtilization(organizationId, params, resolvedData);

      case 'get_employee_tenure':
        return await analyticsTools.getEmployeeTenure(organizationId, params, resolvedData);

      case 'get_employees_joined_range':
        return await analyticsTools.getEmployeesJoinedRange(organizationId, params, resolvedData);

      case 'get_consecutive_absences':
        return await analyticsTools.getConsecutiveAbsences(organizationId, params, resolvedData);

      case 'get_department_headcount':
        return await analyticsTools.getDepartmentHeadcount(organizationId, params, resolvedData);

      case 'get_attendance_trends':
        return await analyticsTools.getAttendanceTrends(organizationId, params, resolvedData);

      case 'get_leave_trends':
        return await analyticsTools.getLeaveTrends(organizationId, params, resolvedData);

      case 'get_insights':
        return await insightTools.getInsights(organizationId, userContext, params);

      // ── Productivity: Daily Briefing, bulk actions, sales leads ──
      case 'get_daily_briefing': {
        const briefing = await briefingService.getBriefing(userContext);
        return {
          success: true,
          message: briefingService.briefingToText(briefing),
          data: { type: 'briefing', ...briefing }
        };
      }

      case 'approve_low_risk_leaves':
      case 'remind_missing_punch':
        return await briefingService.runAction(userContext, intent);

      case 'get_my_today_status': return await workplaceTools.getMyTodayStatus(organizationId, userContext);
      case 'get_holidays': return await workplaceTools.getHolidays(organizationId);
      case 'get_announcements': return await workplaceTools.getAnnouncements(organizationId);
      case 'get_my_manager': return await workplaceTools.getMyManager(organizationId, userContext);
      case 'get_my_expenses': return await workplaceTools.getMyExpenses(organizationId, userContext);
      case 'salary_privacy': return workplaceTools.salaryPrivacy();
      case 'get_pending_expenses': return await workplaceTools.getPendingExpenses(organizationId);
      case 'get_job_openings': return await workplaceTools.getJobOpenings(organizationId);
      case 'get_job_applications': return await workplaceTools.getJobApplications(organizationId);
      case 'get_on_leave_today': return await workplaceTools.getOnLeaveToday(organizationId);
      case 'get_headcount': return await workplaceTools.getHeadcount(organizationId);
      case 'get_today_attendance_summary': return await workplaceTools.getTodayAttendanceSummary(organizationId);

      case 'get_missing_punch': {
        const missing = await briefingService.employeesWithoutPunch(organizationId);
        if (missing.length === 0) {
          return { success: true, message: 'Everyone has punched in today or is on approved leave.', data: [] };
        }
        const lines = missing.slice(0, 25).map(m => `• **${`${m.first_name} ${m.last_name || ''}`.trim()}**${m.employee_code ? ` (${m.employee_code})` : ''}`);
        return {
          success: true,
          message: `**${missing.length}** employee(s) have not punched in today (people on approved leave are excluded):\n${lines.join('\n')}${missing.length > 25 ? `\n…and ${missing.length - 25} more.` : ''}\n\nSay "remind everyone who has not punched in" and I will send them a reminder after you confirm.`,
          data: missing
        };
      }

      case 'get_demo_requests': {
        const { canManageLeads } = require('../../controllers/leadController');
        if (!(await canManageLeads(userContext))) {
          return { success: false, status: 403, message: 'Demo requests are only visible to the JMK sales team.' };
        }
        const [leads] = await db.query(
          "SELECT full_name, company_name, segment, team_size, ai_score, ai_priority, ai_next_action FROM demo_requests WHERE status IN ('new', 'contacted') ORDER BY ai_score DESC, created_at DESC LIMIT 8"
        );
        if (leads.length === 0) {
          return { success: true, message: 'No open demo requests right now. New website requests will appear here, already scored.' };
        }
        const icon = { hot: '🔥', warm: '🟠', cold: '🔵' };
        const lines = leads.map((l, i) =>
          `${i + 1}. ${icon[l.ai_priority] || ''} ${l.company_name || l.full_name} (${l.segment === 'individual' ? 'Individual' : l.team_size || 'Business'}), score ${l.ai_score}. Next: ${l.ai_next_action}`
        );
        return {
          success: true,
          message: `Here are your open demo requests, best first:\n\n${lines.join('\n')}\n\nOpen Leads in the sidebar to see drafted replies.`,
          data: leads
        };
      }

      default:
        return {
          success: false,
          status: 400,
          error: 'UNREGISTERED_TOOL',
          message: `Tool for intent "${intent}" is not yet implemented.`
        };
    }
  }


  /**
   * Confirm or cancel a dangerous action token.
   * 
   * @param {string} confirmationId
   * @param {boolean} confirmed
   * @param {object} userContext
   * @returns {Promise<object>}
   */
  async handleConfirmation(confirmationId, confirmed, userContext) {
    if (!userContext || !userContext.organization_id) {
      return { success: false, status: 401, message: 'Authentication required with valid organization context.' };
    }

    const organizationId = userContext.organization_id;
    const userRole = (userContext.roles && userContext.roles[0]) || 'EMPLOYEE';

    if (!confirmed) {
      await cancelConfirmation(confirmationId, userContext.id, organizationId);

      // Clear any pending workflow state in conversation
      await db.query(
        "UPDATE ai_conversations SET workflow_state = NULL WHERE organization_id = ? AND user_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(workflow_state, '$.confirmationId')) = ?",
        [organizationId, userContext.id, confirmationId]
      );

      await logAiAction({
        organizationId,
        userId: userContext.id,
        userRole,
        originalCommand: 'Cancel confirmation',
        intent: 'cancel_action',
        toolName: 'cancelConfirmation',
        status: 'success',
        confirmationStatus: 'cancelled'
      });

      return {
        success: true,
        message: 'Action cancelled. No changes were made to HRMS records.'
      };
    }

    const validation = await consumeConfirmation(confirmationId, userContext.id, organizationId);
    if (!validation.valid) {
      return {
        success: false,
        status: 400,
        message: validation.reason
      };
    }

    const rec = validation.confirmation;

    // Execute target dangerous action
    let result;
    try {
      if (rec.intent === 'deactivate_employee') {
        result = await employeeTools.deactivateEmployee(
          organizationId,
          { id: rec.params.employeeId, employee_code: rec.params.employeeCode, first_name: rec.params.employeeName?.split(' ')[0] || 'Employee', last_name: '' },
          userContext.id
        );
      } else if (rec.intent === 'update_employee_salary') {
        result = await payrollTools.updateEmployeeSalary(
          organizationId,
          { id: rec.params.employeeId, employee_code: rec.params.employeeCode, first_name: rec.params.employeeName?.split(' ')[0] || 'Employee', last_name: '' },
          rec.params
        );
      } else if (rec.intent === 'onboard_employee' || rec.intent === 'create_employee') {
        result = await onboardingTools.executeOnboardWorkflow(organizationId, rec.params, userContext);

      } else if (rec.intent === 'approve_low_risk_leaves') {
        result = await briefingService.runAction(userContext, 'approve_low_risk_leaves');

      } else if (rec.intent === 'remind_missing_punch') {
        result = await briefingService.runAction(userContext, 'remind_missing_punch');

      } else if (rec.intent === 'bulk_onboard_employees') {
        const employees = rec.params.employees || [];
        result = await onboardingTools.executeBulkOnboardWorkflow(organizationId, employees, userContext);

      } else {
        result = { success: false, status: 400, message: `Unsupported confirmed action: ${rec.intent}` };
      }

      // Clear workflow state once confirmed action finishes
      await db.query(
        "UPDATE ai_conversations SET workflow_state = NULL WHERE organization_id = ? AND user_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(workflow_state, '$.confirmationId')) = ?",
        [organizationId, userContext.id, confirmationId]
      );
    } catch (err) {
      result = { success: false, status: 500, message: `Action failed: ${err.message}` };
    }

    await logAiAction({
      organizationId,
      userId: userContext.id,
      userRole,
      originalCommand: rec.originalCommand,
      intent: rec.intent,
      toolName: rec.toolName,
      targetId: rec.params.employeeId || result?.data?.employee_id || null,
      targetEntity: rec.entityLabel,
      status: result.success ? 'success' : 'failed',
      confirmationStatus: 'confirmed',
      result
    });

    return result;
  }

  /**
   * Alias for handleConfirmation
   */
  async confirmAction(confirmationId, confirmed, userContext) {
    return this.handleConfirmation(confirmationId, confirmed, userContext);
  }

  /**
   * Return role-aware command suggestions for the UI.
   */
  getSuggestions(userContext) {
    const isAdmin = userContext.roles && userContext.roles.some(r => ['SUPER_ADMIN', 'ORG_ADMIN', 'HR_ADMIN'].includes(r));

    if (isAdmin) {
      return [
        "What should I do today?",
        "Approve low-risk leaves",
        "Remind employees who haven't punched in",
        "Onboard Rahul as Junior Associate in IT",
        "Onboard 3 employees: 1. John Smith - Sales - Manager - john@co.com  2. Jane Doe - IT - Developer - jane@co.com  3. Raj Kumar - Finance - Analyst - raj@co.com",
        "Show employees who were absent yesterday",
        "Show employees absent today",
        "Show employees on leave today",
        "List all employees",
        "Update Rahul's designation",
        "Show attendance for the IT department",
        "Generate this month's payroll report",
        "Deactivate employee EMP102"
      ];
    }

    return [
      "What should I do today?",
      "How many leaves do I have?",
      "Apply leave for Friday",
      "Show my attendance this month",
      "Show my payslip",
      "Show my leave requests",
      "What's my onboarding status?",
      "Update my phone number",
      "Show my profile"
    ];
  }
}

module.exports = new AiService();
