'use strict';
/* Tyrant Lizard · quests — Instincts: three short urges at a time that suit your size and the land
   around you (swallow prey whole, fell a tree, scatter a herd, swim, steal a kill, outlast a hunter).
   Each one answered pays a burst of growth; finishing the set pays a surge that grows with the streak.
   A one-line tracker shows the urge nearest done; the 'Instincts' pause page lists all three. */
G.mod('quests', m => {
  const P = G.P, S = G.S, W = G.world, { clamp } = G;
  const run = m.run({ set: [], sets: 0, streak: 0, done: 0, swum: 0 });   // per life
  const prof = m.profile({ best: 0, told: 0 });                          // per device
  const IDLE = 120;                                                      // seconds before an untouched urge gives way

  /* ---- the catalogue. ok(c) says whether the urge suits this moment; make(c) fills need, text ---- */
  const lower = name => (name.indexOf(' ') >= 0 || name === 'Lizard') ? name.toLowerCase() : name;
  const art = name => (/^[aeiou]/i.test(name) ? 'an ' : 'a ') + lower(name);
  const CAT = {
    swallow: { w: 3, ok: () => true, make: g => { g.n = 3; g.t = 'Swallow 3 whole'; g.r = .05; } },
    kills:   { w: 2, ok: () => true, make: g => { g.n = S.stage < 2 ? 3 : 2; g.t = 'Make ' + g.n + ' kills'; g.r = .05; } },
    meals:   { w: 1.5, ok: () => true, make: g => { g.n = 6; g.t = 'Eat 6 mouthfuls'; g.r = .04; } },
    prey:    { w: 3, ok: c => !!c.prey, make: (g, c) => { g.n = 1; g.s = c.prey; g.t = 'Kill ' + art(G.SP[c.prey].name); g.r = .07; } },
    big:     { w: 1.5, ok: () => true, make: g => { g.n = 1; g.t = 'Kill one your size'; g.r = .08; } },
    hunter:  { w: 1, ok: () => S.stage >= 1, make: g => { g.n = 1; g.t = 'Kill a predator'; g.r = .09; } },
    giant:   { w: 1.5, ok: () => S.stage <= 4, make: g => { g.n = 3; g.t = 'Land 3 bites on giants'; g.r = .06; } },
    roar:    { w: 2, ok: () => true, make: g => { g.n = S.stage ? 3 : 2; g.t = 'Stun ' + g.n + ' with one roar'; g.r = .06; } },
    tree:    { w: 3, ok: c => c.trees && P.L > 5.5, make: g => { g.n = S.stage >= 4 ? 2 : 1; g.t = g.n > 1 ? 'Fell 2 trees' : 'Fell a tree'; g.r = .06; } },
    swim:    { w: 2, ok: c => c.water, make: g => { g.n = Math.round(Math.max(10, 3 * P.L) / 5) * 5; g.t = 'Cross ' + g.n + ' m of water'; g.r = .06; g.heal = 1; } },
    scav:    { w: 1.5, ok: () => S.stage >= 1, make: g => { g.n = 1; g.t = 'Eat from another\'s kill'; g.r = .06; } },
    nest:    { w: 2, ok: () => S.stage <= 2, make: g => { g.n = 1; g.t = 'Raid a nest'; g.r = .05; } },
    survive: { w: 1.5, ok: () => S.stage <= 4, make: g => { g.n = 1; g.t = 'Outlast a hunter'; g.r = .07; g.heal = 1; } },
    night:   { w: 3, ok: c => c.night, make: g => { g.n = 1; g.t = 'Kill by moonlight'; g.r = .08; } }
  };
  const FIRST = ['swallow', 'meals', 'nest', 'roar'];                    // a hatchling's first set: things it can do at once
  const KEYS = Object.keys(CAT);

  /* what is around the player right now (called only when urges are drawn, never per frame) */
  const ctx = { prey: '', trees: false, water: false, night: false };
  function survey() {
    ctx.night = W.night > .3 || (W.time > .45 && W.time < .95);
    ctx.water = false; const R = Math.max(30, W.fog * .7);
    for (let i = 0; i < 24 && !ctx.water; i++) { const a = i * 2.4, r = R * (.25 + (i % 4) * .25); if (G.height(P.x + Math.sin(a) * r, P.z + Math.cos(a) * r, 1) < G.WATER - .3 * P.L) ctx.water = true; }
    ctx.trees = false; const tk = G.trunks || [];
    for (let i = 0; i < tk.length && !ctx.trees; i++) { const t = tk[i]; if (Math.abs(t.x - P.x) < R && Math.abs(t.z - P.z) < R && !G.isFelled(t)) ctx.trees = true; }
    ctx.prey = ''; let bd = 1e9;
    for (const n of G.npcs || []) {
      if (n.dead || n.nest || n.ally || !n.sp || n.sp.temper === 'titan' || !G.SP[n.key]) continue;
      const rho = G.rhoOf(n); if (rho < .55 || rho > 1.6) continue;
      const d = Math.hypot(n.x - P.x, n.z - P.z); if (d < bd) { bd = d; ctx.prey = n.key; }
    }
    if (!ctx.prey) { const tab = (G.SPAWN && G.SPAWN[S.stage]) || [];
      for (const e of tab) { const sp = G.SP[e[0]]; if (!sp || sp.temper === 'titan') continue; const rho = sp.len * .86 * (sp.rk || 1) / P.L; if (rho >= .55 && rho <= 1.4) { ctx.prey = e[0]; break; } } }
  }
  const fits = g => { const c = CAT[g.k]; if (!c || !c.ok(ctx)) return false; if (g.k === 'prey') { const sp = G.SP[g.s]; return !!sp && sp.len * (sp.rk || 1) / P.L < 1.7; } return true; };

  function makeGoal(k) { const g = { k, n: 1, h: 0, d: 0, t: '', r: .05, heal: 0, s: '' }; CAT[k].make(g, ctx); return g; }
  function pickKey(avoid) {
    let tot = 0; for (const k of KEYS) if (avoid.indexOf(k) < 0 && CAT[k].ok(ctx)) tot += CAT[k].w;
    let r = Math.random() * tot;
    for (const k of KEYS) if (avoid.indexOf(k) < 0 && CAT[k].ok(ctx)) { r -= CAT[k].w; if (r <= 0) return k; }
    return 'meals';
  }
  const idle = [0, 0, 0];
  function drawSet() {
    survey(); run.set.length = 0; const used = [];
    const first = run.sets === 0 && S.stage === 0 && S.g < .5;
    for (let i = 0; i < 3; i++) {
      let k = first ? FIRST[Math.floor(Math.random() * FIRST.length)] : pickKey(used);
      if (used.indexOf(k) >= 0) k = pickKey(used);
      used.push(k); run.set.push(makeGoal(k)); idle[i] = 0;
    }
    run.swum = 0;
  }
  function reroll(i, why) {
    const used = []; for (const g of run.set) used.push(g.k);
    const g = makeGoal(pickKey(used)); run.set[i] = g; idle[i] = 0; if (g.k === 'swim') run.swum = 0;
    if (why) G.ui.note('The urge shifts', g.t, '');
    paint(true);
  }

  /* ---- progress and rewards ---- */
  let flashT = 0, flashTxt = '';
  function bump(k, amt, abs) {
    for (let i = 0; i < run.set.length; i++) {
      const g = run.set[i]; if (g.d || g.k !== k) continue;
      const h = abs ? Math.max(g.h, Math.min(g.n, amt)) : Math.min(g.n, g.h + amt);
      if (h === g.h) continue; g.h = h; idle[i] = 0;
      if (g.h >= g.n) complete(i); else paint(true);
    }
  }
  function complete(i) {
    const g = run.set[i]; g.d = 1; run.done++;
    const y = P.y + P.L * .6;
    G.feed(g.r, P.x, y, P.z, null);
    if (g.heal) P.hp = Math.min(P.maxHp, P.hp + P.maxHp * .4);
    try { G.fx.burst('glow', P.x, y, P.z, 12, Math.max(.3, P.L * .4)); } catch (e) {}
    G.emit('feat', 'quest:done', g.t);
    flashT = 2.6; flashTxt = g.t;
    let all = true; for (const q of run.set) if (!q.d) all = false;
    if (all) {
      run.sets++; run.streak++; if (run.streak > prof.best) prof.best = run.streak;
      const bonus = .07 + .02 * Math.min(4, run.streak - 1);
      G.feed(bonus, P.x, y + P.L * .3, P.z, null);
      try { G.audio.sting(); } catch (e) {}
      G.ui.note('Instincts answered', run.streak > 1 ? 'Streak ' + run.streak + ' · a surge of growth' : 'A surge of growth', 'gold');
      drawSet();
    } else G.ui.note('Instinct answered', g.t + (g.heal ? ' · wounds close' : ''), 'gold');
    paint(true);
  }

  /* ---- HUD chip: one line, the urge nearest done, three pips for the set ---- */
  m.css(`.m-quests.chip{max-width:min(64vw,300px)} .m-quests .qt{overflow:hidden;text-overflow:ellipsis;min-width:0}
.m-quests .qn{color:var(--bone-dim)} .m-quests .qp{display:inline-flex;gap:3px;margin-left:1px}
.m-quests .qp i{width:5px;height:5px;border:1px solid var(--ember);border-radius:1px;opacity:.75}
.m-quests .qp i.on{background:var(--ember);opacity:1}
.m-quests.chip.gold{animation:m-quests-glow 1.3s ease-out}
@keyframes m-quests-glow{from{background:rgba(242,176,60,.38)}to{background:rgba(13,18,16,.5)}}
@media (prefers-reduced-motion: reduce){.m-quests.chip.gold{animation:none}}
.m-quests-row{padding:8px 0;border-bottom:1px solid var(--line)} .m-quests-row .prow{border:0;padding:0 0 5px}
.m-quests-row .mbar{width:100%;display:block} .m-quests-row.done .prow{color:var(--bone)} .m-quests-row.done .prow b{color:var(--ember)}
.m-quests-row small{display:block;font-size:.82rem;letter-spacing:.08em;color:var(--bone-dim);margin-top:5px}`);
  const chip = m.hud('tl', 'chip'); chip.hidden = true;
  const lab = document.createElement('b'); lab.textContent = 'Instinct';
  const txt = document.createElement('span'); txt.className = 'qt';
  const cnt = document.createElement('span'); cnt.className = 'qn';
  const pips = document.createElement('span'); pips.className = 'qp'; const pip = [];
  for (let i = 0; i < 3; i++) { const p = document.createElement('i'); pips.appendChild(p); pip.push(p); }
  chip.appendChild(lab); chip.appendChild(txt); chip.appendChild(cnt); chip.appendChild(pips);
  const amount = g => g.k === 'swim' ? g.h + '/' + g.n + ' m' : g.h + '/' + g.n;
  let sI = -2, sH = -1, sMask = -1, sFlash = false;
  function paint(force) {
    const set = run.set, flashing = flashT > 0;
    let best = -1, bp = -1, mask = 0;
    for (let i = 0; i < set.length; i++) { const g = set[i]; if (g.d) { mask |= 1 << i; continue; } const p = g.h / g.n; if (p > bp) { bp = p; best = i; } }
    const show = flashing ? 9 : best, h = flashing || show < 0 ? -1 : set[show].h;
    if (!force && show === sI && h === sH && mask === sMask && flashing === sFlash) return;
    sI = show; sH = h; sMask = mask; sFlash = flashing;
    chip.hidden = show < 0;
    if (show < 0) return;
    lab.textContent = flashing ? 'Answered' : 'Instinct';
    txt.textContent = flashing ? flashTxt : set[show].t; cnt.textContent = flashing ? '' : amount(set[show]); cnt.hidden = flashing;
    chip.classList.toggle('gold', flashing);
    for (let i = 0; i < 3; i++) pip[i].className = (mask & (1 << i)) ? 'on' : '';
  }

  /* ---- events ---- */
  const foreign = new WeakSet();                                         // carcasses someone else made
  let huntT = 0, calmT = 0, introT = 0, lastStage = -1;
  m.on('enter', () => {
    huntT = calmT = 0; flashT = 0; introT = 0; lastStage = S.stage;
    if (!Array.isArray(run.set) || run.set.length !== 3 || run.set.some(g => !g || !CAT[g.k])) drawSet();
    else { survey(); for (let i = 0; i < 3; i++) { idle[i] = 0; if (!run.set[i].d && !fits(run.set[i])) reroll(i, false); } }
    paint(true);
  });
  m.on('kill', (n, by, rho) => {
    if (!n || n.nest) return;
    if (by !== P) { foreign.add(n); return; }
    bump('kills', 1);
    if (rho < .5) bump('swallow', 1);
    if (rho >= .8) bump('big', 1);
    if (n.sp && n.sp.temper === 'hunt') bump('hunter', 1);
    if (W.night > .5) bump('night', 1);
    for (const g of run.set) if (g.k === 'prey' && g.s === n.key && !g.d) { bump('prey', 1); break; }
  });
  m.on('eat', (gain, src) => {
    if (!src) return;                                                    // rewards (ours or other modules') are not meals
    bump('meals', 1);
    if (src.nest) bump('nest', 1);
    else if (foreign.has(src)) bump('scav', 1);
  });
  m.on('bite', n => { if (n && n.sp && G.rhoOf(n) > 1.1) bump('giant', 1); });
  m.on('roar', (r, scared) => { if (scared > 0) bump('roar', scared, true); });
  m.on('treefall', () => bump('tree', 1));
  m.on('respawn', () => { run.streak = 0; huntT = calmT = 0; });
  m.on('evolve', () => { lastStage = -1; });
  m.on('sim', dt => {
    if (lastStage !== S.stage && S.mode === 'play') {                     // a new body: drop urges it has outgrown
      lastStage = S.stage; survey();
      for (let i = 0; i < run.set.length; i++) if (!run.set[i].d && !fits(run.set[i])) reroll(i, false);
    }
    if (P.swim && !P.dead) { run.swum += P.v * dt; bump('swim', Math.floor(run.swum), true); }
    if (S.danger === 1 && !P.dead) { huntT += dt; calmT = 0; }
    else if (huntT > 2.5) { if (P.dead) huntT = 0; else { calmT += dt; if (calmT > 4) { huntT = calmT = 0; bump('survive', 1); } } }
    for (let i = 0; i < run.set.length; i++) { const g = run.set[i]; if (g.d || g.h > 0) continue; idle[i] += dt; if (idle[i] > IDLE) reroll(i, true); }
    if (flashT > 0) flashT -= dt;
    if (!prof.told) { introT += dt; if (introT > 8) { prof.told = 1; G.ui.note('Instincts', 'Three urges at a time. Answer them to grow. Pause to see all three.', 'gold'); } }
    paint(false);
  });

  /* ---- pause page ---- */
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  m.panel({ title: 'Instincts', order: 20, render(box) {
    box.appendChild(el('div', 'phead', 'This set'));
    for (const g of run.set) {
      const row = el('div', 'm-quests-row' + (g.d ? ' done' : '')), pr = el('div', 'prow', g.t);
      pr.appendChild(el('b', '', g.d ? 'Done' : amount(g))); row.appendChild(pr);
      const bar = el('span', 'mbar'), fill = el('i'); fill.style.transform = 'scaleX(' + clamp(g.h / g.n, 0, 1).toFixed(3) + ')'; bar.appendChild(fill); row.appendChild(bar);
      row.appendChild(el('small', '', g.heal ? 'Pays growth and closes wounds' : 'Pays a burst of growth'));
      box.appendChild(row);
    }
    box.appendChild(el('div', 'phead', 'Streak'));
    const stat = (k, v) => { const r = el('div', 'prow', k); r.appendChild(el('b', '', String(v))); box.appendChild(r); };
    stat('Sets finished this life', run.sets); stat('Current streak', run.streak); stat('Best streak', prof.best); stat('Instincts answered', run.done);
    const note = el('p', 'pnote', 'Answer all three to finish a set and feel a surge of growth. Every set in a row without dying makes the next surge stronger. An urge left untouched for a while gives way to another.');
    note.style.marginTop = '10px'; box.appendChild(note);
  } });

  window.__quests = {
    set(keys) { survey(); for (let i = 0; i < 3; i++) { const k = keys[i]; if (CAT[k] && (k !== 'prey' || ctx.prey)) run.set[i] = makeGoal(k); idle[i] = 0; } run.swum = 0; paint(true); return run.set.map(g => g.t); },
    finish(i) { if (run.set[i] && !run.set[i].d) { run.set[i].h = run.set[i].n; complete(i); } return run.set.map(g => g.t + (g.d ? ' (done)' : '')); },
    state() { return JSON.parse(JSON.stringify(run)); }
  };
});
