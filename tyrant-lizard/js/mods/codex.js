'use strict';
/* Tyrant Lizard · codex — a naturalist's field guide. The first time each animal comes into view a viewfinder locks onto
   it and a gold note logs it; the pause menu gains a "Field guide" page with names, ages, sizes, natural history, a
   danger rating against your current size, and your own record. Saved per device. */
G.mod('codex', m => {
  const P = G.P, S = G.S, W = G.world, clamp = G.clamp;
  const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const prof = m.profile({ v: 1, log: {}, done: 0 });
  if (!prof.log || typeof prof.log !== 'object' || Array.isArray(prof.log)) prof.log = {};
  if (typeof prof.done !== 'number' || prof.done !== prof.done) prof.done = 0;
  const run = m.run({ n: 0 });

  /* ---- the naturalist's table: [meaning, when, length, mass, diet, text] ---- */
  const T = {
    compy: ['elegant jaw', 'Late Jurassic · 150 million years ago', 'up to 1 m', '3 kg', 'Lizards, insects', 'One of the first dinosaur skeletons ever found almost complete, in the lagoon limestones of Bavaria. That skeleton died with a whole lizard, Bavarisaurus, still inside its ribs.'],
    raptor: ['swift thief', 'Late Cretaceous · 75–71 million years ago', 'up to 2 m', '15 kg', 'Meat', 'Quill knobs on its forearm bone show it wore feathers, though it could not fly. One Gobi fossil preserves a Velociraptor locked in combat with a Protoceratops, its sickle claw at the plant-eater’s throat.'],
    dilo: ['two-crested lizard', 'Early Jurassic · 190 million years ago', 'up to 7 m', '400 kg', 'Meat', 'Its paired head crests were thin as eggshell, too fragile for fighting and almost certainly for display. Despite the films, there is no evidence it had a neck frill or spat venom.'],
    carno: ['meat-eating bull', 'Late Cretaceous · 72–69 million years ago', 'up to 8 m', '1.5 t', 'Meat', 'Its arms were even smaller than a rex’s, with forearms so short they were barely more than stubs. Skin impressions show rows of large cone-shaped scales running down its flanks.'],
    allo: ['different lizard', 'Late Jurassic · 155–145 million years ago', 'up to 9.5 m', '2.5 t', 'Meat', 'The commonest big predator of Jurassic North America, known from thousands of bones in a single Utah quarry. The skeleton nicknamed Big Al shows it lived on through broken ribs and badly infected toes.'],
    rex: ['tyrant lizard king', 'Late Cretaceous · 68–66 million years ago', 'up to 12.3 m', '8.4 t', 'Meat', 'It had one of the strongest bites of any land animal, and crushed bone has been found in its fossil dung. It lived right up to the asteroid impact that ended the age of dinosaurs.'],
    lizard: ['from the Latin lacertus', 'Jurassic to the present day', 'up to 0.35 m', '0.2 kg', 'Insects', 'Lizards scurried underfoot through the whole age of dinosaurs, and outlived it. Small kinds like these were exactly what a young Compsognathus hunted.'],
    mammal: ['from the Latin mamma, breast', 'Jurassic and Cretaceous', 'up to 0.3 m', '0.2 kg', 'Insects, seeds', 'Most mammals of the dinosaur age were small, furred and active mainly at night, keeping out of the giants’ way. Their descendants would inherit the world the dinosaurs left behind.'],
    hypsi: ['high-ridged tooth', 'Early Cretaceous · 125 million years ago', 'up to 1.8 m', '20 kg', 'Plants', 'A small, quick plant-eater from the Isle of Wight that cropped low plants with a horny beak. It was once pictured perching in trees, but it was a runner of open ground.'],
    pachy: ['thick-headed lizard', 'Late Cretaceous · 70–66 million years ago', 'up to 4.5 m', '450 kg', 'Plants', 'Its domed skull was up to 25 cm of solid bone. Healed injuries on many domes suggest they really did clash heads.'],
    para: ['near crested lizard', 'Late Cretaceous · 76–73 million years ago', 'up to 9 m', '2.5 t', 'Plants', 'Its long hollow crest held looping nasal passages that worked like a trombone. Models of the crest give a deep, resonant call that would have carried far across a herd.'],
    stego: ['roof lizard', 'Late Jurassic · 155–150 million years ago', 'up to 8 m', '5 t', 'Plants', 'Its plates were probably for display, but its tail spikes were weapons. An Allosaurus tail bone carries a puncture wound that matches a Stegosaurus spike exactly.'],
    trike: ['three-horned face', 'Late Cretaceous · 68–66 million years ago', 'up to 8.5 m', '9 t', 'Plants', 'Its horns and frill carry healed wounds from fights with its own kind, and its bones carry T. rex tooth marks. It was among the very last dinosaurs alive.'],
    ankylo: ['fused lizard', 'Late Cretaceous · 68–66 million years ago', 'up to 7 m', '6 t', 'Plants', 'Bony plates set in its skin armoured it all over, even its eyelids. A swing of its tail club could break the foot bones of a big predator.'],
    alamo: ['named for the Ojo Alamo formation', 'Late Cretaceous · 70–66 million years ago', 'up to 26 m', '30 t', 'Plants', 'The last of North America’s giant long-necked dinosaurs. It shared Texas and New Mexico with Tyrannosaurus rex at the very end of the age of dinosaurs.']
  };
  const TEMPER = { flee: 'It trusts its speed and bolts at the first sign of danger.', defend: 'It stands its ground and fights back when cornered.', hunt: 'It hunts anything it can overpower.', titan: 'Nothing in the valley can bring down a healthy adult.' };
  const r2 = v => Math.round(v * 100) / 100;
  const num = v => (typeof v === 'number' && v === v) ? v : 0;
  const meaningOf = (key, sp) => T[key] ? T[key][0] : (sp && sp.mean) || '';

  /* ---- sighting queue: fixed slots, no allocation after setup ---- */
  const Q = []; for (let i = 0; i < 3; i++) Q.push({ npc: null, key: '', cx: 0, cy: 0, r: 0 });
  let qn = 0;
  const act = { on: false, npc: null, key: '', name: '', label: '', cx: 0, cy: 0, r: 0, t: 0, end: 2.4 };
  const spaced = {};
  const spacedName = key => spaced[key] || (spaced[key] = 'NEW ENTRY'.split('').join(' '));
  let fdt = 1 / 60, clock = 0, acc = 0, nNote = 0; const noteAt = [-99, -99];
  const counted = new WeakSet();

  function note(key, sp) {
    if (clock - noteAt[0] < 5 && clock - noteAt[1] < 5) return;
    noteAt[0] = noteAt[1]; noteAt[1] = clock;
    const mean = meaningOf(key, sp);
    try { G.ui.note('New in your field guide', sp.name + (mean ? ' · “' + mean + '”' : ''), 'gold'); } catch (e) {}
  }
  function keys() { const out = []; for (const k of Object.keys(G.SP)) if (G.SP[k] && G.SP[k].codex !== false) out.push(k); return out; }
  function checkDone() {
    const ks = keys(); let c = 0;
    for (const k of ks) if (prof.log[k]) c++;
    if (ks.length && c === ks.length && prof.done < ks.length) {
      prof.done = ks.length;
      try { G.ui.note('Field guide complete', 'Every animal in the valley is logged', 'gold'); } catch (e) {}
    }
  }
  function add(key, unread, n) {
    const sp = G.SP[key]; if (!sp || prof.log[key]) return false;
    const e = prof.log[key] = { f: S.stage, e: 0, L: r2(n ? n.L : sp.len * .86) };
    if (unread) { e.u = 1; run.n++; }
    try { G.save(); } catch (x) {}
    checkDone();
    return true;
  }
  function enqueue(n, key, cx, cy, r) {
    if (qn >= Q.length) return;
    const q = Q[qn++]; q.npc = n; q.key = key; q.cx = cx; q.cy = cy; q.r = r;
  }
  function startNext() {
    if (act.on || !qn) return;
    const q = Q[0];
    act.npc = q.npc; act.key = q.key; act.cx = q.cx; act.cy = q.cy; act.r = q.r; act.t = 0; act.end = 2.4;
    const sp = G.SP[q.key]; act.name = sp ? sp.name : ''; act.label = spacedName(q.key); act.on = true;
    for (let i = 1; i < qn; i++) { const a = Q[i - 1], b = Q[i]; a.npc = b.npc; a.key = b.key; a.cx = b.cx; a.cy = b.cy; a.r = b.r; }
    Q[--qn].npc = null;
  }
  function clearAll() { act.on = false; act.npc = null; for (const q of Q) q.npc = null; qn = 0; }
  function lineage() { const sp = P.sp; if (sp && sp.key && G.SP[sp.key] && !prof.log[sp.key]) add(sp.key, false, null); }

  /* fills vx/vy/vr when the npc is on screen; returns false otherwise */
  const view = { x: 0, y: 0, r: 0 };
  function look(n) {
    const hh = n.sp.hh || .27, yy = n.y + n.L * hh;
    let p = G.project(n.x, yy, n.z); if (!p || !p.on) return false;
    const cx = p.x, cy = p.y;
    if (cx < .06 * G.vw || cx > .94 * G.vw || cy < .06 * G.vh || cy > .94 * G.vh) return false;
    p = G.project(n.x, yy + n.L * .5, n.z); if (!p) return false;
    view.x = cx; view.y = cy; view.r = Math.abs(cy - p.y);
    return true;
  }

  m.on('enter', () => { clearAll(); acc = 0; clock = 0; noteAt[0] = noteAt[1] = -99; lineage(); });
  m.on('evolve', () => { lineage(); });
  m.on('mode', mode => { if (mode === 'dead' || mode === 'evolve' || mode === 'apex') clearAll(); });
  m.on('frame', dt => { fdt = dt > 0 && dt < .25 ? dt : 1 / 60; });
  m.on('despawn', n => { if (act.on && act.npc === n) { act.npc = null; act.end = Math.min(act.end, act.t + .4); } });

  m.on('sim', dt => {
    clock += dt; acc += dt;
    if (acc < .25) return; acc = 0;
    const fv = W.fogVis * .85, npcs = G.npcs; let added = false;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n.alive || n.nest || n.key === 'nest' || !G.SP[n.key] || n.sc < .9 || n.swallow || n.sink) continue;
      const e = prof.log[n.key];
      if (e && !(n.L > num(e.L) + .05)) continue;
      if (!e && added) continue;
      if (Math.hypot(n.x - P.x, n.z - P.z) > fv) continue;
      if (!look(n) || view.r < 9) continue;
      if (e) { e.L = r2(n.L); continue; }
      added = true; add(n.key, true, n);
      note(n.key, n.sp);
      enqueue(n, n.key, view.x, view.y, view.r);
    }
  });

  m.on('kill', (n, by) => {
    if (by !== P || !n || !G.SP[n.key] || prof.log[n.key]) return;
    if (!add(n.key, true, n)) return;
    note(n.key, n.sp);
    if (look(n)) enqueue(n, n.key, view.x, view.y, view.r);
  });
  m.on('eat', (gain, src) => {
    if (!src || src.nest || !src.key || !G.SP[src.key]) return;
    if (!prof.log[src.key] && add(src.key, true, src)) note(src.key, G.SP[src.key]);
    if (counted.has(src)) return;
    counted.add(src);
    const e = prof.log[src.key]; if (e) e.e = num(e.e) + 1;
  });

  /* ---- the viewfinder ---- */
  m.on('draw', (ctx, w, h) => {
    startNext();
    if (!act.on) return;
    act.t += fdt;
    if (act.t >= act.end) { act.on = false; act.npc = null; startNext(); if (!act.on) return; }
    const n = act.npc;
    if (n) {
      if (n.alive === false || !n.sp) { act.npc = null; act.end = Math.min(act.end, act.t + .4); }
      else if (look(n)) { act.cx = view.x; act.cy = view.y; act.r = view.r; }
      else { act.npc = null; act.end = Math.min(act.end, act.t + .4); }
    }
    const t = act.t, fo = act.end - .5;
    const al = Math.min(clamp(t / .25, 0, 1), t < fo ? 1 : clamp((act.end - t) / .5, 0, 1));
    if (al <= 0) return;
    const u = clamp(t / .3, 0, 1), k = reduce ? 1 : 1 + .35 * Math.pow(1 - u, 3);
    const s = clamp(act.r * 1.25, 22, .28 * Math.min(w, h)) * k, a = Math.max(8, s * .32);
    const x0 = act.cx - s, x1 = act.cx + s, y0 = act.cy - s, y1 = act.cy + s;
    ctx.globalAlpha = al; ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? '#f2b03c' : 'rgba(13,18,16,.55)'; ctx.lineWidth = pass ? 2 : 4;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + a); ctx.lineTo(x0, y0); ctx.lineTo(x0 + a, y0);
      ctx.moveTo(x1 - a, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + a);
      ctx.moveTo(x0, y1 - a); ctx.lineTo(x0, y1); ctx.lineTo(x0 + a, y1);
      ctx.moveTo(x1 - a, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - a);
      ctx.stroke();
    }
    let ly = act.cy - s - 8, below = false;
    if (ly < 40) { ly = act.cy + s + 22; below = true; }
    const lx = clamp(act.cx, 70, w - 70);
    const yName = below ? ly + 12 : ly - 12, yTag = ly;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = "600 10px 'Barlow Condensed', sans-serif";
    ctx.fillStyle = 'rgba(13,18,16,.8)'; ctx.fillText(act.label, lx, yTag + 1);
    ctx.fillStyle = '#f2b03c'; ctx.fillText(act.label, lx, yTag);
    ctx.font = '700 15px Cinzel, serif';
    ctx.fillStyle = 'rgba(13,18,16,.8)'; ctx.fillText(act.name, lx, yName + 1);
    ctx.fillStyle = '#f3ead8'; ctx.fillText(act.name, lx, yName);
    ctx.globalAlpha = 1;
  });

  /* ---- danger rating, judged against the player now ---- */
  const COL = { You: '#f3ead8', Morsel: 'rgba(243,234,216,.68)', Prey: '#e9dfc4', 'Even match': '#f2b03c', Dangerous: '#f2b03c', 'Too big': '#d8432f', Titan: '#d8432f', Deadly: '#d8432f' };
  function rate(key) {
    const sp = G.SP[key];
    if (sp === P.sp) return { w: 'You', p: 0, t: 'This is what you are now.' };
    const rho = (sp.len * .86 * (sp.rk || 1)) / Math.max(.1, P.L);
    if (rho < .5) return { w: 'Morsel', p: 0, t: 'Small enough to swallow whole.' };
    if (rho <= 1.7 && sp.temper === 'flee') return { w: 'Prey', p: 1, t: 'It runs. Catch it and it is yours.' };
    if (rho <= 1) return { w: 'Even match', p: 2, t: 'You can bite it, and it will fight back.' };
    if (rho <= 1.7) return { w: 'Dangerous', p: 3, t: 'You can bite it, but it hits hard. Pick your moment.' };
    if (sp.temper === 'hunt') return { w: 'Deadly', p: 5, t: 'It hunts animals your size. Roar to stun it, then run.' };
    if (sp.temper === 'titan') return { w: 'Titan', p: 4, t: 'Far too big to fight. Stay clear of its feet.' };
    return { w: 'Too big', p: 4, t: 'Too big to bite yet. Leave it alone and keep growing.' };
  }
  function facts(key) {
    const sp = G.SP[key], t = T[key];
    if (t) return { when: t[1], len: t[2], mass: t[3], diet: t[4], text: t[5] };
    return {
      when: sp.when || 'Age unrecorded', len: 'up to ' + sp.len + ' m',
      mass: sp.mass && sp.mass[1] ? G.fmtMass(sp.mass[1]) : 'unrecorded', diet: sp.diet === 'h' ? 'Plants' : 'Meat',
      text: typeof sp.codex === 'string' && sp.codex ? sp.codex : (sp.diet === 'h' ? 'A plant-eater of the valley.' : 'A meat-eater of the valley.') + ' ' + (TEMPER[sp.temper] || 'Little else is known.')
    };
  }

  /* ---- the page ---- */
  m.css(`.m-codex.cx-row{display:grid;grid-template-columns:1fr auto;align-items:center;gap:10px;width:100%;min-height:52px;text-align:left;padding:9px 12px;background:rgba(243,234,216,.06);border:1px solid var(--line);border-radius:3px;color:var(--bone);font:400 1rem var(--ui)}
.m-codex.cx-row.open{border-color:var(--ember)}.m-codex.cx-row.unk{opacity:.5}
.m-codex.cx-row b{display:block;font-weight:600;font-size:.9rem;letter-spacing:.1em;text-transform:uppercase}
.m-codex.cx-row span.cx-sub{display:block;font-size:.82rem;color:var(--bone-dim)}
.m-codex .cx-pips{display:flex;gap:2px}.m-codex .cx-pips i{display:block;width:5px;height:11px;background:rgba(243,234,216,.16)}
.m-codex .cx-new{font-style:normal;font-size:.66rem;letter-spacing:.2em;text-transform:uppercase;color:#f2b03c;border:1px solid #f2b03c;padding:1px 5px;margin-left:6px;vertical-align:middle}
.m-codex.cx-body{padding:2px 4px 12px}
.m-codex.cx-body h3{font:700 1.2rem var(--display);letter-spacing:.03em;color:var(--bone);margin:0}
.m-codex .cx-mean{font:500 .95rem var(--display);color:var(--bone-dim)}
.m-codex .cx-when{font-size:.78rem;letter-spacing:.13em;text-transform:uppercase;color:var(--bone-dim);margin:6px 0 4px}
.m-codex .cx-text{font-size:.98rem;line-height:1.4;color:var(--bone-dim);margin:8px 0}
.m-codex .cx-rate{display:flex;align-items:center;gap:10px;margin:6px 0 2px}.m-codex .cx-rate b{font-weight:600;font-size:.9rem;letter-spacing:.14em;text-transform:uppercase}
.m-codex .cx-rt{font-size:.92rem;color:var(--bone-dim)}`);

  let want = null;
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function pips(r) {
    const d = el('span', 'cx-pips');
    for (let i = 0; i < 5; i++) { const p = document.createElement('i'); if (i < r.p) p.style.background = COL[r.w]; d.appendChild(p); }
    return d;
  }
  function prow(el0, label, val) { const r = el('div', 'prow', label); r.appendChild(el('b', '', val)); el0.appendChild(r); return r; }

  m.panel({ title: 'Field guide', order: 20, render(box) {
    const all = keys(), log = prof.log;
    for (const k of Object.keys(log)) if (!log[k] || typeof log[k] !== 'object') delete log[k];
    const lin = []; for (const k of G.STAGES) if (G.SP[k] && G.SP[k].codex !== false) lin.push(k);
    const val = all.filter(k => lin.indexOf(k) < 0).sort((a, b) => G.SP[a].len - G.SP[b].len);
    let have = 0; for (const k of all) if (log[k]) have++;
    prow(box, 'Species logged', have + ' / ' + all.length);
    const bar = el('div', 'mbar'); bar.style.width = '100%'; const bi = document.createElement('i'); bi.style.transform = 'scaleX(' + (all.length ? have / all.length : 0) + ')'; bar.appendChild(bi); box.appendChild(bar);
    const who = P.sp ? P.sp.name : '';
    const first = 'Danger is judged against you now: a ' + P.L.toFixed(1) + ' m ' + who + '.';
    box.appendChild(el('div', 'pnote', run.n > 0 ? first + ' ' + run.n + ' new this life.' : first));

    const rows = {}; let openKey = null, body = null;
    function close() { if (body) body.remove(); body = null; if (openKey && rows[openKey]) rows[openKey].classList.remove('open'); openKey = null; }
    function open(k) {
      close();
      const row = rows[k], e = log[k], sp = G.SP[k], f = facts(k), r = rate(k); if (!row || !e || !sp) return;
      openKey = k; row.classList.add('open');
      if (e.u) { delete e.u; const tg = row.querySelector('.cx-new'); if (tg) tg.remove(); }
      body = el('div', 'm-codex cx-body');
      body.appendChild(el('h3', '', sp.name));
      const mean = meaningOf(k, sp); if (mean) body.appendChild(el('div', 'cx-mean', '“' + mean + '”'));
      body.appendChild(el('div', 'cx-when', f.when));
      prow(body, 'Length', f.len); prow(body, 'Mass', f.mass); prow(body, 'Diet', f.diet);
      body.appendChild(el('p', 'cx-text', f.text));
      body.appendChild(el('div', 'phead', 'Danger to you'));
      const rt = el('div', 'cx-rate'); rt.appendChild(pips(r)); const w = el('b', '', r.w); w.style.color = COL[r.w]; rt.appendChild(w); body.appendChild(rt);
      body.appendChild(el('div', 'cx-rt', r.t));
      body.appendChild(el('div', 'phead', 'Your record'));
      const fs = G.SP[G.STAGES[clamp(num(e.f) | 0, 0, 5)]], fn = fs ? fs.name : 'a hatchling';
      prow(body, 'First seen', fs ? (/^[AEIOU]/i.test(fn) ? 'as an ' : 'as a ') + fn : 'as a hatchling');
      const ate = num(e.e); prow(body, 'Eaten', ate <= 0 ? 'never' : ate === 1 ? 'once' : ate + ' times');
      const L = num(e.L); prow(body, 'Largest seen', L.toFixed(L < 10 ? 1 : 0) + ' m');
      row.after(body);
      row.scrollIntoView({ block: 'nearest' });
    }
    function head(t) { box.appendChild(el('div', 'phead', t)); }
    function row(k) {
      const sp = G.SP[k], e = log[k], b = el('button', 'm-codex cx-row'), l = document.createElement('div');
      const nm = el('b', '', e ? sp.name : '???'), sub = el('span', 'cx-sub');
      l.appendChild(nm); l.appendChild(sub); b.appendChild(l);
      if (e) {
        const r = rate(k); sub.textContent = r.w + (num(e.e) > 0 ? ' · eaten ' + num(e.e) : '');
        if (e.u) nm.appendChild(el('i', 'cx-new', 'New'));
        b.appendChild(pips(r)); b.dataset.k = k;
      } else { sub.textContent = 'Not yet seen'; b.classList.add('unk'); b.disabled = true; }
      rows[k] = b; box.appendChild(b);
    }
    head('Your lineage'); for (const k of lin) row(k);
    head('The valley'); for (const k of val) row(k);
    box.addEventListener('click', ev => {
      const b = ev.target.closest && ev.target.closest('.cx-row'); if (!b || !b.dataset.k) return;
      const k = b.dataset.k; if (openKey === k) close(); else open(k);
      try { G.audio.click(); } catch (x) {}
    });
    let o = null;
    if (want && rows[want] && log[want]) o = want;
    else for (const k of lin.concat(val)) if (log[k] && log[k].u) { o = k; break; }
    want = null; if (o) open(o);
  } });

  window.__codex = {
    state() { let c = 0; const ks = keys(); for (const k of ks) if (prof.log[k]) c++; return { logged: c, total: ks.length, active: act.on ? act.key : null, queue: qn, runNew: run.n }; },
    log() { return prof.log; },
    see(key) { const sp = G.SP[key]; if (!sp) return null; const d = 3 * P.L + sp.len * .6 + 2; G.spawn(key, P.x + Math.sin(P.th) * d, P.z + Math.cos(P.th) * d, { extra: true, keep: false }); return key; },
    reveal(key) {
      const ks = key === 'all' ? keys() : [key];
      for (const k of ks) { const sp = G.SP[k]; if (!sp || prof.log[k]) continue; prof.log[k] = { f: S.stage, e: 0, L: r2(sp.len * .86), u: 1 }; if (key !== 'all') note(k, sp); }
      checkDone();
    },
    eat(key, n) { const e = prof.log[key]; if (e) e.e = num(e.e) + (n || 0); },
    expand(key) { want = key; },
    reset() { prof.log = {}; prof.done = 0; },
    rating(key) { return G.SP[key] ? rate(key).w : null; }
  };
});
