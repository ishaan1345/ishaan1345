'use strict';
/* Tyrant Lizard · skins — unlockable colour morphs for your dinosaur (albino, melanistic, tiger and more).
   Earn them from kills, nights survived, species reached and big moments; wear one from the pause menu's
   Morphs page. Purely cosmetic, and your choice follows you through evolution, death and every new egg. */
G.mod('skins', m => {
  const S = G.S, P = G.P;
  const run = m.run({ inNight: 0 });
  const prof = m.profile({ have: {}, sel: 'native', kills: 0, nights: 0, maxStage: 0, feats: {} });
  if (!prof.have || typeof prof.have !== 'object') prof.have = {};
  if (!prof.feats || typeof prof.feats !== 'object') prof.feats = {};
  if (typeof prof.sel !== 'string') prof.sel = 'native';
  let reveal = false, acc = 0;
  const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const num = k => (+prof[k] || 0);
  const feat = (...ids) => () => { for (const i of ids) if (prof.feats[i]) return true; return false; };

  /* id, name, hint, unlocked(), progress() -> [now, goal] | null, palette */
  const M = [
    ['albino', 'Albino', 'Eat 5 animals', () => num('kills') >= 5, () => [num('kills'), 5], { base: 0xf1e9d6, back: 0xe8dcc0, belly: 0xfffaf0, stripe: 0xd8c3a0, eye: 0xd8362a, acc: 0xf0b8ae }],
    ['melanistic', 'Melanistic', 'Survive 1 night', () => num('nights') >= 1, () => [num('nights'), 1], { base: 0x2a2724, back: 0x1b1917, belly: 0x4a443d, stripe: 0x0f0e0d, eye: 0xf2b03c, acc: 0x5a4b3a }],
    ['tiger', 'Tiger-striped', 'Eat 25 animals', () => num('kills') >= 25, () => [num('kills'), 25], { base: 0xd68a2c, back: 0xc2741c, belly: 0xf3dfae, stripe: 0x1d140c, eye: 0x7bd152, acc: 0x2a1a0d }],
    ['swamp', 'Swamp', 'Become a Dilophosaurus', () => num('maxStage') >= 2, null, { base: 0x56653a, back: 0x3d4b2a, belly: 0x9aa56a, stripe: 0x2c3520, eye: 0xe8d24a, acc: 0x7a8a3e }],
    ['sunset', 'Sunset', 'Survive 2 nights', () => num('nights') >= 2, () => [num('nights'), 2], { base: 0xe0623a, back: 0xb8402f, belly: 0xf7c26b, stripe: 0x6e2a3a, eye: 0xfff0b0, acc: 0xf6a04a }],
    ['bone', 'Bone', 'Become a Carnotaurus', () => num('maxStage') >= 3, null, { base: 0xe4dac0, back: 0xc9bd9c, belly: 0xf3ecd8, stripe: 0x8a7d62, eye: 0x1a1814, acc: 0xf3ecd8 }],
    ['storm', 'Stormcloud', 'Be out in a storm', feat('weather:storm', 'weather:lightning'), null, { base: 0x5d6b7c, back: 0x3f4a5a, belly: 0x9fadbd, stripe: 0x28303c, eye: 0xcfe8ff, acc: 0x7fa6d0 }],
    ['ember', 'Ember', 'Slay a boss or enter a frenzy', feat('boss:slain', 'frenzy:start', 'alpha:slain'), null, { base: 0x7a2418, back: 0x4a140e, belly: 0xc95a2c, stripe: 0x1c0a08, eye: 0xffb02a, acc: 0xf2701c }],
    ['verdigris', 'Verdigris', 'Find a landmark or catch a fish', feat('landmark:found', 'fish:caught'), null, { base: 0x3f8a7a, back: 0x2c6a62, belly: 0xb9d8b0, stripe: 0x1c4a46, eye: 0xf6e27a, acc: 0xd2b04a }],
    ['gilded', 'Gilded', 'Eat 100 animals', () => num('kills') >= 100, () => [num('kills'), 100], { base: 0xd9b350, back: 0xb88a2a, belly: 0xf6e6b0, stripe: 0x6a4a14, eye: 0xc0301f, acc: 0xf6d27a }],
    ['ghost', 'Ghost', 'Become a Tyrannosaurus rex', () => !!S.apex || num('maxStage') >= 5, null, { base: 0xaeb8c4, back: 0x8a96a6, belly: 0xe6ecf2, stripe: 0x6a7686, eye: 0x9fe8ff, acc: 0xdbe6f0 }]
  ].map(a => ({ id: a[0], name: a[1], hint: a[2], ok: a[3], prog: a[4], pal: a[5] }));
  const byId = {}; for (const k of M) byId[k.id] = k;
  const hex = n => typeof n === 'string' ? n : '#' + (n >>> 0).toString(16).padStart(6, '0');

  const palOf = id => (byId[id] && prof.have[id]) ? byId[id].pal : null;
  const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
  function sync() { // make the player's model match the chosen morph; rebuild only on mismatch
    if (!byId[prof.sel] || !prof.have[prof.sel]) prof.sel = 'native';
    const want = palOf(prof.sel);
    if (same(S.pal, want)) return;
    S.pal = want ? Object.assign({}, want) : null;
    try { G.setSpecies(G.STAGES[S.stage]); } catch (e) { m.log('rebuild failed'); }
  }

  function unlock(k, quiet) {
    prof.have[k.id] = 1;
    if (!quiet) {
      G.ui.note('Morph unlocked', k.name + '. Pause, then Morphs, to wear it.', 'gold');
      G.emit('feat', 'skin:unlocked', k.name);
      try { G.audio.grow(); } catch (e) {}
    }
    G.save();
  }
  function check() { // at most one new morph per call so banners never stack
    if (S.mode !== 'play') return;
    for (const k of M) if (!prof.have[k.id] && k.ok()) { unlock(k); return; }
  }
  const seeStage = () => { if (S.stage > num('maxStage')) prof.maxStage = S.stage; };

  m.on('enter', () => { acc = 0; reveal = false; seeStage(); sync(); check(); });
  m.on('sim', dt => {
    const n = G.world.night;
    if (n > .6) run.inNight = 1;
    else if (run.inNight && n < .25) { run.inNight = 0; if (!P.dead) prof.nights = num('nights') + 1; }
    acc += dt; if (acc < .5) return; acc = 0; seeStage(); check();
  });
  m.on('kill', (npc, by) => { if (by === P) { prof.kills = num('kills') + 1; check(); } });
  m.on('evolve', () => { seeStage(); sync(); check(); });
  m.on('apex', () => check());
  const watched = { 'weather:storm': 1, 'weather:lightning': 1, 'boss:slain': 1, 'frenzy:start': 1, 'alpha:slain': 1, 'landmark:found': 1, 'fish:caught': 1 };
  m.on('feat', id => { if (watched[id] === 1) { prof.feats[id] = 1; check(); } });
  m.on('resume', () => {
    if (!reveal) return; reveal = false;
    if (reduce) return;
    G.fx.burst('glow', P.x, P.y + P.L * .5, P.z, 14, P.L * .6, 0, 0);
    G.fx.burst('dust', P.x, P.y, P.z, 8, P.L * .5, 0, 0);
  });

  function wear(id) {
    if (id !== 'native' && !(byId[id] && prof.have[id])) return false;
    prof.sel = id; reveal = true; sync(); G.save(); return true;
  }

  m.css(`
.m-skins-tile { display: block; width: 100%; cursor: pointer; font-family: var(--ui); }
.m-skins-tile.m-skins-on { border-color: var(--ember); }
.m-skins-tile.locked { cursor: default; }
.m-skins-dots { display: flex; gap: 3px; margin-bottom: 6px; }
.m-skins-dots i { width: 14px; height: 14px; border-radius: 50%; border: 1px solid var(--line); display: block; }
.m-skins-tile span { display: block; font-size: .8rem; margin-top: 2px; }
.m-skins-tile.m-skins-on span { color: var(--ember); }
`);

  function nativeDots() {
    const c = (G.SP[G.STAGES[S.stage]] || {}).c || {};
    return ['base', 'back', 'belly', 'stripe', 'acc'].map(k => c[k] !== undefined ? hex(c[k]) : '#777770');
  }
  function render(el) {
    const have = M.filter(k => prof.have[k.id]).length + 1;
    const note = document.createElement('div'); note.className = 'pnote';
    note.textContent = have + ' of ' + (M.length + 1) + ' unlocked. Your chosen colours stay through evolution and every new life.'; el.appendChild(note);
    const grid = document.createElement('div'); grid.className = 'pgrid'; el.appendChild(grid);
    const list = [{ id: 'native', name: 'Native hide', hint: 'The colours you hatched with.', native: true }].concat(M);
    for (const k of list) {
      const open = k.native || !!prof.have[k.id], worn = prof.sel === k.id;
      const t = document.createElement('button'); t.type = 'button';
      t.className = 'tile m-skins-tile' + (open ? '' : ' locked') + (worn ? ' on m-skins-on' : '');
      const dots = document.createElement('div'); dots.className = 'm-skins-dots';
      const cols = !open ? null : k.native ? nativeDots() : [k.pal.base, k.pal.back, k.pal.belly, k.pal.stripe, k.pal.acc].map(hex);
      for (let i = 0; i < 5; i++) { const d = document.createElement('i'); d.style.background = cols ? cols[i] : '#3a3a34'; dots.appendChild(d); }
      const nm = document.createElement('b'); nm.textContent = k.name;
      const ln = document.createElement('span');
      if (open) ln.textContent = worn ? 'Worn' : 'Wear';
      else { const p = k.prog && k.prog(); ln.textContent = k.hint + (p ? ' - ' + Math.min(p[0], p[1]) + ' / ' + p[1] : ''); }
      t.append(dots, nm, ln);
      if (open) t.addEventListener('click', () => { if (wear(k.id)) { try { G.audio.click(); } catch (e) {} el.textContent = ''; render(el); } });
      else t.setAttribute('aria-disabled', 'true');
      grid.appendChild(t);
    }
  }
  m.panel({ title: 'Morphs', order: 20, render });

  window.__skins = {
    unlock(id) { for (const k of M) if ((id === 'all' || id === k.id) && !prof.have[k.id]) unlock(k, true); },
    wear,
    state() { return { sel: prof.sel, have: prof.have, kills: prof.kills, nights: prof.nights, maxStage: prof.maxStage, pal: S.pal }; },
    reset() { prof.have = {}; prof.feats = {}; prof.sel = 'native'; prof.kills = 0; prof.nights = 0; prof.maxStage = 0; sync(); G.save(); }
  };
});
