/**
 * AI Provider Factory
 * 
 * Instantiates the appropriate NLU/LLM provider based on environment variables.
 * If no provider is configured, returns null so the system responds with a clear configuration error.
 */

const SmartNluProvider = require('./providers/smartNluProvider');
const GeminiProvider = require('./providers/geminiProvider');
const OpenAiProvider = require('./providers/openAiProvider');
const GroqProvider = require('./providers/groqProvider');

// Commands that change records and carry details (names, amounts, dates) are worth the LLM's better
// extraction; everything else the local rules recognise is answered locally: instant, free, and it keeps
// working when the LLM is rate limited (Groq's free tier allows only a few requests a minute).
const LLM_PREFERRED_INTENTS = new Set([
  'create_employee',
  'onboard_employee',
  'bulk_onboard_employees',
  'update_employee',
  'update_employee_salary',
  'assign_employee_department',
  'deactivate_employee',
  'update_my_profile',
  'apply_leave'
]);

class ResilientProviderWrapper {
  constructor(primaryProvider, fallbackProvider) {
    this.primaryProvider = primaryProvider;
    this.fallbackProvider = fallbackProvider;
  }

  async resolveIntent(text, context) {
    // Productivity commands (briefing, bulk approvals, reminders, leads) have exact,
    // well-known phrasings: resolve them locally first, which is instant, free and
    // works even when the LLM provider is slow or down.
    let local = null;
    if (this.fallbackProvider) {
      try {
        local = await this.fallbackProvider.resolveIntent(text, context);
        if (local && local.intent && local.intent !== 'unknown' && !LLM_PREFERRED_INTENTS.has(local.intent)) {
          return local;
        }
      } catch {
        local = null;
      }
    }

    if (this.primaryProvider) {
      try {
        const result = await this.primaryProvider.resolveIntent(text, context);
        if (result && result.intent && result.intent !== 'unknown') {
          return result;
        }
      } catch (err) {
        console.warn('[AiProvider] Primary provider unavailable, using local understanding:', String(err.message).slice(0, 160));
      }
    }
    return local || { intent: 'unknown', params: {}, confidence: 0 };
  }

  async completeJson(systemPrompt, userContent, options) {
    if (this.primaryProvider && typeof this.primaryProvider.completeJson === 'function') {
      return this.primaryProvider.completeJson(systemPrompt, userContent, options);
    }
    return null;
  }

  async parseCommand(text, context) {
    return this.resolveIntent(text, context);
  }

  async generateResponse(toolResult, context) {
    if (this.primaryProvider && typeof this.primaryProvider.generateResponse === 'function') {
      return this.primaryProvider.generateResponse(toolResult, context);
    }
    return toolResult?.message || (toolResult?.success ? 'Completed successfully.' : 'Failed.');
  }
}

const customProviders = {};

function registerProvider(name, provider) {
  if (name && provider) {
    customProviders[name.toLowerCase()] = provider;
  }
}

function getProvider() {
  const providerType = (process.env.AI_PROVIDER || '').trim().toLowerCase();

  // Custom registered provider (e.g. testing)
  if (customProviders[providerType]) {
    return customProviders[providerType];
  }

  // Explicit provider selection
  if (providerType === 'groq' && process.env.GROQ_API_KEY) {
    const groq = new GroqProvider(process.env.GROQ_API_KEY, process.env.GROQ_MODEL || 'llama-3.3-70b-versatile');
    return new ResilientProviderWrapper(groq, new SmartNluProvider());
  }

  if (providerType === 'gemini' && process.env.GEMINI_API_KEY) {
    const gemini = new GeminiProvider(process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL || 'gemini-1.5-flash');
    return new ResilientProviderWrapper(gemini, new SmartNluProvider());
  }

  if (providerType === 'openai' && process.env.OPENAI_API_KEY) {
    const openai = new OpenAiProvider(process.env.OPENAI_API_KEY, process.env.OPENAI_MODEL || 'gpt-4o-mini');
    return new ResilientProviderWrapper(openai, new SmartNluProvider());
  }

  if (providerType === 'smart_nlu' || providerType === 'local') {
    return new SmartNluProvider();
  }

  // Automatic detection based on available API keys (Groq prioritized for speed)
  if (process.env.GROQ_API_KEY) {
    const groq = new GroqProvider(process.env.GROQ_API_KEY, process.env.GROQ_MODEL || 'llama-3.3-70b-versatile');
    return new ResilientProviderWrapper(groq, new SmartNluProvider());
  }

  if (process.env.GEMINI_API_KEY) {
    const gemini = new GeminiProvider(process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL || 'gemini-1.5-flash');
    return new ResilientProviderWrapper(gemini, new SmartNluProvider());
  }

  if (process.env.OPENAI_API_KEY) {
    const openai = new OpenAiProvider(process.env.OPENAI_API_KEY, process.env.OPENAI_MODEL || 'gpt-4o-mini');
    return new ResilientProviderWrapper(openai, new SmartNluProvider());
  }

  // Default to built-in SmartNluProvider so Stella AI is always available
  return new SmartNluProvider();
}

module.exports = {
  getProvider,
  registerProvider
};
