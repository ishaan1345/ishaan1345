'use strict';
/* Tyrant Lizard · screen-fx — sprinting pulls bone-white wind streaks past your dinosaur, every meal warms the screen
   edges with ember gold, a big bite snaps the edges in, and a hunting predator sinks them into dusk-dark.
   One quiet layer under the markers and HUD; never on the dinosaur, never touching the camera. */
G.mod('screen-fx', m => {
  const { clamp, lerp, sstep, rnd } = G, P = G.P, S = G.S, W = G.world;
  const getFx = m.setting({ key: 'fx', label: 'Screen effects', values: ['On', 'Soft', 'Off'], def: 'On', onChange: () => { setMul = mulOf(); } });
  const mulOf = () => { const v = getFx(); return v === 'Off' ? 0 : v === 'Soft' ? .55 : 1; };
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduce = !!(mq && mq.matches), setMul = mulOf();
  if (mq && mq.addEventListener) mq.addEventListener('change', e => { reduce = e.matches; });

  m.css(
    '.m-screen-fx{position:fixed;inset:0;pointer-events:none;overflow:hidden;contain:strict;--x:50%;--y:55%}' +
    '.m-screen-fx canvas{position:absolute;left:0;top:0;width:100%;height:100%}' +
    '.m-screen-fx i{position:absolute;inset:-8%;opacity:0;visibility:hidden;will-change:opacity,transform}' +
    '.m-screen-fx .sfx-dark{background:radial-gradient(ellipse farthest-corner at var(--x) var(--y),rgba(13,18,16,0) 46%,rgba(13,18,16,.5) 74%,rgba(13,18,16,.92) 100%)}' +
    '.m-screen-fx .sfx-gold{background:radial-gradient(ellipse farthest-corner at var(--x) var(--y),rgba(242,176,60,0) 52%,rgba(242,176,60,.4) 76%,rgba(255,214,120,.9) 100%)}'
  );

  /* ---- layer: one root straight after the WebGL canvas, so it sits under #ov, the HUD and the pause screen ---- */
  const root = document.createElement('div'); root.className = 'm-screen-fx'; root.hidden = true;
  const cv = document.createElement('canvas'); cv.className = 'sfx-streaks';
  const elDark = document.createElement('i'); elDark.className = 'sfx-dark';
  const elGold = document.createElement('i'); elGold.className = 'sfx-gold';
  root.appendChild(cv); root.appendChild(elDark); root.appendChild(elGold);
  const gl = document.getElementById('gl');
  if (gl && gl.parentNode) gl.parentNode.insertBefore(root, gl.nextSibling); else document.body.insertBefore(root, document.body.firstChild);
  const ctx = cv.getContext ? cv.getContext('2d') : null;

  /* ---- state: plain numbers, nothing allocated per frame ---- */
  const NP = 28, pool = [];
  for (let i = 0; i < NP; i++) pool.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, len: 0, life: 1, t: 0, w: 1 });
  let vw = 390, vh = 844, dpr = 1;
  let I = 0, dark = 0, huntA = 0, punch = 0, gold = 0, goldRise = 0, goldPeak = 0, goldTau = .35;
  let Dx = 195, Dy = 490, Ux = 0, Uy = 1, Lpx = 40, haveD = false;
  let pulses = 0, punches = 0, realSprint = 0, bigBloom = 0, lastBloomStage = -1, lastPunchT = -9, clock = 0, active = 0;
  let dirty = false, shownGold = -1, shownDark = -1, shownPunchT = false, cxs = -1, cys = -1, rootOn = false, streakStyle = '';
  const holds = { sprint: 0, hunted: 0, gold: 0, punch: 0 };

  function sizeCanvas() {
    vw = G.vw || innerWidth || 390; vh = G.vh || innerHeight || 844;
    dpr = Math.min(window.devicePixelRatio || 1, G.quality ? 1.5 : 1);
    cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
    if (ctx) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineCap = 'round'; streakStyle = ''; }
    dirty = false;
  }
  sizeCanvas();

  function clearAll() {
    for (let i = 0; i < NP; i++) pool[i].on = false;
    active = 0; I = dark = huntA = punch = gold = goldRise = goldPeak = 0; haveD = false;
    holds.sprint = holds.hunted = holds.gold = holds.punch = 0;
    if (ctx && dirty) { ctx.clearRect(0, 0, vw, vh); dirty = false; }
    paintEdges();
  }
  function setRoot(on) { if (rootOn !== on) { rootOn = on; root.hidden = !on; } }

  /* write opacity/transform only when the rounded value changes; hide elements at 0 */
  function paintEdges() {
    const g = Math.round(gold * 100) / 100, d = Math.round(Math.min(.85, dark) * 100) / 100;
    if (g !== shownGold) { shownGold = g; elGold.style.opacity = g; elGold.style.visibility = g > 0 ? 'visible' : 'hidden'; }
    if (d !== shownDark) { shownDark = d; elDark.style.opacity = d; elDark.style.visibility = d > 0 ? 'visible' : 'hidden'; }
    if (punch > .005) {
      const sk = (typeof G.opts.shake === 'number' ? G.opts.shake : 1) * (reduce ? 0 : 1);
      elDark.style.transform = 'scale(' + (1 - .06 * punch * sk).toFixed(3) + ')'; shownPunchT = true;
    } else if (shownPunchT) { shownPunchT = false; elDark.style.transform = ''; }
  }

  /* ---- events ---- */
  m.on('enter', () => { try { lastBloomStage = -1; lastPunchT = -9; clearAll(); setRoot(S.mode === 'play' && setMul > 0); } catch (e) { } });
  m.on('mode', mode => { try { if (mode !== 'play') { clearAll(); setRoot(false); } else setRoot(setMul > 0); } catch (e) { } });
  m.on('pause', () => { try { setRoot(false); } catch (e) { } });
  m.on('resume', () => { try { setRoot(S.mode === 'play' && setMul > 0); } catch (e) { } });
  m.on('death', () => { try { clearAll(); } catch (e) { } });
  m.on('resize', () => { try { sizeCanvas(); } catch (e) { } });
  m.on('quality', () => { try { sizeCanvas(); } catch (e) { } });

  function flashMul() { return (typeof G.opts.flash === 'number' ? G.opts.flash : 1) * setMul * (reduce ? .6 : 1); }

  function doPulse(gain) {
    let peak = clamp(.12 + 1.5 * Math.sqrt(Math.max(0, gain)), .18, .7);
    if (gold > .1) peak = Math.min(.75, Math.max(peak, gold + .08));
    goldTau = .35;
    if (S.g >= 1 && !S.apex && lastBloomStage !== S.stage) { lastBloomStage = S.stage; peak = .95; goldTau = .7; bigBloom++; }
    goldPeak = peak * flashMul(); goldRise = reduce ? .25 : .09; pulses++;
  }
  m.on('eat', gain => { try { if (setMul > 0 && S.mode === 'play') doPulse(+gain || 0); } catch (e) { } });

  function doPunch(rho, legend, killing) {
    let k = clamp((rho - .35) / .85, 0, 1);
    if (legend) k = Math.max(k, .8);
    if (killing) k = Math.min(1, k + .15);
    if (k < .2 || clock - lastPunchT < .6) return;
    lastPunchT = clock; punches++;
    punch = Math.max(punch, (.45 + .45 * k) * flashMul());
  }
  m.on('bite', (npc, dmg) => { try { if (setMul > 0 && S.mode === 'play' && npc) doPunch(G.rhoOf(npc), npc.legend, dmg >= npc.hp); } catch (e) { } });

  /* ---- per frame ---- */
  m.on('frame', (dt, mode, sdt) => {
    if (setMul === 0 || mode !== 'play') {
      if (rootOn || I || gold || dark || punch) { clearAll(); setRoot(false); }
      return;
    }
    if (!rootOn) setRoot(true);
    clock += dt;
    for (const k in holds) if (holds[k] > 0) holds[k] -= dt;

    /* where the dinosaur is on screen, and which way it runs */
    vw = G.vw || vw; vh = G.vh || vh;
    let p = G.project(P.x, P.y + .45 * P.L, P.z), tx = vw * .5, ty = vh * .58;
    if (p) { tx = p.x; ty = p.y; }
    if (!haveD) { Dx = tx; Dy = ty; haveD = true; } else { const e = Math.min(1, dt * 8); Dx += (tx - Dx) * e; Dy += (ty - Dy) * e; }
    const sx = Math.sin(P.th), sz = Math.cos(P.th);
    p = G.project(P.x + sx * P.L, P.y + .45 * P.L, P.z + sz * P.L);
    let qx = 0, qy = 0;
    if (p) { qx = p.x - tx; qy = p.y - ty; }
    let ql = Math.sqrt(qx * qx + qy * qy);
    if (ql < 2) { qx = sx; qy = sz * .6; ql = Math.sqrt(qx * qx + qy * qy) || 1; }
    Ux = qx / ql; Uy = qy / ql;
    p = G.project(P.x + P.L, P.y + .45 * P.L, P.z);
    Lpx = clamp(p ? Math.abs(p.x - tx) : 40, 20, .6 * vh);
    const cx = Math.round((8 + 100 * Dx / vw) / 1.16), cy = Math.round((8 + 100 * Dy / vh) / 1.16);
    if (cx !== cxs || cy !== cys) { cxs = cx; cys = cy; root.style.setProperty('--x', cx + '%'); root.style.setProperty('--y', cy + '%'); }

    /* 1) sprint streaks */
    const sprinting = (P.sprinting || P.lust > 0) && !P.swim && P.v > P.run * 1.1 && !P.dead;
    let want = sprinting ? clamp((P.v / P.run - 1.05) / .35, 0, 1) : 0;
    if (holds.sprint > 0) want = 1; else if (sprinting) realSprint++;
    if (reduce) want = 0;
    I += (want * setMul - I) * Math.min(1, dt / (want * setMul > I ? .3 : .2));
    if (I < .002) I = 0;
    const bl = holds.sprint > 0 ? P.run * 1.45 / P.L : clamp(P.v / P.L, 1, 10);
    const nMax = G.quality === 0 ? 12 : G.portrait ? 22 : 26;
    const want_n = Math.round(nMax * I);
    const rx = Math.max(.2 * vw, Lpx), ry = Math.max(.12 * vh, .75 * Lpx);
    const wide = Math.max(vw, vh), nx = -Uy, ny = Ux;
    for (let tries = 0, spawned = 0; active < want_n && spawned < 3 && tries < 12; tries++) {
      let slot = null;
      for (let i = 0; i < NP; i++) if (!pool[i].on) { slot = pool[i]; break; }
      if (!slot) break;
      const f = rnd(-.25, .65) * vh, s = rnd(-.6, .6) * wide;
      const x = Dx + Ux * f + nx * s, y = Dy + Uy * f + ny * s;
      const ex = (x - Dx) / rx, ey = (y - Dy) / ry;
      if (ex * ex + ey * ey < 1.3225 || x < -40 || x > vw + 40 || y < -40 || y > vh + 40) continue;
      const sp = vh * (.6 + .08 * bl) * rnd(.85, 1.15);
      slot.on = true; slot.x = x; slot.y = y; slot.vx = -Ux * sp; slot.vy = -Uy * sp;
      slot.len = vh * (.05 + .07 * I) * rnd(.7, 1.3); slot.life = rnd(.28, .45); slot.t = 0;
      slot.w = clamp(.8 + P.L * .12, 1, 2.4); active++; spawned++;
    }
    if (ctx && (active > 0 || dirty)) {
      ctx.clearRect(0, 0, vw, vh); dirty = false;
      const ember = P.lust > 0, base = (ember ? .55 : .42) * (1 - .45 * W.night) * setMul;
      const style = ember ? '#f2b03c' : '#f3ead8';
      if (streakStyle !== style) { streakStyle = style; ctx.strokeStyle = style; }
      for (let i = 0; i < NP; i++) {
        const s = pool[i]; if (!s.on) continue;
        s.x += s.vx * sdt; s.y += s.vy * sdt; s.t += dt;
        if (s.t > s.life) { s.on = false; active--; continue; }
        const ex = (s.x - Dx) / rx, ey = (s.y - Dy) / ry;
        const a = base * Math.min(1, s.t / (.15 * s.life)) * Math.min(1, (s.life - s.t) / (.3 * s.life)) * sstep(1, 1.4, Math.sqrt(ex * ex + ey * ey));
        if (a < .01) continue;
        ctx.globalAlpha = a; ctx.lineWidth = s.w;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + Ux * s.len, s.y + Uy * s.len); ctx.stroke();
        dirty = true;
      }
      ctx.globalAlpha = 1;
    }

    /* 2) golden feeding pulse */
    if (holds.gold > 0) { gold = .6 * setMul; goldRise = 0; }
    else {
      if (goldRise > 0) { const step = Math.min(goldRise, dt), left = goldRise; gold = lerp(gold, goldPeak, step / left); goldRise -= step; }
      gold *= Math.exp(-dt / goldTau);
      if (gold < .003) gold = 0;
    }

    /* 3) dark edge: hunted plus punch */
    let h = S.danger >= 1 ? .5 : S.danger >= .5 ? .2 : 0;
    h *= (1 - .3 * W.night) * setMul;
    if (holds.hunted > 0) h = .5 * setMul;
    huntA += (h - huntA) * Math.min(1, dt * (h > huntA ? 1.5 : .8));
    if (huntA < .003) huntA = 0;
    if (holds.punch > 0) punch = setMul; else punch *= Math.exp(-dt * 9);
    if (punch < .005) punch = 0;
    dark = huntA + punch * .6;
    if (h >= .5 && !reduce && huntA > 0) dark += .05 * Math.sin(S.stats.time * 5) * setMul;
    paintEdges();
  });

  /* ---- debug handle, so tests can trigger rare events ---- */
  const r3 = v => Math.round(v * 1000) / 1000;
  window.__screen_fx = {
    state: () => ({ on: rootOn, mode: S.mode, I: r3(I), streaks: active, dark: r3(Math.min(.85, dark)), gold: r3(gold), punch: r3(punch), pulses, punches, bloom: bigBloom, realSprint, cx: cxs, cy: cys, reduce, set: getFx() }),
    pulse: g => { try { doPulse(+g || 0); } catch (e) { } },
    punch: k => { try { lastPunchT = -9; doPunch(.35 + .85 * clamp(+k || 0, 0, 1), false, false); } catch (e) { } },
    hold: (kind, secs) => { if (kind in holds) holds[kind] = +secs || 0; }
  };
});
