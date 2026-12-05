const db = require('../config/db');
const notificationService = require('./notificationService');

/**
 * Field staff tracking (location + phone battery) for employees who work outside the office.
 *
 * Privacy rules enforced here:
 *  - HR turns tracking on per employee (employees.location_tracking).
 *  - The employee accepts once in the app (employees.location_consent_at).
 *  - Pings are stored only while the employee is punched in (on duty).
 *  - History older than RETENTION_DAYS is deleted.
 */
const RETENTION_DAYS = Number(process.env.LOCATION_RETENTION_DAYS) || 90;
const LOW_BATTERY = 15;
const MAX_BATCH = 50;

const { istDateString: istDate } = require('../utils/istTime');

/** Is the employee currently punched in (an open session today)? */
async function isOnDuty(employeeId) {
  const [[rec]] = await db.query(
    'SELECT check_in_time, check_out_time, sessions FROM attendance_records WHERE employee_id = ? AND date = ? LIMIT 1',
    [employeeId, istDate()]
  );
  if (!rec || !rec.check_in_time) return false;
  let sessions = rec.sessions;
  if (typeof sessions === 'string') { try { sessions = JSON.parse(sessions); } catch { sessions = null; } }
  if (Array.isArray(sessions) && sessions.length) return !sessions[sessions.length - 1].out;
  return !rec.check_out_time;
}

async function getStatus(employeeId) {
  const [[emp]] = await db.query('SELECT location_tracking, location_consent_at FROM employees WHERE id = ?', [employeeId]);
  const onDuty = await isOnDuty(employeeId);
  const enabled = Boolean(emp?.location_tracking);
  const consented = Boolean(emp?.location_consent_at);
  return { tracking_enabled: enabled, consent_given: consented, on_duty: onDuty, should_track: enabled && consented && onDuty };
}

async function setConsent(employeeId, accepted) {
  await db.query('UPDATE employees SET location_consent_at = ? WHERE id = ?', [accepted ? new Date() : null, employeeId]);
  return getStatus(employeeId);
}

