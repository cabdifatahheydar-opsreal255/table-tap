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

/**
 * Synthesizes a subtle 80mm thermal printer stepper-motor feed + paper tear cue.
 */
export function playThermalPrintSound(): boolean {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const sampleRate = ctx.sampleRate;
    const durationSec = 0.42;
    const buffer = ctx.createBuffer(1, Math.floor(sampleRate * durationSec), sampleRate);
    const channel = buffer.getChannelData(0);

    for (let i = 0; i < channel.length; i += 1) {
      const t = i / sampleRate;
      // Subtle rhythmic stepper bursts simulating thermal head lines advancing
      const pulse = Math.sin(t * 2 * Math.PI * 38) > -0.2 ? 1 : 0.25;
      const envelope = t < 0.04 ? t / 0.04 : t > 0.34 ? Math.max(0, (durationSec - t) / 0.08) : 1;
      channel[i] = (Math.random() * 2 - 1) * pulse * envelope * 0.45;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, now);
    filter.Q.setValueAtTime(1.8, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.065, now);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + durationSec + 0.02);
    return true;
  } catch {
    return false;
  }
}

