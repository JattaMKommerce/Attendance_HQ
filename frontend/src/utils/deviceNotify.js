// Shows new HRMS notifications outside the page: in the Android/iOS notification tray when
// running inside the Capacitor app, or as a browser notification on desktop when allowed.
// Every call is best-effort and never throws.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

let permission = null; // 'granted' | 'denied' | null (not asked yet)
let nextId = Math.floor(Date.now() / 1000) % 100000;

async function ensurePermission() {
  if (permission) return permission === 'granted';
  try {
    if (Capacitor.isNativePlatform()) {
      let status = await LocalNotifications.checkPermissions();
      if (status.display !== 'granted') status = await LocalNotifications.requestPermissions();
      permission = status.display === 'granted' ? 'granted' : 'denied';
    } else if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') await Notification.requestPermission();
      permission = Notification.permission === 'granted' ? 'granted' : 'denied';
    } else {
      permission = 'denied';
    }
  } catch {
    permission = 'denied';
  }
  return permission === 'granted';
}

/** Ask for permission once, e.g. right after sign-in. */
export function primeDeviceNotifications() {
  ensurePermission();
}

/**
 * Show a system notification. On the web it is shown only when the tab is hidden,
 * since the in-app toast already covers the visible case.
 */
export async function showDeviceNotification({ title, body, url }) {
  try {
    const native = Capacitor.isNativePlatform();
    if (!native && document.visibilityState === 'visible') return;
    if (!(await ensurePermission())) return;

    if (native) {
      nextId = (nextId + 1) % 2147483647;
      await LocalNotifications.schedule({
        notifications: [{ id: nextId, title: title || 'JMK HRMS', body: body || '', extra: { url } }]
      });
    } else {
      const n = new Notification(title || 'JMK HRMS', { body: body || '', tag: url || title });
      n.onclick = () => { window.focus(); if (url) window.location.assign(url); n.close(); };
    }
  } catch {
    // Plugin missing from an older APK build, or the user turned notifications off.
  }
}

/** Open the right screen when a tray notification is tapped in the app. */
export function onDeviceNotificationTap(navigate) {
  if (!Capacitor.isNativePlatform()) return () => {};
  let handle;
  LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const url = event?.notification?.extra?.url;
    if (url) navigate(url);
  }).then((h) => { handle = h; }).catch(() => {});
  return () => { handle?.remove?.(); };
}