const num = (v, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

/** Store a batch of pings from the employee's phone. */
async function recordPings(organizationId, employeeId, pings) {
  const status = await getStatus(employeeId);
  if (!status.should_track) return { stored: 0, status };

  const rows = [];
  const now = Date.now();
  for (const p of (Array.isArray(pings) ? pings : []).slice(0, MAX_BATCH)) {
    const lat = num(p.latitude ?? p.lat, -90, 90);
    const lng = num(p.longitude ?? p.lng, -180, 180);
    if (lat === null || lng === null) continue;
    let at = p.recorded_at ? new Date(p.recorded_at) : new Date();
    // Ignore timestamps from the future or more than 12 hours old (phone clock problems / stale queue).
    if (Number.isNaN(at.getTime()) || at.getTime() > now + 5 * 60000 || at.getTime() < now - 12 * 3600000) at = new Date();
    const battery = num(p.battery_level, 0, 100);
    rows.push([organizationId, employeeId, lat, lng, num(p.accuracy, 0, 100000), num(p.speed, 0, 200),
      battery === null ? null : Math.round(battery), p.is_charging === undefined ? null : (p.is_charging ? 1 : 0), at]);
  }
  if (!rows.length) return { stored: 0, status };

  await db.query(
    `INSERT INTO employee_location_pings
       (organization_id, employee_id, latitude, longitude, accuracy_m, speed_mps, battery_level, is_charging, recorded_at)
     VALUES ?`,
    [rows]
  );

  // Low battery alert to HR, at most once per employee per day.
  const latest = rows[rows.length - 1];
  if (latest[6] !== null && latest[6] <= LOW_BATTERY && !latest[7]) {
    const [[already]] = await db.query(
      "SELECT id FROM notifications WHERE organization_id = ? AND type = 'field_battery' AND action_url = ? AND created_at >= CONVERT_TZ(DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')), '+05:30', '+00:00') LIMIT 1",
      [organizationId, `/app/field-team?employee=${employeeId}`]
    );
    if (!already) {
      const [[emp]] = await db.query("SELECT CONCAT_WS(' ', first_name, last_name) AS name FROM employees WHERE id = ?", [employeeId]);
      await notificationService.notifyAdmins(organizationId, {
        title: `Low battery: ${emp?.name || 'Field employee'}`,
        message: `${emp?.name || 'An employee'}'s phone is at ${latest[6]}% and not charging. Location updates may stop soon.`,
        type: 'field_battery',
        actionUrl: `/app/field-team?employee=${employeeId}`
      });
    }
  }
  return { stored: rows.length, status };
}

/** Everyone HR tracks, with their latest position and battery. */
async function getLive(organizationId) {
  const [rows] = await db.query(
    `SELECT e.id AS employee_id, CONCAT_WS(' ', e.first_name, e.last_name) AS name, e.employee_code, e.phone,
       e.profile_image_url, d.name AS department, e.location_tracking, e.location_consent_at,
       p.latitude, p.longitude, p.accuracy_m, p.speed_mps, p.battery_level, p.is_charging, p.recorded_at,
       ar.check_in_time, ar.check_out_time, ar.sessions,
       al.location_lat AS punch_lat, al.location_lng AS punch_lng, al.location_accuracy_m AS punch_accuracy,
       al.log_time AS punch_time, al.log_type AS punch_type
     FROM employees e
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN employee_location_pings p ON p.id = (
       SELECT id FROM employee_location_pings WHERE employee_id = e.id ORDER BY recorded_at DESC, id DESC LIMIT 1)
     LEFT JOIN attendance_records ar ON ar.employee_id = e.id AND ar.date = ?
     LEFT JOIN attendance_logs al ON al.id = (
       SELECT id FROM attendance_logs WHERE employee_id = e.id AND location_lat IS NOT NULL AND log_time >= ?
       ORDER BY log_time DESC, id DESC LIMIT 1)
     WHERE e.organization_id = ? AND e.deleted_at IS NULL
       AND e.status IN ('active', 'probation', 'notice_period')
     ORDER BY e.location_tracking DESC, p.recorded_at DESC, e.first_name`,
    [istDate(), new Date(`${istDate()}T00:00:00+05:30`), organizationId]
  );
  return rows.map(r => {
    // No live point yet today (or an older one): show where they punched, so HR sees a location
    // as soon as someone punches in.
    const pingTime = r.recorded_at ? new Date(r.recorded_at).getTime() : 0;
    const punchTime = r.punch_time ? new Date(r.punch_time).getTime() : 0;
    let locationSource = r.latitude !== null && r.latitude !== undefined ? 'live' : null;
    if (r.punch_lat !== null && r.punch_lat !== undefined && punchTime > pingTime) {
      Object.assign(r, { latitude: r.punch_lat, longitude: r.punch_lng, accuracy_m: r.punch_accuracy, recorded_at: r.punch_time });
      locationSource = r.punch_type === 'check_out' ? 'punch_out' : 'punch_in';
    }
    const { punch_lat: _a, punch_lng: _b, punch_accuracy: _c, punch_time: _d, punch_type: _e, ...withoutPunch } = r;
    r = withoutPunch;
    let sessions = r.sessions;
    if (typeof sessions === 'string') { try { sessions = JSON.parse(sessions); } catch { sessions = null; } }
    const onDuty = Array.isArray(sessions) && sessions.length ? !sessions[sessions.length - 1].out : Boolean(r.check_in_time && !r.check_out_time);
    const minutesAgo = r.recorded_at ? Math.round((Date.now() - new Date(r.recorded_at).getTime()) / 60000) : null;
    const { sessions: _s, ...rest } = r;
    return {
      ...rest,
      tracking_enabled: Boolean(r.location_tracking),
      consent_given: Boolean(r.location_consent_at),
      on_duty: onDuty,
      location_source: locationSource,
      minutes_since_update: minutesAgo,
      stale: onDuty && r.location_tracking && (minutesAgo === null || minutesAgo > 30)
    };
  });
}

async function getTrail(organizationId, employeeId, date) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : istDate();
  // recorded_at is stored in server time; select the IST calendar day.
  const [rows] = await db.query(
    `SELECT latitude, longitude, accuracy_m, battery_level, is_charging, recorded_at
       FROM employee_location_pings
      WHERE organization_id = ? AND employee_id = ?
        AND recorded_at >= CONVERT_TZ(?, '+05:30', @@session.time_zone)
        AND recorded_at < CONVERT_TZ(DATE_ADD(?, INTERVAL 1 DAY), '+05:30', @@session.time_zone)
      ORDER BY recorded_at ASC LIMIT 5000`,
    [organizationId, employeeId, `${day} 00:00:00`, `${day} 00:00:00`]
  );
  return { date: day, points: rows };
}

async function setTracking(organizationId, employeeId, enabled) {
  const [result] = await db.query(
    'UPDATE employees SET location_tracking = ? WHERE id = ? AND organization_id = ?',
    [enabled ? 1 : 0, employeeId, organizationId]
  );
  if (!result.affectedRows) return false;
  if (enabled) {
    await notificationService.notifyEmployee(employeeId, {
      title: 'Location sharing on duty',
      message: 'HR turned on location sharing for field work. Open the app to review and accept. Your location is shared only while you are punched in.',
      type: 'field_tracking',
      actionUrl: '/app/employee/dashboard'
    });
  }
  return true;
}

async function purgeOldPings() {
  const [result] = await db.query('DELETE FROM employee_location_pings WHERE recorded_at < NOW() - INTERVAL ? DAY', [RETENTION_DAYS]);
  return result.affectedRows;
}

module.exports = { isOnDuty, getStatus, setConsent, recordPings, getLive, getTrail, setTracking, purgeOldPings, RETENTION_DAYS };
