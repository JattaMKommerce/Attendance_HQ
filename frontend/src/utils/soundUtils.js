// ─── Notification Sound Utility (Web Audio API with Graceful Fallback) ───────
// Synthesizes crystal-clear, premium chimes for Admin and Employee portals.
// Zero external assets required, zero latency, works offline and across all devices.

let audioCtx = null;
let audioUnlocked = false;

// Unlock AudioContext on the first user interaction (browser policy compliance)
const unlockAudio = () => {
  if (audioUnlocked) return;
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().then(() => {
        audioUnlocked = true;
      }).catch(() => {});
    } else if (audioCtx && audioCtx.state === 'running') {
      audioUnlocked = true;
    }
  } catch (e) {
    console.warn('AudioContext unlock notice:', e);
  }
};

if (typeof window !== 'undefined') {
  ['click', 'keydown', 'touchstart', 'pointerdown'].forEach((event) => {
    window.addEventListener(event, unlockAudio, { once: true, passive: true });
  });
}

/**
 * Check if sound is muted by the user (stored in localStorage)
 */
export const isSoundEnabled = () => {
  try {
    return localStorage.getItem('jmk_notif_sound') !== 'false';
  } catch {
    return true;
  }
};

/**
 * Toggle sound enabled / disabled
 */
export const toggleSoundEnabled = () => {
  const current = isSoundEnabled();
  const next = !current;
  try {
    localStorage.setItem('jmk_notif_sound', next ? 'true' : 'false');
  } catch (e) {
    console.warn(e);
  }
  return next;
};

/**
 * Play a synthesized notification chime
 * @param {'admin' | 'employee' | 'success' | 'alert'} toneType
 */
export const playNotificationSound = (toneType = 'admin') => {
  if (!isSoundEnabled()) {
    return;
  }

  unlockAudio();

  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }

    if (!audioCtx) return;

    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    const now = audioCtx.currentTime;

    if (toneType === 'admin') {
      // Admin Chime: Crisp, authoritative 2-tone notification (D5 587.33Hz -> A5 880Hz)
      playTone(audioCtx, 587.33, now, 0.09, 0.18);
      playTone(audioCtx, 880.00, now + 0.10, 0.28, 0.22);
    } else if (toneType === 'employee') {
      // Employee Chime: Warm, friendly 3-tone chime (C5 523.25Hz -> E5 659.25Hz -> G5 783.99Hz)
      playTone(audioCtx, 523.25, now, 0.08, 0.14);
      playTone(audioCtx, 659.25, now + 0.09, 0.08, 0.16);
      playTone(audioCtx, 783.99, now + 0.18, 0.32, 0.20);
    } else if (toneType === 'success') {
      // Success: Upward major chord
      playTone(audioCtx, 440.00, now, 0.07, 0.14);
      playTone(audioCtx, 554.37, now + 0.08, 0.07, 0.16);
      playTone(audioCtx, 659.25, now + 0.16, 0.25, 0.18);
    } else {
      // General chime
      playTone(audioCtx, 600, now, 0.1, 0.18);
      playTone(audioCtx, 900, now + 0.11, 0.25, 0.20);
    }
  } catch (err) {
    console.warn('Notification sound notice:', err);
  }
};

/**
 * Helper to play an individual smooth oscillator tone with attack and exponential decay
 */
function playTone(ctx, freq, startTime, duration, maxVolume = 0.2) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  // Soft attack (prevent clicking noise)
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(maxVolume, startTime + 0.015);
  // Smooth exponential decay
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

/**
 * Test chime (plays immediately for user confirmation)
 */
export const testChime = (toneType = 'admin') => {
  unlockAudio();
  playNotificationSound(toneType);
};
