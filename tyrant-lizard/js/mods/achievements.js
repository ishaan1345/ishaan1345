'use strict';
/* Tyrant Lizard · achievements — thirty trophies that carry across lives. Each one gets a gold banner, a gentle sting
   and an ember burst; the pause menu's Trophies page is the shelf where they fill in, with progress on the long grinds. */
G.mod('achievements', m => {
  const P = G.P, S = G.S, W = G.world;
  const prof = m.profile({ won: {}, n: 0, c: {}, seenSp: {} });
  const run = m.run({ t: 0, meals: 0, nightOk: 0, hatchNight: 0, noHit: 0, stormT: 0, storm: 0, chk: 0, kt: [0, 0, 0], kn: 0 });

  /* the shallow profile merge can leave old saves without nested objects */
  const fixProf = () => {
    if (!prof.won || typeof prof.won !== 'object') prof.won = {};
    if (!prof.seenSp || typeof prof.seenSp !== 'object') prof.seenSp = {};
    if (!prof.c || typeof prof.c !== 'object') prof.c = {};
    const c = prof.c;
    for (const k of ['gulp', 'kills', 'meals', 'nights', 'bosses']) if (typeof c[k] !== 'number') c[k] = 0;
    if (!c.tk || typeof c.tk !== 'object') c.tk = {};
    if (!c.feats || typeof c.feats !== 'object') c.feats = {};
    if (typeof prof.n !== 'number') prof.n = 0;
  };
  fixProf();

  const keys = o => Object.keys(o).length;
  const lim = (v, g) => Math.min(g, v);
  /* id, name, hint, banner text, group, goal, progress, growth bonus (fraction of a stage, one time) */
  const DEFS = [
    ['first_blood', 'First blood', 'Make your first kill.', 'The first of many.', 0],
    ['swallowed', 'Swallowed whole', 'Gulp down a small animal.', 'Gone in one gulp.', 0],
    ['fifty_gulps', 'Gullet', 'Swallow 50 animals whole.', 'Fifty swallowed whole.', 0, 50, () => prof.c.gulp],
    ['hundred_kills', 'Hundred kills', 'Make 100 kills.', 'The valley knows your name.', 0, 100, () => prof.c.kills],
    ['bigger_than_you', 'Bigger than yourself', 'Kill an animal larger than you.', 'You killed what outweighed you.', 0, 0, 0, .03],
    ['giant_slayer', 'Giant slayer', 'Kill something twice your weight.', 'Twice your weight, and it fell.', 0, 0, 0, .04],
    ['legend_kill', 'Legendary kill', 'Bring down a legendary animal.', 'A legend, bitten down.', 0, 0, 0, .03],
    ['triple_bite', 'Rampage', 'Make three kills in 10 seconds.', 'Three kills in ten seconds.', 0, 0, 0, .02],
    ['feast', 'Feast', 'Eat 12 meals in one life.', 'Twelve meals in one life.', 0, 12, () => run.meals],
    ['full_belly', 'Full belly', 'Eat 300 meals over all lives.', 'Three hundred meals eaten.', 0, 300, () => prof.c.meals],
    ['reach_raptor', 'Velociraptor', 'Evolve into Velociraptor.', 'A sickle claw and a quick mind.', 1],
    ['reach_dilo', 'Dilophosaurus', 'Evolve into Dilophosaurus.', 'Crests and a hunting cry.', 1],
    ['reach_carno', 'Carnotaurus', 'Evolve into Carnotaurus.', 'Horned, fast, and heavy.', 1],
    ['reach_allo', 'Allosaurus', 'Evolve into Allosaurus.', 'The great hunter of the Jurassic.', 1],
    ['reach_rex', 'Tyrannosaurus rex', 'Evolve into Tyrannosaurus rex.', 'The bite that cracks bone.', 1],
    ['apex', 'Apex', 'Reach full-grown Tyrannosaurus.', 'Nothing in this valley is bigger.', 1],
    ['fast_apex', 'Apex in 8 minutes', 'Reach apex within 8 minutes of play.', 'A very fast climb to the top.', 1],
    ['speed_hatch', 'Quick evolution', 'Evolve within 60 seconds of hatching.', 'Evolved within a minute of hatching.', 1],
    ['all_species', 'Every skin', 'Reach every species across lives.', 'All six species worn.', 1, 6, () => keys(prof.seenSp)],
    ['traits_6', 'Well adapted', 'Choose 6 different adaptations.', 'Six adaptations tried.', 1, 6, () => keys(prof.c.tk)],
    ['night_hatchling', 'Night survived', 'Survive a whole night as a hatchling.', 'A hatchling lived till dawn.', 2, 0, 0, .04],
    ['nights_5', 'Night owl', 'Live through 5 nights.', 'Five nights survived.', 2, 5, () => prof.c.nights],
    ['close_call', 'Close call', 'Survive a hit that leaves under 10% health.', 'You lived on a sliver of health.', 2],
    ['no_hit_minute', 'Untouched', 'Go 60 seconds without being hurt.', 'A minute without a scratch.', 2],
    ['roar_scare', 'Terrifying roar', 'Scare 5 animals with a single roar.', 'Five animals fled at once.', 2],
    ['felled', 'Timber', 'Push a tree over.', 'A tree fell to your weight.', 2],
    ['first_death', 'Not today', 'Die and return.', 'You came back.', 2],
    ['storm_survivor', 'Weathered', 'Spend 30 seconds in a storm.', 'Thirty seconds in the storm.', 3],
    ['boss_slain', 'Boss slain', 'Slay a boss.', 'A boss lies still.', 3],
    ['wild_ones', 'Wild ones', 'Witness 5 different rare sights.', 'Five rare sights witnessed.', 3, 5, () => keys(prof.c.feats)],
  ].map(a => ({ id: a[0], name: a[1], text: a[2], done: a[3], group: a[4], goal: a[5] || 0, get: a[6] || null, bonus: a[7] || 0 }));
  const GROUPS = ['Hunting', 'Growth', 'Survival', 'Wild'];
  const byId = {}; for (const d of DEFS) byId[d.id] = d;
  const REACH = ['reach_raptor', 'reach_dilo', 'reach_carno', 'reach_allo', 'reach_rex'];
  const SEEN_FEATS = ['landmark:found', 'fish:caught', 'croc:ambush', 'pack:join', 'migration:start', 'frenzy:start', 'stealth:ambush', 'quest:done', 'nighthunters:repelled', 'sky:event'];
  const BOSS_FEATS = ['boss:slain', 'nemesis:slain', 'alpha:slain', 'croc:slain'];

  /* announce queue: a fixed ring of definition indices */
  const pend = [0, 0, 0, 0, 0, 0, 0, 0]; let pendN = 0, pt = 0, saveCD = 0, dirty = false, bonusing = false;
  let calm = false; const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const readCalm = () => { calm = !!(mq && mq.matches); };
  readCalm();

  function award(id) {
    const d = byId[id];
    if (!d || prof.won[id] || S.mode === 'title') return false;
    prof.won[id] = ++prof.n;
    if (pendN === pend.length) { for (let i = 1; i < pendN; i++) pend[i - 1] = pend[i]; pendN--; }
    pend[pendN++] = DEFS.indexOf(d);
    dirty = true;
    return true;
  }
  const chk = (id, cond) => { if (cond) award(id); };

  function announce() {
    const d = DEFS[pend[0]];
    for (let i = 1; i < pendN; i++) pend[i - 1] = pend[i];
    pendN--; pt = 2.6;
    G.ui.note('Trophy · ' + d.name, d.done, 'gold');
    G.emit('feat', 'trophy:won', d.name);
    if (G.audio && typeof G.audio.sting === 'function') G.audio.sting();
    if (!calm) {
      G.fx.burst('glow', P.x, P.y + P.L * .7, P.z, 10, P.L * .35);
      G.fx.burst('ember', P.x, P.y + P.L * .7, P.z, 6, P.L * .35);
    }
    G.ui.buzz(18);
    if (d.bonus && S.stage < 5) { bonusing = true; try { G.feed(d.bonus, P.x, P.y + P.L * .6, P.z, null); } finally { bonusing = false; } }
  }

  /* ---- events ---- */
  m.on('enter', () => {
    fixProf(); pendN = 0; pt = 0; readCalm();
    const st = S.stage | 0, sp = G.STAGES;
    for (let i = 0; i <= st && i < sp.length; i++) prof.seenSp[sp[i]] = 1;
    for (let i = 0; i < st && i < REACH.length; i++) award(REACH[i]);
  });
  m.on('resize', readCalm);

  m.on('kill', (npc, by, rho) => {
    if (by !== P) return;
    const c = prof.c; c.kills++;
    award('first_blood');
    chk('hundred_kills', c.kills >= 100);
    chk('bigger_than_you', rho >= 1.25);
    chk('giant_slayer', rho >= 2);
    chk('legend_kill', npc && npc.legend);
    run.kt[run.kn % 3] = run.t; run.kn++;
    if (run.kn >= 3) chk('triple_bite', run.t - run.kt[run.kn % 3] <= 10);
  });
  m.on('eat', (gain, src) => {
    if (bonusing || !(gain > 0)) return;
    const c = prof.c; c.meals++; run.meals++;
    if (src && src.swallow > 0) { c.gulp++; award('swallowed'); chk('fifty_gulps', c.gulp >= 50); }
    chk('feast', run.meals >= 12);
    chk('full_belly', c.meals >= 300);
  });
  m.on('evolve', stage => {
    const sp = G.STAGES[stage]; if (sp) prof.seenSp[sp] = 1;
    if (stage >= 1 && stage <= 5) award(REACH[stage - 1]);
    chk('speed_hatch', stage === 1 && S.stats && S.stats.time <= 60);
    chk('all_species', keys(prof.seenSp) >= 6);
  });
  m.on('apex', () => { award('apex'); chk('fast_apex', S.stats && S.stats.time <= 480); });
  m.on('trait', key => {
    const tk = prof.c.tk;
    if (key && !tk[key] && keys(tk) < 40) tk[key] = 1;
    chk('traits_6', keys(tk) >= 6);
  });
  m.on('hurt', () => { run.noHit = 0; run.chk = .25; });
  m.on('death', () => { run.hatchNight = 0; run.nightOk = 0; run.storm = 0; run.stormT = 0; run.chk = 0; });
  m.on('respawn', () => { run.noHit = 0; award('first_death'); });
  m.on('roar', (r, scared) => chk('roar_scare', scared >= 5));
  m.on('treefall', () => award('felled'));
  m.on('feat', (id, data) => {
    if (id === 'trophy:won') return;
    if (id === 'weather:storm') { if (data >= .5) run.storm = 1; return; }
    if (id === 'weather:clear' || (id === 'weather:rain' && data < .3)) { run.storm = 0; return; }
    if (BOSS_FEATS.indexOf(id) >= 0) { prof.c.bosses++; award('boss_slain'); return; }
    if (SEEN_FEATS.indexOf(id) >= 0) { prof.c.feats[id] = 1; chk('wild_ones', keys(prof.c.feats) >= 5); }
  });

  m.on('sim', dt => {
    run.t += dt;
    if (!P.dead) {
      run.noHit += dt;
      if (run.noHit >= 60) award('no_hit_minute');
      const night = W.night;
      if (night > .7) run.nightOk = 1;
      else if (night < .2 && run.nightOk) { run.nightOk = 0; prof.c.nights++; chk('nights_5', prof.c.nights >= 5); }
      if (S.stage === 0 && night > .5) run.hatchNight += dt;
      else if (night < .3) { if (run.hatchNight >= 40 && S.stage === 0) award('night_hatchling'); run.hatchNight = 0; }
      if (run.storm) { run.stormT += dt; if (run.stormT >= 30) award('storm_survivor'); }
      if (run.chk > 0) { run.chk -= dt; if (run.chk <= 0) { run.chk = 0; chk('close_call', P.hp > 0 && P.hp / P.maxHp < .1); } }
    }
    if (pt > 0) pt -= dt;
    if (pendN > 0 && pt <= 0 && S.mode === 'play' && !P.dead) announce();
    if (saveCD > 0) saveCD -= dt;
    if (dirty && saveCD <= 0) { dirty = false; saveCD = 5; if (G.save) G.save(); }
  });

  /* ---- the Trophies page ---- */
  m.css(`
    .m-achievements .tile { position: relative; padding-right: 22px; min-height: 56px; }
    .m-achievements .tile.on::before { content: ''; position: absolute; top: 9px; right: 9px; width: 8px; height: 8px; background: var(--ember, #f2b03c); transform: rotate(45deg); }
    .m-achievements .tile.locked b { color: var(--bone-dim); }
    .m-achievements .tile.new { animation: m-ach-new 1.2s ease-out 1; }
    .m-achievements .tile .cnt { display: block; font: 600 .82rem var(--display, var(--ui)); letter-spacing: .06em; color: var(--bone); margin-top: 3px; }
    .m-achievements .tile .mbar { display: block; width: 100%; margin-top: 4px; background: rgba(243, 234, 216, .12); }
    .m-achievements .tot { margin: 4px 0 2px; } .m-achievements .tot .mbar { display: block; width: 100%; }
    .m-achievements .phead { margin: 14px 0 7px; } .m-achievements .pnote { margin: 8px 0; }
    @keyframes m-ach-new { 0%, 100% { box-shadow: 0 0 0 0 rgba(242, 176, 60, 0); } 40% { box-shadow: 0 0 0 3px rgba(242, 176, 60, .55); } }
    @media (prefers-reduced-motion: reduce) { .m-achievements .tile.new { animation: none; } }
  `);
  const el$ = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const bar = (cls, p) => { const b = el$('span', 'mbar ' + cls), i = document.createElement('i'); i.style.transform = 'scaleX(' + G.clamp(p, 0, 1).toFixed(3) + ')'; b.appendChild(i); return b; };

  m.panel({ title: 'Trophies', order: 20, render(el) {
    fixProf();
    const wrap = el$('div', 'm-achievements'); el.appendChild(wrap);
    let won = 0, newest = '', top = 0;
    for (const d of DEFS) { const o = prof.won[d.id]; if (o) { won++; if (o > top) { top = o; newest = d.id; } } }
    const tot = el$('div', 'tot'), row = el$('div', 'prow', 'Collected'), val = el$('b', '', won + ' / ' + DEFS.length);
    row.appendChild(val); tot.appendChild(row); tot.appendChild(bar('', won / DEFS.length)); wrap.appendChild(tot);
    if (!won) wrap.appendChild(el$('div', 'pnote', 'Nothing won yet. Hunt, grow, survive.'));
    for (let g = 0; g < GROUPS.length; g++) {
      wrap.appendChild(el$('div', 'phead', GROUPS[g]));
      const grid = el$('div', 'pgrid'); wrap.appendChild(grid);
      for (const d of DEFS) {
        if (d.group !== g) continue;
        const on = !!prof.won[d.id], t = el$('div', 'tile ' + (on ? 'on' : 'locked') + (d.id === newest ? ' new' : ''));
        t.appendChild(el$('b', '', d.name)); t.appendChild(document.createTextNode(d.text));
        if (d.goal) {
          const v = on ? d.goal : lim(Math.max(0, +d.get() || 0), d.goal);
          if (v >= d.goal) t.appendChild(el$('span', 'cnt', 'Done'));
          else { t.appendChild(el$('span', 'cnt', v + ' / ' + d.goal)); t.appendChild(bar('', v / d.goal)); }
        }
        grid.appendChild(t);
      }
    }
  } });

  /* ---- debug handle ---- */
  window.__achievements = {
    defs: DEFS.length,
    award: id => award(id),
    list: () => Object.keys(prof.won),
    pump: () => { if (pendN > 0) announce(); },
    reset: () => { prof.won = {}; prof.n = 0; prof.seenSp = {}; prof.c = {}; fixProf(); pendN = 0; },
    state: () => ({ won: keys(prof.won), pend: pendN, run, c: prof.c }),
  };
});
