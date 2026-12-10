'use strict';
/* Tyrant Lizard — every sound is synthesised: roars, bites, footfalls, wind, insects, a low drone. */
(() => {
const { clamp } = G;
const A = G.audio = { muted: false, ctx: null, out: null, noiseBuf: null, mix: { wind: 1, bugs: 1, drone: 1, beat: 1 } };
let ctx = null, master, noiseBuf, wind, bugs, drone, droneF, danger = 0, beatT = 0, night = 0, chirpT = 3;

A.init = () => {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { ctx = new AC(); } catch (e) { ctx = null; return; }
  master = ctx.createGain(); master.gain.value = A.muted ? 0 : .9;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
  master.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // wind
  { const n = noise(), lp = filt('lowpass', 420, .4); wind = gain(.05); n.connect(lp); lp.connect(wind); wind.connect(master); n.start();
    const l = ctx.createOscillator(), lg = gain(160); l.frequency.value = .09; l.connect(lg); lg.connect(lp.frequency); l.start(); }
  // insects: hissy band with a fast tremolo
  { const n = noise(), bp = filt('bandpass', 5200, 6), am = gain(.5); bugs = gain(.012); n.connect(bp); bp.connect(am); am.connect(bugs); bugs.connect(master); n.start();
    const l = ctx.createOscillator(), lg = gain(.5); l.type = 'square'; l.frequency.value = 31; l.connect(lg); lg.connect(am.gain); l.start(); }
  // drone
  { droneF = filt('lowpass', 240, 1); drone = gain(.035); droneF.connect(drone); drone.connect(master);
    for (const f of [73.42, 73.9, 110, 146.6]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = gain(f > 140 ? .25 : .5); o.connect(g); g.connect(droneF); o.start(); }
    const l = ctx.createOscillator(), lg = gain(90); l.frequency.value = .05; l.connect(lg); lg.connect(droneF.frequency); l.start(); }
  A.ctx = ctx; A.out = master; A.noiseBuf = noiseBuf; if (G.emit) G.emit('audio', ctx, master);
};
const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
const filt = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q || 1; return b; };
const noise = () => { const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; return n; };
const env = (vol, t, a, hold, r) => { const g = ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.setValueAtTime(vol, t + a + hold); g.gain.exponentialRampToValueAtTime(.0001, t + a + hold + r); g.connect(master); return g; };
const ok = () => ctx && ctx.state === 'running' && !A.muted;

A.setMuted = m => { A.muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : .9, ctx.currentTime, .05); };
A.suspend = on => { if (!ctx) return; if (on) ctx.suspend(); else ctx.resume(); };

