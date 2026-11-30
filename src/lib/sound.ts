/** Tiny synthesized sound effects (no assets). Off unless enabled. */
type Cue = 'move' | 'good' | 'bad' | 'combo' | 'over';

let ctx: AudioContext | null = null;
let enabled = false;

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain = 0.08): void {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime + start);
  g.gain.setValueAtTime(gain, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.02);
}

export function play(cue: Cue): void {
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    switch (cue) {
      case 'move':
        tone(220, 0, 0.06, 'triangle', 0.06);
        break;
      case 'good':
        tone(660, 0, 0.08, 'sine');
        tone(990, 0.06, 0.1, 'sine');
        break;
      case 'combo':
        tone(660, 0, 0.07, 'square', 0.04);
        tone(880, 0.06, 0.07, 'square', 0.04);
        tone(1320, 0.12, 0.12, 'square', 0.04);
        break;
      case 'bad':
        tone(180, 0, 0.18, 'sawtooth', 0.06);
        tone(120, 0.1, 0.22, 'sawtooth', 0.05);
        break;
      case 'over':
        tone(523, 0, 0.12, 'triangle');
        tone(392, 0.12, 0.12, 'triangle');
        tone(262, 0.24, 0.3, 'triangle');
        break;
    }
  } catch {
    /* audio unavailable */
  }
}
