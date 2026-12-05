/**
 * Transactional SMS (sign-in codes). One provider, chosen with SMS_PROVIDER:
 *   msg91    MSG91_AUTH_KEY, MSG91_TEMPLATE_ID (DLT-approved OTP template; variable name MSG91_OTP_VAR, default "otp")
 *   fast2sms FAST2SMS_API_KEY (route "otp")
 *   twilio   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
 * Indian numbers need a DLT-registered sender/template with MSG91 or Fast2SMS.
 */
const PROVIDER = (process.env.SMS_PROVIDER || '').toLowerCase();

function isConfigured() {
  if (PROVIDER === 'msg91') return Boolean(process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID);
  if (PROVIDER === 'fast2sms') return Boolean(process.env.FAST2SMS_API_KEY);
  if (PROVIDER === 'twilio') return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
  return false;
}

async function post(url, options) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`SMS provider replied HTTP ${res.status}: ${text.slice(0, 200)}`);
  return text;
}

/** @param mobile digits with country code, e.g. 919876543210 */
async function sendOtp(mobile, code) {
  if (!isConfigured()) return false;
  try {
    if (PROVIDER === 'msg91') {
      await post('https://control.msg91.com/api/v5/flow', {
        method: 'POST',
        headers: { authkey: process.env.MSG91_AUTH_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          template_id: process.env.MSG91_TEMPLATE_ID,
          short_url: '0',
          recipients: [{ mobiles: mobile, [process.env.MSG91_OTP_VAR || 'otp']: code }]
        })
      });
    } else if (PROVIDER === 'fast2sms') {
      await post('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: { authorization: process.env.FAST2SMS_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ route: 'otp', variables_values: code, numbers: mobile.slice(-10) })
      });
    } else if (PROVIDER === 'twilio') {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      await post(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({ To: `+${mobile}`, From: process.env.TWILIO_FROM, Body: `${code} is your JMK HRMS sign-in code. It expires in 5 minutes.` })
      });
    }
    return true;
  } catch (err) {
    console.warn(`[SMS] ${PROVIDER} send failed:`, err.message);
    return false;
  }
}

module.exports = { isConfigured, sendOtp };
