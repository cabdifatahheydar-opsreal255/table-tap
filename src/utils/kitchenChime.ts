// src/utils/kitchenChime.ts

type AudioContextConstructor = typeof AudioContext;

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  if (!Ctor) return null;

  if (!sharedCtx) {
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {
      // Browser autoplay policy may hold audio until user gesture
    });
  }
  return sharedCtx;
}

function scheduleTone(
  ctx: AudioContext,
  frequency: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = 'sine',
): void {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const gain = ctx.createGain();
  const overtoneGain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);

  overtone.type = 'sine';
  overtone.frequency.setValueAtTime(frequency * 2, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  overtoneGain.gain.setValueAtTime(0.0001, now);
  overtoneGain.gain.exponentialRampToValueAtTime(peakGain * 0.25, now + 0.015);
  overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec * 0.65);

  osc.connect(gain);
  overtone.connect(overtoneGain);
  overtoneGain.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  overtone.start(now);
  osc.stop(now + durationSec + 0.03);
  overtone.stop(now + durationSec + 0.03);
}

/**
 * Synthesizes a subtle, pleasant kitchen notification chime via Web Audio API.
 * - 'standard': gentle single bell note (C5)
 * - 'rush': distinct ascending dual-tone chime (D5 -> A5)
 */
export function playKitchenChime(kind: 'standard' | 'rush'): boolean {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (kind === 'rush') {
      scheduleTone(ctx, 587.33, 0, 0.55, 0.14, 'triangle');
      scheduleTone(ctx, 880.0, 0.17, 0.72, 0.16, 'sine');
    } else {
      scheduleTone(ctx, 523.25, 0, 0.55, 0.11, 'sine');
    }
    return true;
  } catch {
    return false;
  }
}