/* a voice for any animal: pitch and length follow body size */
A.roar = (L, vol, kind) => {
  if (!ok()) return; vol = (vol === undefined ? 1 : vol);
  const t = ctx.currentTime, dur = clamp(.42 + L * .15, .42, 2.3), f0 = clamp(560 / Math.pow(L, .78), 52, 900), honk = kind === 'h';
  const out = env(vol * (honk ? .5 : .8), t, .05, dur * .5, dur * .5);
  const lp = filt('lowpass', f0 * 7, honk ? 6 : 2.5); lp.frequency.setValueAtTime(f0 * (honk ? 4 : 7), t); lp.frequency.exponentialRampToValueAtTime(f0 * 2.2, t + dur);
  const am = gain(.62), lfo = ctx.createOscillator(), lg = gain(honk ? .1 : .38); lfo.frequency.value = 20 + Math.random() * 14; lfo.connect(lg); lg.connect(am.gain); lfo.start(t); lfo.stop(t + dur + .1);
  for (const det of honk ? [1, 1.5] : [1, 1.51, .5]) {
    const o = ctx.createOscillator(); o.type = honk ? 'triangle' : 'sawtooth';
    o.frequency.setValueAtTime(f0 * det * (honk ? .9 : 1.25), t); o.frequency.exponentialRampToValueAtTime(f0 * det * (honk ? 1.12 : .7), t + dur * (honk ? .35 : 1));
    if (honk) o.frequency.exponentialRampToValueAtTime(f0 * det * .85, t + dur);
    const g = gain(det === 1 ? .5 : .26); o.connect(g); g.connect(lp); o.start(t); o.stop(t + dur + .1);
  }
  lp.connect(am); am.connect(out);
  if (!honk) { const n = noise(), bp = filt('bandpass', f0 * 5, .8), ng = gain(.55); bp.frequency.exponentialRampToValueAtTime(f0 * 2.4, t + dur); n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t); n.stop(t + dur + .1); }
};
A.bite = (L, vol) => {
  if (!ok()) return; const t = ctx.currentTime, v = vol === undefined ? 1 : vol;
  const n = noise(), hp = filt('highpass', clamp(2600 / Math.pow(L, .4), 700, 3200), .7), g = env(.5 * v, t, .004, .01, .08); n.connect(hp); hp.connect(g); n.start(t); n.stop(t + .15);
  const o = ctx.createOscillator(), g2 = env(.6 * v, t, .004, .02, .12); o.frequency.setValueAtTime(clamp(260 / Math.pow(L, .45), 60, 320), t); o.frequency.exponentialRampToValueAtTime(40, t + .14); o.connect(g2); o.start(t); o.stop(t + .2);
};
A.crunch = L => {
  if (!ok()) return; const t = ctx.currentTime;
  for (let i = 0; i < 3; i++) { const tt = t + i * .07 + Math.random() * .02, n = noise(), bp = filt('bandpass', clamp(1900 / Math.pow(L, .35), 500, 2400) * (1 + i * .15), 2.5), g = env(.4, tt, .003, .008, .05); n.connect(bp); bp.connect(g); n.start(tt); n.stop(tt + .1); }
};
A.gulp = () => { if (!ok()) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = env(.35, t, .01, .03, .1); o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(420, t + .12); o.connect(g); o.start(t); o.stop(t + .2); };
A.step = (L, vol) => {
  if (!ok()) return; const t = ctx.currentTime, v = vol * clamp((L - 1.2) / 7, .05, 1);
  const o = ctx.createOscillator(), g = env(.7 * v, t, .004, .02, .09 + L * .012); o.frequency.setValueAtTime(clamp(210 / Math.pow(L, .5), 48, 200), t); o.frequency.exponentialRampToValueAtTime(34, t + .14); o.connect(g); o.start(t); o.stop(t + .4);
  const n = noise(), lp = filt('lowpass', 700, .5), g2 = env(.25 * v, t, .004, .01, .08); n.connect(lp); lp.connect(g2); n.start(t); n.stop(t + .15);
};
A.thud = (L, vol) => {
  if (!ok()) return; const t = ctx.currentTime, v = (vol === undefined ? 1 : vol);
  const n = noise(), lp = filt('lowpass', clamp(900 / Math.pow(L, .4), 180, 900), .6), g = env(.8 * v, t, .005, .05, .3); n.connect(lp); lp.connect(g); n.start(t); n.stop(t + .5);
  const o = ctx.createOscillator(), g2 = env(.7 * v, t, .005, .04, .3); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + .3); o.connect(g2); o.start(t); o.stop(t + .5);
};
A.crack = () => { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < 4; i++) { const tt = t + i * .05 * Math.random() * 2, n = noise(), bp = filt('bandpass', 900 + Math.random() * 1600, 3), g = env(.45, tt, .002, .006, .07); n.connect(bp); bp.connect(g); n.start(tt); n.stop(tt + .1); } };
A.hurt = () => { if (!ok()) return; const t = ctx.currentTime, o = ctx.createOscillator(), lp = filt('lowpass', 900, 1), g = env(.45, t, .005, .04, .2); o.type = 'sawtooth'; o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(90, t + .22); o.connect(lp); lp.connect(g); o.start(t); o.stop(t + .3); };
A.squeak = () => { if (!ok()) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = env(.16, t, .005, .02, .06); o.frequency.setValueAtTime(1700, t); o.frequency.exponentialRampToValueAtTime(2900, t + .07); o.connect(g); o.start(t); o.stop(t + .12); };
A.splash = v => { if (!ok()) return; const t = ctx.currentTime, n = noise(), bp = filt('bandpass', 1400, .7), g = env(.22 * v, t, .01, .03, .2); bp.frequency.exponentialRampToValueAtTime(500, t + .25); n.connect(bp); bp.connect(g); n.start(t); n.stop(t + .3); };
A.click = () => { if (!ok()) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = env(.2, t, .003, .01, .05); o.type = 'triangle'; o.frequency.value = 520; o.connect(g); o.start(t); o.stop(t + .1); };
A.grow = () => { if (!ok()) return; const t = ctx.currentTime; [0, 1].forEach(i => { const o = ctx.createOscillator(), g = env(.13, t + i * .07, .01, .03, .16); o.type = 'triangle'; o.frequency.value = i ? 660 : 440; o.connect(g); o.start(t + i * .07); o.stop(t + i * .07 + .25); }); };
/* evolution: a chord that opens up, then a bright run on top */
A.sting = () => {
  if (!ok()) return; const t = ctx.currentTime, lp = filt('lowpass', 200, 2), g = env(.34, t, 1.4, 1.6, 2.2);
  lp.frequency.setValueAtTime(180, t); lp.frequency.exponentialRampToValueAtTime(3800, t + 2.4); lp.connect(g);
  for (const f of [73.42, 110, 146.83, 185, 220, 293.66]) for (const d of [.996, 1.004]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * d; const og = gain(.16); o.connect(og); og.connect(lp); o.start(t); o.stop(t + 5.4); }
  [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, i) => { const tt = t + 2.3 + i * .11, o = ctx.createOscillator(), og = env(.11, tt, .01, .05, .7); o.type = 'triangle'; o.frequency.value = f; o.connect(og); o.start(tt); o.stop(tt + .9); });
};
A.state = () => ctx ? ctx.state : 'none';
A.setDanger = d => { danger = d; };
A.setNight = n => { night = n; };
A.update = dt => {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const mx = A.mix; wind.gain.setTargetAtTime(.05 * mx.wind, t, .5);
  bugs.gain.setTargetAtTime((.012 * (1 - night) + .004) * mx.bugs, t, .5);
  droneF.frequency.setTargetAtTime(240 + danger * 420, t, .4); drone.gain.setTargetAtTime((.035 + danger * .05) * mx.drone, t, .4);
  if (danger > .05) { beatT -= dt; if (beatT <= 0 && !A.muted) { beatT = .52 - danger * .14;
    const o = ctx.createOscillator(), g = env(.5 * danger * mx.beat, t, .005, .03, .16); o.frequency.setValueAtTime(84, t); o.frequency.exponentialRampToValueAtTime(38, t + .16); o.connect(g); o.start(t); o.stop(t + .3); } }
  chirpT -= dt;
  if (chirpT <= 0 && !A.muted) { chirpT = 1.5 + Math.random() * 5;
    if (night > .5) { for (let i = 0; i < 3; i++) { const tt = t + i * .09, o = ctx.createOscillator(), g = env(.03, tt, .004, .02, .04); o.frequency.value = 4100; o.connect(g); o.start(tt); o.stop(tt + .1); } }
    else { const f = 1500 + Math.random() * 1800, o = ctx.createOscillator(), g = env(.035, t, .01, .04, .12); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (Math.random() < .5 ? 1.5 : .7), t + .15); o.connect(g); o.start(t); o.stop(t + .25); } }
};
/* sound is never allowed to break the game */
for (const k of Object.keys(A)) if (typeof A[k] === 'function') { const f = A[k]; A[k] = function () { try { return f.apply(null, arguments); } catch (e) { return undefined; } }; }
})();
