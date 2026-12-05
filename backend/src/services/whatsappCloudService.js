/**
 * Sign-in codes over WhatsApp using Meta's official WhatsApp Business Cloud API (no DLT needed).
 *
 *   WHATSAPP_CLOUD_TOKEN       permanent System User access token
 *   WHATSAPP_CLOUD_PHONE_ID    "Phone number ID" from the WhatsApp > API Setup page (not the phone number)
 *   WHATSAPP_OTP_TEMPLATE      name of the approved template of category "Authentication" (Copy code button)
 *   WHATSAPP_OTP_LANGUAGE      the template's language code, default "en" (use "en_US" if you picked English (US))
 *   WHATSAPP_CLOUD_API_VERSION Graph API version, default v23.0
 */
const API_VERSION = () => process.env.WHATSAPP_CLOUD_API_VERSION || 'v23.0';

function isConfigured() {
  return Boolean(process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_CLOUD_PHONE_ID && process.env.WHATSAPP_OTP_TEMPLATE);
}

/**
 * @param mobile digits with country code, e.g. 919876543210
 * @returns true when Meta accepted the message
 */
async function sendOtp(mobile, code) {
  if (!isConfigured() || !mobile) return false;
  const url = `https://graph.facebook.com/${API_VERSION()}/${encodeURIComponent(process.env.WHATSAPP_CLOUD_PHONE_ID)}/messages`;
  const body = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: mobile,
    type: 'template',
    template: {
      name: process.env.WHATSAPP_OTP_TEMPLATE,
      language: { code: process.env.WHATSAPP_OTP_LANGUAGE || 'en' },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        // Authentication templates carry the code again in the "Copy code" button.
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }
      ]
    }
  };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000)
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.messages && data.messages[0] && data.messages[0].id) return true;
    const e = data.error || {};
    // Never log the phone number or the code.
    console.warn(`[WhatsApp Cloud] code not sent: HTTP ${res.status} ${e.code || ''} ${e.message || ''}`.trim());
    return false;
  } catch (err) {
    console.warn('[WhatsApp Cloud] code not sent:', err.message);
    return false;
  }
}

module.exports = { isConfigured, sendOtp };
