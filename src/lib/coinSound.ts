// Synthesizes crisp metallic falling-coin clinks using Web Audio API (zero external audio files)

const MUTE_KEY = 'am_coin_sound_muted';

let sharedCtx: AudioContext | null = null;
let pendingGestureCleanup: (() => void) | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctor();
  }
  return sharedCtx;
}

export function isCoinSoundMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCoinSoundMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage restriction
  }
}

/**
 * Plays a realistic cascade of falling metallic coins (sikkon ki awaaz).
 * Returns true if the audio context was running and sound played immediately.
 */
export async function playCoinDropSound(coinCount = 8): Promise<boolean> {
  if (isCoinSoundMuted()) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  if (ctx.state !== 'running') {
    return false;
  }

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.28, now);
  master.connect(ctx.destination);

  // Staggered coin hits (faster cascade initially, settling bounces at the end)
  const offsets = [0, 0.055, 0.115, 0.175, 0.245, 0.33, 0.43, 0.54, 0.66, 0.79];
  const count = Math.min(coinCount, offsets.length);

  for (let i = 0; i < count; i++) {
    const t = now + offsets[i];
    const pitchScale = 0.92 + Math.random() * 0.2;
    const loudness = Math.max(0.18, 0.75 - i * 0.045);

    // Metallic inharmonic coin partials
    const partials = [2340 * pitchScale, 3690 * pitchScale, 5210 * pitchScale];
    partials.forEach((freq, pIdx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = pIdx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t + 0.16);

      const amp = loudness * (pIdx === 0 ? 0.35 : pIdx === 1 ? 0.45 : 0.25);
      const decay = pIdx === 0 ? 0.12 : pIdx === 1 ? 0.19 : 0.14;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(amp, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);

      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + decay + 0.02);
    });
  }

  return true;
}

/**
 * Arms a one-time user interaction listener when browser autoplay policy blocks
 * initial sound on page refresh, so the very first tap/click triggers the callback.
 */
export function armCoinSoundOnFirstGesture(onUnlocked: () => void): void {
  if (typeof window === 'undefined' || isCoinSoundMuted()) return;
  if (pendingGestureCleanup) {
    pendingGestureCleanup();
  }

  const handler = () => {
    cleanup();
    onUnlocked();
  };

  const cleanup = () => {
    window.removeEventListener('pointerdown', handler, true);
    window.removeEventListener('keydown', handler, true);
    window.removeEventListener('touchstart', handler, true);
    pendingGestureCleanup = null;
  };

  pendingGestureCleanup = cleanup;
  window.addEventListener('pointerdown', handler, { capture: true, once: true, passive: true });
  window.addEventListener('touchstart', handler, { capture: true, once: true, passive: true });
  window.addEventListener('keydown', handler, { capture: true, once: true, passive: true });
}
