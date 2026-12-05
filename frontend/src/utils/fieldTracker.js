/**
 * Location + battery sharing for field staff, only while they are punched in and have agreed.
 * On the Android app it runs as a foreground service (a visible "Sharing location while on duty"
 * notification), so it keeps working with the screen off. In a browser it works while the tab is open.
 * Points are queued and sent in small batches; nothing is lost when the network drops for a while.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { fieldTeamApi } from '../services/fieldTeamApi';

const BackgroundGeolocation = registerPlugin('BackgroundGeolocation');
const QUEUE_KEY = 'jmk_location_queue';
const MAX_QUEUE = 300;
const FLUSH_EVERY_MS = 2 * 60 * 1000;
const HEARTBEAT_MS = 5 * 60 * 1000;   // a point every 5 min even when standing still
const STATUS_EVERY_MS = 2 * 60 * 1000;  // also checked whenever the app is opened or brought back
const MIN_GAP_MS = 60 * 1000;         // at most one point a minute while moving

let watcherId = null;
let webWatchId = null;
let flushTimer = null;
let heartbeatTimer = null;
let statusTimer = null;
let lastPoint = null;
let lastSavedAt = 0;
let running = false;
let flushing = false;
let listeners = new Set();
let currentStatus = null;
let permissionDenied = false;  // stays set until a location is read again

const readQueue = () => {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch { return []; }
};
const writeQueue = (q) => {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-MAX_QUEUE))); } catch { /* storage full */ }
};

async function battery() {
  try {
    if (Capacitor.isNativePlatform()) {
      const { Device } = await import('@capacitor/device');
      const info = await Device.getBatteryInfo();
      return { battery_level: info.batteryLevel != null ? Math.round(info.batteryLevel * 100) : undefined, is_charging: info.isCharging };
    }
    if (navigator.getBattery) {
      const b = await navigator.getBattery();
      return { battery_level: Math.round(b.level * 100), is_charging: b.charging };
    }
  } catch { /* not available */ }
  return {};
}

async function record(coords, force = false) {
  if (!coords) return;
  permissionDenied = false;
  const now = Date.now();
  if (!force && now - lastSavedAt < MIN_GAP_MS) return;
  lastSavedAt = now;
  lastPoint = coords;
  const point = {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: coords.accuracy,
    speed: coords.speed ?? undefined,
    recorded_at: new Date().toISOString(),
    ...(await battery())
  };
  const q = readQueue();
  q.push(point);
  writeQueue(q);
  if (q.length >= 10) flush();
}

export async function flush() {
  if (flushing) return;
  const q = readQueue();
  if (!q.length) return;
  flushing = true;
  try {
    const batch = q.slice(0, 50);
    const res = await fieldTeamApi.sendPings(batch);
    writeQueue(readQueue().slice(batch.length));
    const status = res.data?.data?.status;
    if (status && !status.should_track) stop();
  } catch (err) {
    // Offline or server busy: keep the queue and try again later. Signed out: drop it.
    if (err.response?.status === 401) writeQueue([]);
  } finally {
    flushing = false;
  }
}

async function startWatching() {
  if (running) return;
  running = true;
  if (Capacitor.isNativePlatform()) {
    watcherId = await BackgroundGeolocation.addWatcher(
      {
        backgroundTitle: 'Sharing location while on duty',
        backgroundMessage: 'Stops automatically when you punch out.',
        requestPermissions: true,
        stale: false,
        distanceFilter: 50
      },
      (location, error) => {
        if (error) {
          if (error.code === 'NOT_AUTHORIZED') { permissionDenied = true; notify(); };
          return;
        }
        record(location);
      }
    ).catch(() => { running = false; return null; });
  } else if (navigator.geolocation) {
    webWatchId = navigator.geolocation.watchPosition(
      (pos) => record(pos.coords),
      () => {},
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 30000 }
    );
  }
  heartbeatTimer = setInterval(() => {
    if (lastPoint) record(lastPoint, true);
  }, HEARTBEAT_MS);
  flushTimer = setInterval(flush, FLUSH_EVERY_MS);
}

export function stop() {
  if (watcherId) BackgroundGeolocation.removeWatcher({ id: watcherId }).catch(() => {});
  if (webWatchId !== null) navigator.geolocation?.clearWatch(webWatchId);
  clearInterval(heartbeatTimer);
  clearInterval(flushTimer);
  watcherId = null;
  webWatchId = null;
  running = false;
  lastPoint = null;
  flush();
}

function notify(extra = {}) {
  for (const fn of listeners) fn({ ...(currentStatus || {}), running, permissionDenied, ...extra });
}

/** Ask the server whether to share now, and start/stop to match. */
export async function syncTracking() {
  try {
    const res = await fieldTeamApi.myStatus();
    currentStatus = res.data?.data || null;
    if (currentStatus?.should_track) await startWatching();
    else if (running) stop();
  } catch { /* offline: keep the current state */ }
  notify();
  return currentStatus;
}

const onVisible = () => { if (document.visibilityState === 'visible') syncTracking(); };
let appResumeHandle = null;

/** Start the status loop (call once after an employee signs in). Returns an unsubscribe function. */
export function startFieldTracking(onChange) {
  if (onChange) listeners.add(onChange);
  if (!statusTimer) {
    syncTracking();
    statusTimer = setInterval(syncTracking, STATUS_EVERY_MS);
    window.addEventListener('jmk:attendance-changed', syncTracking);
    // Phones pause timers in the background: check again as soon as the app is opened.
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', syncTracking);
    if (Capacitor.isNativePlatform()) {
      import('@capacitor/app')
        .then(({ App }) => App.addListener('resume', syncTracking))
        .then(handle => { appResumeHandle = handle; })
        .catch(() => {});
    }
  }
  return () => {
    if (onChange) listeners.delete(onChange);
    if (listeners.size === 0) {
      clearInterval(statusTimer);
      statusTimer = null;
      window.removeEventListener('jmk:attendance-changed', syncTracking);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', syncTracking);
      appResumeHandle?.remove?.();
      appResumeHandle = null;
      stop();
    }
  };
}

/**
 * Ask the phone for location permission now (the employee has just agreed), so the prompt does not
 * wait for the next punch in. Resolves true when location can be read.
 */
export function requestLocationPermission() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { resolve(false); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { record(pos.coords, true); resolve(true); },
      (err) => {
        if (err && err.code === 1) { permissionDenied = true; notify(); };
        resolve(false);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  });
}

export async function answerConsent(accepted) {
  await fieldTeamApi.giveConsent(accepted);
  if (accepted) await requestLocationPermission();
  const status = await syncTracking();
  if (accepted) flush();
  return status;
}
