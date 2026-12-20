// audio.js — synthesized engine, wind and chimes (WebAudio, mutable).
let ctx = null, engine = null, wind = null, muted = false;
export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 55;
    const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = 28;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    const eg = ctx.createGain(); eg.gain.value = 0;
    osc.connect(lp); sub.connect(lp); lp.connect(eg); eg.connect(master);
    osc.start(); sub.start();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    const wg = ctx.createGain(); wg.gain.value = 0;
    src.connect(bp); bp.connect(wg); wg.connect(master); src.start();
    engine = { osc, sub, eg, lp }; wind = { wg, bp };
    ctx._master = master;
  } catch (e) { /* silent skies */ }
}
export function setEngine(throttle, speed, airborne) {
  if (!ctx || !engine) return;
  const t = ctx.currentTime;
  engine.osc.frequency.setTargetAtTime(48 + throttle * 95 + speed * 0.12, t, 0.08);
  engine.sub.frequency.setTargetAtTime(24 + throttle * 48, t, 0.08);
  engine.lp.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
  engine.eg.gain.setTargetAtTime(muted ? 0 : 0.028 + throttle * 0.075, t, 0.1);
  wind.wg.gain.setTargetAtTime(muted || !airborne ? 0 : Math.min(0.09, speed / 1600), t, 0.2);
  wind.bp.frequency.setTargetAtTime(450 + speed * 5, t, 0.2);
}
function tone(freq, dur, type = 'sine', vol = 0.16, when = 0, slide = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(ctx._master); o.start(t); o.stop(t + dur + 0.05);
}
export const sfx = {
  ring(n) { tone(660 + n * 60, 0.5, 'sine', 0.18); tone(990 + n * 60, 0.7, 'sine', 0.12, 0.07); },
  drop() { tone(520, 0.45, 'sine', 0.12, 0, -340); },
  delivered() { [523, 659, 784].forEach((f, i) => tone(f, 0.55, 'triangle', 0.16, i * 0.09)); },
  fuel() { tone(440, 0.3, 'triangle', 0.15); tone(880, 0.45, 'triangle', 0.13, 0.1); },
  thud() { tone(70, 0.5, 'sine', 0.35, 0, -35); },
  stall() { tone(1180, 0.16, 'square', 0.05); },
  fanfare() { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.9, 'triangle', 0.17, i * 0.13)); },
  click() { tone(740, 0.08, 'triangle', 0.08); },
};
export function toggleMute() {
  muted = !muted;
  if (ctx && ctx._master) ctx._master.gain.value = muted ? 0 : 0.5;
  return muted;
}
