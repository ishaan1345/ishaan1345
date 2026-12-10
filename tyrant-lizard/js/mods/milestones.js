'use strict';
/* Tyrant Lizard · milestones — a sense of scale: banner notes as the animal outgrows real-world animals and machines,
   saved personal records (sprint, meal, kills in a minute, egg to apex), and one-line summaries of a life and of apex.
   Notes only; a "Records" page in the pause menu keeps the bests and the comparisons left behind. */
G.mod('milestones', m => {
  /* [kind, threshold, title, text, tone, short name]; kind M = kg via G.massAt, L = metres */
  const LADDER = [
    ['M', .6, 'Heavier than a grey squirrel', 'A grey squirrel: about 0.6 kg.', '', 'Grey squirrel'],
    ['L', .76, 'Longer than a house cat', 'A house cat: 0.76 m, nose to tail tip.', '', 'House cat'],
    ['M', 2, 'Heavier than a chicken', 'A farm hen: about 2 kg.', '', 'Chicken'],
    ['M', 6, 'Heavier than a red fox', 'A red fox: about 6 kg.', '', 'Red fox'],
    ['L', 1.6, 'Longer than a grey wolf', 'A grey wolf: 1.6 m, nose to tail.', '', 'Grey wolf'],
    ['M', 12, 'Heavier than a coyote', 'A coyote: about 12 kg.', '', 'Coyote'],
    ['M', 70, 'Heavier than a grown man', 'An adult man: about 70 kg.', '', 'Grown man'],
    ['L', 4.5, 'Longer than a family car', 'A family car: about 4.5 m.', '', 'Family car'],
    ['L', 5.5, 'Longer than a saltwater crocodile', 'A big saltwater crocodile: 5.5 m.', '', 'Saltwater crocodile'],
    ['M', 300, 'Heavier than a grizzly bear', 'A grizzly boar: about 300 kg.', 'gold', 'Grizzly bear'],
    ['M', 700, 'Heavier than a bull moose', 'A bull moose: about 700 kg.', '', 'Bull moose'],
    ['M', 1200, 'Heavier than a giraffe', 'A bull giraffe: about 1.2 t.', '', 'Giraffe'],
    ['M', 1800, 'Heavier than a hippopotamus', 'A bull hippo: about 1.8 t.', '', 'Hippopotamus'],
    ['L', 9, 'Longer than a killer whale', 'A big bull orca: about 9 m.', '', 'Killer whale'],
    ['M', 2300, 'Heavier than a white rhino', 'A white rhino bull: about 2.3 t.', '', 'White rhino'],
    ['M', 4000, 'Heavier than an Asian elephant', 'An Asian elephant bull: about 4 t.', '', 'Asian elephant'],
    ['M', 6000, 'Heavier than an African elephant', 'An African elephant bull: about 6 t.', 'gold', 'African elephant'],
    ['L', 12, 'Longer than a city bus', 'A city bus: 12 m, bumper to bumper.', 'gold', 'City bus']
  ];
  const NL = LADDER.length, GAP = 3.2, COOL = 60;
  const run = m.run({ next: 0, lifeT0: 0, lifeK0: 0, sprint: 0, meal: 0, mealWhat: '', kpm: 0, apexSaid: 0 });
  const prof = m.profile({ v: 1, reached: -1, sprint: 0, meal: 0, mealWhat: '', kpm: 0, apexT: 0 });

  /* ---- transient state ---- */
  const Q = []; for (let i = 0; i < 4; i++) Q.push({ title: '', text: '', tone: '', pri: 0, seq: 0, on: false });
  const kills = new Float64Array(32);
  let qN = 0, seq = 0, gapT = 0, ladderT = 0, recordCooldown = 0;
  let px = 0, pz = 0, havePos = false, sprintD = 0, sprintOn = false, quietT = 0;
  let mPrev = 0, needMass = true, mealKg = 0, mealSrc = null, mealName = '', mealT = 0;
  let kpmNow = 0, kpmSettle = 0, kpmOld = 0;
  let pendingSummary = null, summaryT = 0, pendingApex = null, apexT = 0;

  const num = x => Number(x) || 0, r1 = x => Math.round(x * 10) / 10;
  const commas = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fmtL = L => L.toFixed(L < 10 ? 1 : 0) + ' m';
  const fmtD = d => d < 10 ? d.toFixed(1) : String(Math.round(d));
  const fmtKg = kg => typeof G.fmtMass === 'function' ? G.fmtMass(kg) : Math.round(kg) + ' kg';
  const fmtT = t => { const s = Math.max(0, Math.round(t)); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60 < 10 ? '0' : '') + (s % 60) + ' s'; };
  const massNow = () => { const P = G.P, S = G.S; return typeof G.massAt === 'function' && P && P.sp && S ? G.massAt(P.sp, S.g) : 0; };

  /* ---- own paced note queue ---- */
  function push(title, text, tone, pri) {
    let s = null;
    for (let i = 0; i < 4; i++) if (!Q[i].on) { s = Q[i]; break; }
    if (!s) {
      for (let i = 0; i < 4; i++) { const q = Q[i]; if (q.pri < pri && (!s || q.pri < s.pri || (q.pri === s.pri && q.seq < s.seq))) s = q; }
      if (!s) return;
    } else qN++;
    s.title = title; s.text = text; s.tone = tone; s.pri = pri; s.seq = ++seq; s.on = true;
  }
  function pump(dt) {
    gapT -= dt;
    if (gapT > 0 || qN <= 0) return;
    let b = null;
    for (let i = 0; i < 4; i++) { const q = Q[i]; if (q.on && (!b || q.pri > b.pri || (q.pri === b.pri && q.seq < b.seq))) b = q; }
    if (!b) return;
    b.on = false; qN--; gapT = GAP;
    if (G.ui && typeof G.ui.note === 'function') G.ui.note(b.title, b.text, b.tone);
  }

  /* ---- size ladder ---- */
  function advance(quiet) {
    const P = G.P; if (!P) return;
    const mass = massNow(); let last = -1;
    while (run.next < NL) {
      const e = LADDER[run.next];
      if (!(e[0] === 'M' ? mass >= e[1] : P.L >= e[1])) break;
      last = run.next++;
    }
    if (last < 0) return;
    if (run.next - 1 > prof.reached) prof.reached = run.next - 1;
    if (!quiet) push(LADDER[last][2], LADDER[last][3], LADDER[last][4], 2);
  }

  /* ---- records ---- */
  function announce(title, text) {
    if (recordCooldown > 0) return;
    push(title, text, 'gold', 1); recordCooldown = COOL;
  }
  function sprintRecord(d) {
    d = r1(d); if (d > run.sprint) run.sprint = d;
    if (d <= prof.sprint) return;
    const old = prof.sprint; prof.sprint = d;
    if (old > 0 && d >= old * 1.25) announce('New record: longest sprint', fmtD(d) + ' m in one burst. Old best ' + fmtD(old) + ' m.');
  }
  function mealRecord(kg, name) {
    kg = r1(kg); if (kg > run.meal) { run.meal = kg; run.mealWhat = name.slice(0, 40); }
    if (kg <= prof.meal) return;
    const old = prof.meal; prof.meal = kg; prof.mealWhat = name.slice(0, 40);
    if (old > 0 && kg >= old * 1.25) announce('New record: biggest meal', fmtKg(kg) + (name ? ' from one ' + name : ' in one sitting') + '. Old best ' + fmtKg(old) + '.');
  }
  function kpmRecord(n) {
    if (n > run.kpm) run.kpm = n;
    if (n > prof.kpm && n >= 3) { if (kpmSettle <= 0) kpmOld = prof.kpm; prof.kpm = n; kpmSettle = 4; }
  }
  function endSprint() {
    const P = G.P;
    if (sprintOn && P && sprintD >= Math.max(8, 4 * P.L)) sprintRecord(sprintD);
    sprintOn = false; sprintD = 0; quietT = 0;
  }
  function endMeal() {
    if (mealKg > 0) mealRecord(mealKg, mealName);
    mealKg = 0; mealSrc = null; mealName = ''; mealT = 0;
  }

  /* ---- events ---- */
  m.on('enter', () => {
    const S = G.S, P = G.P;
    run.next = Math.min(NL, Math.max(0, num(run.next))); run.lifeT0 = num(run.lifeT0); run.lifeK0 = num(run.lifeK0);
    run.sprint = num(run.sprint); run.meal = num(run.meal); run.kpm = num(run.kpm); run.mealWhat = String(run.mealWhat || '').slice(0, 40);
    prof.reached = Math.min(NL - 1, Math.max(-1, num(prof.reached))); prof.sprint = num(prof.sprint); prof.meal = num(prof.meal);
    prof.kpm = num(prof.kpm); prof.apexT = num(prof.apexT); prof.mealWhat = String(prof.mealWhat || '').slice(0, 40);
    for (let i = 0; i < 4; i++) Q[i].on = false;
    qN = 0; gapT = 0; ladderT = 0; recordCooldown = 0; havePos = false; sprintD = 0; sprintOn = false; quietT = 0;
    mealKg = 0; mealSrc = null; mealName = ''; mealT = 0; kpmNow = 0; kpmSettle = 0; kpmOld = 0;
    kills.fill(-1e9); pendingSummary = null; summaryT = 0; pendingApex = null; apexT = 0;
    mPrev = massNow(); needMass = true;
    if (S && P) advance(true);
  });

  m.on('sim', dt => {
    const P = G.P, S = G.S; if (!P || !S) return;
    if (needMass) { mPrev = massNow(); needMass = false; }
    if (recordCooldown > 0) recordCooldown -= dt;
    ladderT += dt;
    if (ladderT >= .25) { ladderT = 0; advance(false); }

    /* sprint integrator */
    if (havePos) {
      const d = Math.hypot(P.x - px, P.z - pz);
      if (P.sprinting && !P.dead && !P.swim && d <= P.run * 3 * dt + 1) { sprintD += d; sprintOn = true; quietT = 0; }
      else if (sprintOn && (P.dead || !P.sprinting)) { quietT += dt; if (quietT >= .4 || P.dead) endSprint(); }
      else if (sprintOn && P.swim) endSprint();
    }
    px = P.x; pz = P.z; havePos = true;

    if (mealKg > 0) { mealT += dt; if (mealT > 2.5) endMeal(); }
    if (kpmSettle > 0) {
      kpmSettle -= dt;
      if (kpmSettle <= 0 && kpmOld > 0 && prof.kpm > kpmOld) announce('New record: kills in a minute', prof.kpm + ' kills inside sixty seconds. Old best ' + kpmOld + '.');
    }
    if (summaryT > 0) { summaryT -= dt; if (summaryT <= 0 && pendingSummary) { push(pendingSummary[0], pendingSummary[1], '', 3); pendingSummary = null; } }
    if (apexT > 0) { apexT -= dt; if (apexT <= 0 && pendingApex) { push(pendingApex[0], pendingApex[1], 'gold', 3); pendingApex = null; } }
    pump(dt);
  });

  m.on('eat', (gain, src) => {
    const mNow = massNow(), dm = mNow - mPrev; mPrev = mNow;
    if (!(dm > 0)) return;
    if (mealKg > 0 && (src !== mealSrc || mealT > 2.5)) endMeal();
    mealKg += dm; mealT = 0; mealSrc = src || null; mealName = src && src.sp && src.sp.name ? String(src.sp.name) : '';
  });

  m.on('kill', (npc, by) => {
    const S = G.S; if (by !== G.P || !S || !S.stats) return;
    const now = S.stats.time; let n = 0, oldest = 0;
    for (let i = 1; i < 32; i++) if (kills[i] < kills[oldest]) oldest = i;
    kills[oldest] = now;
    for (let i = 0; i < 32; i++) if (kills[i] > now - 60) n++;
    kpmNow = n; kpmRecord(n);
  });

  m.on('death', () => {
    const S = G.S, P = G.P; endSprint(); endMeal();
    if (!S || !S.stats || !P) return;
    const k = S.stats.kills - run.lifeK0;
    const cmp = run.next > 0 ? ', ' + LADDER[run.next - 1][2].toLowerCase() : '';
    pendingSummary = ['That life', fmtT(S.stats.time - run.lifeT0) + ' · ' + k + (k === 1 ? ' kill' : ' kills') + ' · grew to ' + fmtL(P.L) + cmp + '.'];
    summaryT = 0;
  });

  m.on('respawn', () => {
    const S = G.S; if (S && S.stats) { run.lifeT0 = S.stats.time; run.lifeK0 = S.stats.kills; }
    needMass = true; havePos = false; if (pendingSummary) summaryT = 3;
  });

  m.on('evolve', () => { endSprint(); endMeal(); needMass = true; havePos = false; });

  m.on('apex', () => {
    const S = G.S, P = G.P; if (!S || !S.stats || !P || run.apexSaid) return;
    run.apexSaid = 1;
    const t = S.stats.time, hatch = G.SP && G.SP.compy ? G.SP.compy.mass[0] : 0;
    let text = '0.6 m to ' + P.L.toFixed(1) + ' m in ' + fmtT(t) + '.';
    if (hatch > 0) text += ' ' + commas(Math.round(massNow() / hatch)) + ' times your hatchling weight.';
    if (prof.apexT <= 0 || t < prof.apexT) {
      if (prof.apexT > 0) text += ' A new best.';
      prof.apexT = r1(t); if (typeof G.save === 'function') G.save();
    } else text += ' Best: ' + fmtT(prof.apexT) + '.';
    pendingApex = ['Egg to apex', text]; apexT = 3.5;
  });

  /* ---- Records page ---- */
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function row(parent, label, value) { const r = el('div', 'prow', label); r.appendChild(el('b', '', value)); parent.appendChild(r); }
  const mealStr = (kg, what) => fmtKg(kg) + (what ? ' · ' + what : '');
  m.panel({
    title: 'Records', order: 40,
    render(root) {
      const P = G.P, S = G.S;
      root.appendChild(el('div', 'phead', 'Since the egg'));
      row(root, 'Longest sprint', run.sprint > 0 ? fmtD(run.sprint) + ' m' : 'None yet');
      row(root, 'Biggest meal', run.meal > 0 ? mealStr(run.meal, run.mealWhat) : 'None yet');
      row(root, 'Most kills in a minute', run.kpm > 0 ? String(run.kpm) : 'None yet');
      if (P && S) row(root, 'Size now', fmtL(P.L) + (typeof G.massAt === 'function' && P.sp ? ' · ' + fmtKg(massNow()) : ''));
      root.appendChild(el('div', 'phead', 'Best on this device'));
      row(root, 'Longest sprint', prof.sprint > 0 ? fmtD(prof.sprint) + ' m' : 'None yet');
      row(root, 'Biggest meal', prof.meal > 0 ? mealStr(prof.meal, prof.mealWhat) : 'None yet');
      row(root, 'Most kills in a minute', prof.kpm > 0 ? String(prof.kpm) : 'None yet');
      row(root, 'Egg to apex', prof.apexT > 0 ? fmtT(prof.apexT) : 'Not yet');
      root.appendChild(el('div', 'phead', 'Outgrown'));
      const got = Math.max(prof.reached, run.next - 1) + 1;
      root.appendChild(el('div', 'pnote', got + ' of ' + NL + ' animals and machines left behind.'));
      const grid = el('div', 'pgrid');
      for (let i = 0; i < NL; i++) {
        const e = LADDER[i], on = i < got, t = el('div', on ? 'tile' + (i === run.next - 1 ? ' on' : '') : 'tile locked');
        t.appendChild(el('b', '', on ? e[5] : 'Unknown'));
        t.appendChild(document.createTextNode(on ? (e[0] === 'L' ? e[1] + ' m' : fmtKg(e[1])) : 'Keep growing.'));
        grid.appendChild(t);
      }
      root.appendChild(grid);
    }
  });

  window.__milestones = {
    state: () => ({ next: run.next, reached: prof.reached, run: Object.assign({}, run), prof: Object.assign({}, prof), queued: qN, kpmNow, sprintD, mealKg }),
    cross: i => { const e = LADDER[i]; if (!e) return; run.next = Math.max(run.next, i + 1); if (i > prof.reached) prof.reached = i; push(e[2], e[3], e[4], 2); },
    record: (kind, v) => { if (kind === 'sprint') sprintRecord(v); else if (kind === 'meal') mealRecord(v, ''); else if (kind === 'kpm') kpmRecord(v); },
    cool: () => { recordCooldown = 0; },
    summary: () => pendingSummary,
    ladder: NL
  };
});
