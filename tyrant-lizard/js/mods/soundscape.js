'use strict';
/* Tyrant Lizard · soundscape — the valley breathes: needle hiss in the conifers, wide air on the plains,
   water lapping on the side where the shore really is, frogs and crickets by night, rain and thunder,
   and distant honks and roars from real animals on their real bearings. It all goes quiet when
   something big comes hunting. Ambience: full / soft / off on the Settings page. */
G.mod('soundscape', m => {
  const { clamp, lerp, sstep, rnd, TAU } = G, P = G.P, S = G.S, W = G.world, A = G.audio;
  const LV = { full: 1, soft: .5, off: 0 };
  const MODE_LV = { play: 1, intro: 1, title: .6, dead: .5, evolve: .35, apex: .35, pause: 0 };
  const BEDS = ['conifer', 'plains', 'shore', 'frogs', 'crickets', 'rain'];
  const level = m.setting({ key: 'level', label: 'Ambience', values: ['full', 'soft', 'off'], def: 'full', onChange: v => applyLevel(v) });

  /* ---- graph ---- */
  let ctx = null, built = false, broken = false, errs = 0, heldWind = false;
  let levelG, modeG, duckG, bedBus, evtLP;
  let conLP, conPan, plLP, shBP, shPan, frogOsc, frogPan, frogGateG, crickGateG, rainPk;
  const bed = {}, tgt = {};
  for (const k of BEDS) { bed[k] = null; tgt[k] = 0; }

  /* ---- state (no allocation after setup) ---- */
  const V = new THREE.Vector3();
  let LX = 0, LZ = 1;                                       // listener forward on the ground; right = (-LZ, LX)
  let tA = 0, acc10 = 0, acc4 = 0, acc2 = 0, mode = S.mode || 'title';
  let FR = 0, SR = 0, F = 0, Sh = 0, N = 0, open = 0, WX = 1, WZ = 0;
  let phase = 0, period = 3;
  let frogOn = false, frogT = 0, crickOn = false, crickT = 0;
  let chorus = 1, quietT = 0, roarHold = 0;
  let hush = 0, hushT = 0, hunterPrev = 0;
  let duckD = 0, duckH = 0, bedD = 0, bedH = 0, thDuckT = -1;
  let rain = 0, rainT = 0, storm = false, fog = 0, lastBolt = -99, rumbleT = 12;
  let callT = rnd(3, 5), lastKind = '', kindRun = 0, fired = 0, ringI = 0;
  const ring = []; for (let i = 0; i < 4; i++) ring.push({ n: null, t: -99 });
  const slots = []; for (let i = 0; i < 6; i++) slots.push({ until: 0 });
  const herdC = new Array(8).fill(null), roarC = new Array(8).fill(null);
  let herdN = 0, roarN = 0;
  const last = { kind: '', key: '', d: 0, pan: 0, front: 0, gain: 0, cutoff: 0, delay: 0 };

  const ready = () => built && ctx.state === 'running' && !A.muted && level() !== 'off';
  const setT = (p, v, tau) => { if (v === v) p.setTargetAtTime(v, ctx.currentTime, tau); };
  const gainN = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filt = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const panN = () => ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();   // old Safari: no panning
  const setPan = (p, v, tau) => { if (p.pan) setT(p.pan, v, tau); };
  const noise = (off, rate) => { const n = ctx.createBufferSource(); n.buffer = A.noiseBuf; n.loop = true; if (rate) n.playbackRate.value = rate; n.start(0, off); return n; };
  const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
  function link(a, b, c, d, e) { a.connect(b); if (c) { b.connect(c); if (d) { c.connect(d); if (e) d.connect(e); } } }
  /* amplitude modulation: base gain + square LFO * depth */
  function am(rate, base) { const g = gainN(base), l = osc('square', rate), lg = gainN(.5); l.connect(lg); lg.connect(g.gain); return g; }

  function build() {
    levelG = gainN(0); modeG = gainN(MODE_LV[mode] === undefined ? 1 : MODE_LV[mode]); duckG = gainN(1); bedBus = gainN(1);
    evtLP = filt('lowpass', 12000, .5); const evtBus = gainN(1);
    levelG.connect(A.out); modeG.connect(levelG); duckG.connect(modeG); bedBus.connect(duckG); evtLP.connect(evtBus); evtBus.connect(duckG);
    for (const k of BEDS) { bed[k] = gainN(0); bed[k].connect(bedBus); }
    conLP = filt('lowpass', 1200, .7); conPan = panN(); link(noise(.37), filt('highpass', 350, .5), conLP, conPan, bed.conifer);
    plLP = filt('lowpass', 500, 1.1); link(noise(.91, .6), plLP, bed.plains);
    shBP = filt('bandpass', 900, 1); shPan = panN(); link(noise(1.33), shBP, shPan, bed.shore);
    frogOsc = osc('square', 320); frogPan = panN(); frogGateG = gainN(0);
    link(frogOsc, filt('bandpass', 660, 6), am(11, .5), frogPan, frogGateG); frogGateG.connect(bed.frogs);
    crickGateG = gainN(0); link(osc('sine', 4300), am(30, .5), crickGateG, bed.crickets);
    rainPk = filt('peaking', 3000, .8); rainPk.gain.value = 0; link(noise(1.71), filt('highpass', 900, .7), rainPk, bed.rain);
  }
  function ensure() {
    if (built || broken || !A.ctx || !A.out || !A.noiseBuf) return;
    ctx = A.ctx;
    try { build(); built = true; applyLevel(level()); }
    catch (e) { broken = true; try { if (levelG) levelG.disconnect(); } catch (x) {} m.log('ambience unavailable:', e && e.message); }
  }
  function applyLevel(v) {
    if (v === 'off' && heldWind) { A.mix.wind = 1; heldWind = false; }
    if (built) try { setT(levelG.gain, LV[v] === undefined ? 1 : LV[v], .15); } catch (e) {}
  }

  /* ---- listener frame ---- */
  function listen() {
    G.cam.getWorldDirection(V); const l = Math.hypot(V.x, V.z);
    if (l > 1e-4) { LX = V.x / l; LZ = V.z / l; }
  }
  const panOf = (dx, dz, d) => clamp((dx * -LZ + dz * LX) / d, -1, 1) * .85;

  /* ---- 2 Hz: where am I? ---- */
  function sense() {
    const Fo = G.focus, L = Fo.L || P.L || 1, r1 = clamp(2 + 3 * L, 3, 36), r2 = 2 * r1, Wl = G.WATER;
    let w1 = 0, w2 = 0, wx = 0, wz = 0;
    for (let k = 0; k < 6; k++) {
      const a = k * TAU / 6 + .3, c = Math.cos(a), s = Math.sin(a);
      if (G.height(Fo.x + c * r1, Fo.z + s * r1, 2) < Wl) { w1++; wx += c; wz += s; }
      if (G.height(Fo.x + c * r2, Fo.z + s * r2, 2) < Wl) { w2++; wx += c; wz += s; }
    }
    const h = G.height(Fo.x, Fo.z, 2);
    SR = (w1 / 6 + .5 * w2 / 6) / 1.5;
    if (mode === 'play' && (h < Wl + .4 || P.swim)) SR = 1;
    const wl = Math.hypot(wx, wz); if (wl > 1e-3) { WX = wx / wl; WZ = wz / wl; }
    let fr = G.forest(Fo.x, Fo.z);
    for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + .7; fr += G.forest(Fo.x + Math.cos(a) * r2, Fo.z + Math.sin(a) * r2); }
    FR = sstep(0, .35, fr / 5); open = sstep(6, 20, h - Wl);
  }

  /* ---- 4 Hz: who is near? (hush and hunter onset, play only) ---- */
  function scan() {
    let ht = 0, hunters = 0;
    if (mode === 'play') {
      const Fo = G.focus, list = G.npcs;
      for (let i = 0; i < list.length; i++) {
        const n = list[i]; if (!n || !n.alive || n.dead) continue;
        if (n.tgt === P) hunters++;
        if (n.ally || n.nest || !n.sp || n.sp.temper !== 'hunt' || G.rhoOf(n) <= 1.25) continue;
        const Rh = 10 + 4 * n.L; let v = 1 - sstep(.45 * Rh, Rh, Math.hypot(n.x - Fo.x, n.z - Fo.z));
        if (n.tgt === P && v < .8) v = .8;
        if (v > ht) ht = v;
      }
      if ((S.danger || 0) >= 1 && ht < .6) ht = .6;
      if (P.L >= 8 && P.sprinting && ht < .5) ht = .5;
      if (hunters > hunterPrev) duck(.45, .5);         // game.js plays the hunter's aggro roar now
    }
    hunterPrev = hunters; hushT = ht;
  }

  function duck(depth, hold) {
    if (depth > duckD) duckD = depth; if (hold > duckH) duckH = hold;
    if (built) try { setT(duckG.gain, 1 - duckD, .03); } catch (e) {}
  }

  /* ---- event voices: 6 slots, created per call, disconnected when they end ---- */
  function voice(kind, x, z, L, pm, delay, panOff, key, ans) {
    if (!ready()) return false;
    const now = ctx.currentTime; let si = -1;
    for (let i = 0; i < 6; i++) if (now > slots[i].until) { si = i; break; }
    if (si < 0) return false;
    listen();
    const Fo = G.focus, dx = x - Fo.x, dz = z - Fo.z, d = Math.max(.01, Math.hypot(dx, dz));
    const pan = clamp(panOf(dx, dz, d) + panOff, -1, 1), front = (dx * LX + dz * LZ) / d, t0 = now + delay;
    const nodes = [], mk = n => { nodes.push(n); return n; };
    const mg = v => mk(gainN(v)), mf = (t, f, q) => mk(filt(t, f, q));
    const mo = (type, f) => { const o = mk(ctx.createOscillator()); o.type = type; o.frequency.value = f; return o; };
    const mn = () => { const n = mk(ctx.createBufferSource()); n.buffer = A.noiseBuf; n.loop = true; return n; };
    const srcs = [];
    let dur, peak, cut, q = .7, att, hold, rel;
    if (kind === 'thunder') {
      dur = 2.5 + Math.min(3, d / 400); const a = clamp(1 - d / 2000, 0, 1); peak = .35 * (.35 + .65 * a);
      cut = d < 250 ? 900 : 400; att = d < 250 ? .02 : .35; hold = dur * .2; rel = dur * .75;
    } else {
      const far = Math.max(70, (W.fog || 44) * 1.5), a = clamp(1 - d / far, 0, 1);
      cut = (600 + 5400 * a * a) * (front < -.2 ? .7 : 1) * (1 - .7 * fog);
      if (kind === 'roar') { dur = clamp(.7 + L * .12, .8, 2.2); peak = .22; cut = Math.max(700, cut); att = .08; hold = dur * .4; rel = dur * .5; }
      else if (key === 'para') { dur = 2; peak = .14; att = .25; hold = .8; rel = .9; }
      else { dur = clamp(.45 + L * .07, .5, 1.4); peak = .16; q = 3; att = .06; hold = dur * .4; rel = dur * .55; }
      peak *= .15 + .85 * a * a;
    }
    const lp = mf('lowpass', cut, q), env = mg(0), pn = mk(panN());
    lp.connect(env); env.connect(pn); pn.connect(evtLP); if (pn.pan) pn.pan.value = pan;
    env.gain.setValueAtTime(0, now); env.gain.setValueAtTime(.0001, t0); env.gain.linearRampToValueAtTime(peak, t0 + att);
    env.gain.setValueAtTime(peak, t0 + att + hold); env.gain.exponentialRampToValueAtTime(.0001, t0 + att + hold + rel);
    if (kind === 'thunder') {
      const n = mn(), gb = mf('bandpass', 350, .7), gg = mg(.5); srcs.push(n);
      lp.frequency.setValueAtTime(cut, t0); lp.frequency.exponentialRampToValueAtTime(120, t0 + dur);
      n.connect(lp); n.connect(gb); gb.connect(gg); gg.connect(env);
      if (d < 250) {
        const c = mn(), hp = mf('highpass', 1500, .7), ce = mg(0); srcs.push(c);
        ce.gain.setValueAtTime(0, now); ce.gain.setValueAtTime(.0001, t0); ce.gain.linearRampToValueAtTime(.25, t0 + .002);
        ce.gain.setValueAtTime(.25, t0 + .042); ce.gain.exponentialRampToValueAtTime(.0001, t0 + .3);
        c.connect(hp); hp.connect(ce); ce.connect(pn);
        thDuckT = delay;                                  // duck when the crack arrives
      }
    } else if (kind === 'roar') {
      const f0 = clamp(520 / Math.pow(L, .75), 60, 520) * pm, trem = mg(.7), lfo = mo('sine', 24), lg = mg(.3);
      lfo.connect(lg); lg.connect(trem.gain); srcs.push(lfo); trem.connect(lp);
      for (let i = 0; i < 3; i++) {
        const mul = i === 0 ? 1 : i === 1 ? 1.5 : .5, o = mo('sawtooth', f0 * mul * 1.2), g = mg(i === 0 ? .5 : .26);
        o.frequency.setValueAtTime(f0 * mul * 1.2, t0); o.frequency.exponentialRampToValueAtTime(f0 * mul * .7, t0 + dur);
        o.connect(g); g.connect(trem); srcs.push(o);
      }
      const n = mn(), bp = mf('bandpass', f0 * 5, .8), ng = mg(.5); n.connect(bp); bp.connect(ng); ng.connect(trem); srcs.push(n);
      if (bedD < .35) bedD = .35; if (bedH < delay + dur) bedH = delay + dur;   // our own roar dips the beds
    } else if (key === 'para') {
      const sum = mg(1), b1 = mf('bandpass', 440, 5), b2 = mf('bandpass', 880, 6), vib = mo('sine', 4.5), vg = mg(3);
      vib.connect(vg); srcs.push(vib);
      for (let i = 0; i < 2; i++) { const o = mo('sawtooth', (i ? 197 : 98) * pm); vg.connect(o.frequency); o.connect(b1); o.connect(b2); srcs.push(o); }
      b1.connect(sum); b2.connect(sum); sum.connect(lp);
    } else {
      const f0 = clamp(380 / Math.pow(L, .55), 110, 520) * pm;
      for (let i = 0; i < 2; i++) {
        const f = f0 * (i ? 1.5 : 1), o = mo('triangle', f), g = mg(i ? .25 : .5);
        o.frequency.setValueAtTime(f * .92, t0); o.frequency.exponentialRampToValueAtTime(f * 1.1, t0 + .35 * dur); o.frequency.exponentialRampToValueAtTime(f * .86, t0 + dur);
        o.connect(g); g.connect(lp); srcs.push(o);
      }
    }
    const end = t0 + dur + .1;
    for (let i = 0; i < srcs.length; i++) { srcs[i].start(t0); srcs[i].stop(end); }
    srcs[0].onended = () => { for (let i = 0; i < nodes.length; i++) try { nodes[i].disconnect(); } catch (e) {} };
    slots[si].until = now + delay + dur + .3; fired++;
    if (!ans) { last.kind = kind; last.key = key || ''; last.d = d; last.pan = pan; last.front = front; last.gain = peak; last.cutoff = cut; last.delay = delay; }
    return true;
  }

  /* ---- distant calls from real animals ---- */
  function inRing(n) { for (let i = 0; i < 4; i++) if (ring[i].n === n && tA - ring[i].t < 25) return true; return false; }
  function gather() {
    const Fo = G.focus, L = Fo.L || P.L || 1, near = Math.max(12, 4 * L), far = Math.max(70, (W.fog || 44) * 1.5), list = G.npcs;
    herdN = roarN = 0;
    for (let i = 0; i < list.length; i++) {
      const n = list[i]; if (!n || !n.alive || n.dead || n.nest || !n.sp) continue;
      const d = Math.hypot(n.x - Fo.x, n.z - Fo.z); if (d <= near || d >= far || inRing(n)) continue;
      if (n.sp.diet === 'h' && n.L >= 1.5 && (n.st === 'idle' || n.st === 'walk' || n.st === 'feed')) herdN = keep(herdC, herdN, n);
      else if (n.sp.diet === 'c' && n.L >= 2 && n.tgt !== P && (n.st === 'idle' || n.st === 'walk')) roarN = keep(roarC, roarN, n);
    }
  }
  function keep(arr, c, n) { if (c < 8) arr[c] = n; else { const j = Math.floor(Math.random() * (c + 1)); if (j < 8) arr[j] = n; } return c + 1; }
  function pickW(arr, c) {
    const k = Math.min(c, 8); let tot = 0; for (let i = 0; i < k; i++) tot += arr[i].L;
    let r = Math.random() * tot; for (let i = 0; i < k; i++) { r -= arr[i].L; if (r <= 0) return arr[i]; } return arr[k - 1];
  }
  function callFrom(kind, n) {
    if (!voice(kind, n.x, n.z, n.L, 1, 0, 0, n.key, false)) return false;
    ring[ringI].n = n; ring[ringI].t = tA; ringI = (ringI + 1) % 4;
    if (kind === lastKind) kindRun++; else { lastKind = kind; kindRun = 1; }
    if (kind === 'herd' && Math.random() < .45) {
      let mate = null; const list = G.npcs;
      for (let i = 0; i < list.length; i++) { const o = list[i]; if (o && o !== n && o.alive && !o.dead && o.key === n.key && Math.hypot(o.x - n.x, o.z - n.z) < 30) { mate = o; break; } }
      const dl = rnd(.4, 1);
      if (mate) voice('herd', mate.x, mate.z, mate.L, 1.07, dl, 0, mate.key, true);
      else voice('herd', n.x, n.z, n.L, 1.07, dl, Math.random() < .5 ? -.15 : .15, n.key, true);
    }
    return true;
  }
  function autoCall() {
    gather();
    if (!herdN && !roarN) { callT = 3; return; }
    let kind = herdN && roarN ? (Math.random() < (N > .5 ? .5 : .3) ? 'roar' : 'herd') : herdN ? 'herd' : 'roar';
    if (kind === lastKind && kindRun >= 2 && (kind === 'herd' ? roarN : herdN)) kind = kind === 'herd' ? 'roar' : 'herd';
    callT = callFrom(kind, kind === 'herd' ? pickW(herdC, herdN) : pickW(roarC, roarN)) ? (N > .5 ? rnd(8, 15) : rnd(5, 10)) : 2;
  }
  function thunderAt(x, z) {
    if (!ready()) return false;
    const Fo = G.focus, d = Math.hypot(x - Fo.x, z - Fo.z);
    return voice('thunder', x, z, 1, 1, Math.min(d / 343, 4), 0, '', false);
  }

  /* ---- 10 Hz: move every parameter ---- */
  function tick(st) {
    listen();
    const Fo = G.focus, L = Fo.L || P.L || 1, ks = 1 - Math.exp(-st / 1.5);
    F += (FR - F) * ks; Sh += (SR - Sh) * ks; N += (sstep(.25, .75, W.night || 0) - N) * ks;
    if (storm && rainT < .85) rainT = .85;
    rain += (rainT - rain) * (1 - Math.exp(-st / 3));
    hush += (hushT - hush) * (1 - Math.exp(-st / (hushT > hush ? .6 : 2.5)));
    if (duckH > 0) duckH -= st; else duckD *= Math.exp(-st);
    if (bedH > 0) bedH -= st; else bedD *= Math.exp(-st);
    if (thDuckT >= 0) { thDuckT -= st; if (thDuckT < 0) duck(.5, .3); }
    if (roarHold > 0) roarHold -= st;
    if (hush > .5) chorus = 0;
    if (hushT < .1 && roarHold <= 0) quietT += st; else quietT = 0;
    if (chorus < 1 && quietT >= 4) chorus = Math.min(1, chorus + .2 * st);

    const gust = sstep(-.5, .5, G.n2(tA * .09, 17.3)), small = 1 - sstep(1, 6, L), big = sstep(1, 10, L);
    phase += TAU / period * st;
    if (phase >= TAU) { phase -= TAU; period = lerp(2.8, 5.5, big) * rnd(.85, 1.15); }
    const sw = Math.max(0, Math.sin(phase)), lap = .3 + .7 * sw * sw, calm = (1 - hush) * chorus;
    tgt.conifer = .05 * F * (.55 + .45 * gust) * (1 - .4 * rain);
    tgt.plains = .04 * (1 - F) * (.5 + .5 * gust) * (1 + .5 * open);
    tgt.shore = .055 * Sh * lap;
    tgt.frogs = .03 * N * Sh * calm;
    tgt.crickets = .014 * N * (.35 + .65 * Sh) * calm;
    tgt.rain = .07 * rain * (.7 + .3 * F);

    if (frogT > 0) frogT -= st;
    if (frogOn && frogT <= 0) frogOn = false;
    else if (!frogOn && Math.random() < .25) { frogOn = true; frogT = rnd(.35, .6); setT(frogOsc.frequency, rnd(280, 360), .01); }
    crickT -= st; if (crickT <= 0) { crickOn = !crickOn; crickT = crickOn ? .3 : rnd(.4, 1.2); }

    for (let i = 0; i < 6; i++) setT(bed[BEDS[i]].gain, tgt[BEDS[i]], .25);
    setT(conLP.frequency, 900 + 1700 * gust, .25); setPan(conPan, .35 * G.n2(tA * .07, 11), .25);
    setT(plLP.frequency, 300 + 220 * gust + 900 * small, .25);
    const wp = clamp(WX * -LZ + WZ * LX, -1, 1) * .85 * .7;
    setT(shBP.frequency, lerp(900, 380, big), .25); setPan(shPan, wp, .25); setPan(frogPan, wp, .25);
    setT(frogGateG.gain, frogOn ? 1 : 0, .03); setT(crickGateG.gain, crickOn ? 1 : 0, .03);
    setT(rainPk.gain, 6 * F, .25);
    setT(bedBus.gain, (1 - .6 * hush) * (1 - bedD), .1); setT(duckG.gain, 1 - duckD, .1);
    setT(modeG.gain, MODE_LV[mode] === undefined ? 1 : MODE_LV[mode], .8);
    setT(evtLP.frequency, Math.max(2400, 12000 * (1 - .8 * fog)), .25);
    A.mix.wind = .35; heldWind = true;                    // our beds replace the core's plain wind

    if (mode === 'play' || mode === 'intro' || mode === 'title') {
      callT -= st;
      if (callT <= 0) { if (hush > .3) callT = 1; else autoCall(); }
    }
    if (storm) {
      rumbleT -= st;
      if (rumbleT <= 0) { rumbleT = rnd(10, 24); if (tA - lastBolt > 10) { const a = rnd(0, TAU), d = rnd(400, 1500); thunderAt(Fo.x + Math.cos(a) * d, Fo.z + Math.sin(a) * d); } }
    }
  }

  function guard(e) {
    if (++errs >= 4 && !broken) { broken = true; try { levelG.gain.value = 0; } catch (x) {} if (heldWind) { A.mix.wind = 1; heldWind = false; } }
    m.log('error:', e && e.message);
  }

  m.on('audio', () => ensure());
  m.on('frame', (dt, md) => {
    if (broken) return;
    mode = md;
    if (!built) { if (!A.ctx) return; ensure(); if (!built) return; }
    if (ctx.state !== 'running') return;
    if (A.muted) { acc10 = acc4 = acc2 = 0; return; }
    if (level() === 'off') { acc10 = acc4 = acc2 = 0; for (let i = 0; i < 6; i++) tgt[BEDS[i]] = 0; return; }
    tA += dt; acc10 += dt; acc4 += dt; acc2 += dt;
    try {
      if (acc2 >= .5) { acc2 = 0; sense(); }
      if (acc4 >= .25) { acc4 = 0; scan(); }
      if (acc10 >= .1) { const st = Math.min(acc10, .5); acc10 = 0; tick(st); }
    } catch (e) { guard(e); }
  });
  m.on('enter', continued => {
    callT = rnd(3, 5); hush = hushT = 0; hunterPrev = 0; duckD = duckH = bedD = bedH = 0; thDuckT = -1;
    chorus = 1; quietT = 0; roarHold = 0; lastKind = ''; kindRun = 0;
    for (let i = 0; i < 4; i++) { ring[i].n = null; ring[i].t = -99; }
    if (!continued) { rain = rainT = 0; storm = false; fog = 0; }
  });
  m.on('roar', () => {
    const h = .6 + .05 * P.L; duck(.75, h); roarHold = h; chorus = 0;
  });
  m.on('feat', (id, data) => {
    const v = clamp(+data || 0, 0, 1);
    if (id === 'weather:rain') rainT = v;
    else if (id === 'weather:storm') { rainT = Math.max(v, .85); storm = true; }
    else if (id === 'weather:clear') { rainT = 0; storm = false; fog = 0; }
    else if (id === 'weather:fog') fog = v;
    else if (id === 'weather:lightning' && data && isFinite(data.x) && isFinite(data.z)) {
      lastBolt = tA; try { thunderAt(+data.x, +data.z); } catch (e) { guard(e); }
    }
  });

  /* ---- debug handle for tests ---- */
  const r3 = v => Math.round(v * 1000) / 1000;
  const snap = () => ({ kind: last.kind, key: last.key, d: r3(last.d), pan: r3(last.pan), front: r3(last.front), gain: r3(last.gain), cutoff: r3(last.cutoff), delay: r3(last.delay) });
  window.__soundscape = {
    state() {
      const beds = {}; let v = 0, busy = 0, now = built ? ctx.currentTime : 0;
      for (const k of BEDS) { beds[k] = r3(tgt[k]); if (tgt[k] > .002) v++; }
      for (let i = 0; i < 6; i++) if (now <= slots[i].until) busy++;
      return { ctx: A.state ? A.state() : 'none', level: level(), built, beds, F: r3(F), S: r3(Sh), N: r3(N), rain: r3(rain), storm, fog: r3(fog),
        hush: r3(hush), duck: r3(1 - duckD), voices: v + busy, slots: busy, fired, chorus: r3(chorus), last: snap() };
    },
    call(kind, npc) {
      try {
        if (!npc) { gather(); npc = kind === 'roar' ? (roarN ? pickW(roarC, roarN) : null) : (herdN ? pickW(herdC, herdN) : null); }
        return npc && callFrom(kind === 'roar' ? 'roar' : 'herd', npc) ? snap() : null;
      } catch (e) { guard(e); return null; }
    },
    thunder(x, z) { try { return thunderAt(x, z) ? snap() : null; } catch (e) { guard(e); return null; } },
    goto(kind) {
      const Wl = G.WATER;
      for (let r = 40; r <= 4000; r += 37) for (let a = 0; a < TAU; a += .4) {
        const x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r, h = G.height(x, z), f = G.forest(x, z);
        let ok = false;
        if (kind === 'forest') ok = f > .45 && h > Wl + 3;
        else if (kind === 'plain') ok = f < -.3 && h > Wl + 3;
        else if (kind === 'shore' && h > Wl + .2 && h < Wl + 1.2) {
          for (let k = 0; k < 8 && !ok; k++) { const b = k * TAU / 8; ok = G.height(x + Math.cos(b) * 3, z + Math.sin(b) * 3, 2) < Wl || G.height(x + Math.cos(b) * 6, z + Math.sin(b) * 6, 2) < Wl; }
        }
        if (ok) { G.placePlayer(x, z); return [r3(x), r3(z)]; }
      }
      return null;
    }
  };
});
