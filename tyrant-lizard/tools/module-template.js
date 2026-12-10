'use strict';
/* Tyrant Lizard · <feature> — <one line saying what the player gets>.
   TEMPLATE showing the house idioms. Copy the shape, not the content. */
G.mod('example', m => {
  const T = THREE, { clamp, rnd, TAU } = G, P = G.P, S = G.S, W = G.world;
  const run = m.run({ found: 0 });            // per-life, saved
  const prof = m.profile({ best: 0 });        // per-device, saved

  /* ---- a pooled, instanced effect: one draw call, no allocation after setup ---- */
  const N = 64, geo = new T.ConeGeometry(.5, 1, 5), mat = new T.MeshPhongMaterial({ color: G.col(0xf2b03c), flatShading: true });
  const mesh = new T.InstancedMesh(geo, mat, N); mesh.frustumCulled = false; mesh.count = 0; G.scene.add(mesh);
  const items = []; for (let i = 0; i < N; i++) items.push({ on: false, x: 0, y: 0, z: 0, t: 0 });
  const mx = new T.Matrix4(), q = new T.Quaternion(), pos = new T.Vector3(), scl = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  function add(x, z) { for (const it of items) if (!it.on) { it.on = true; it.x = x; it.z = z; it.y = G.groundY(x, z); it.t = 0; return it; } return null; }
  function clear() { for (const it of items) it.on = false; mesh.count = 0; }

  /* ---- HUD: build once, write only when the value changes ---- */
  const chip = m.hud('tl', 'chip'); chip.hidden = true;
  const lab = document.createElement('b'); lab.textContent = 'Found'; const val = document.createTextNode(' 0'); chip.appendChild(lab); chip.appendChild(val);
  let shown = -1; const paint = () => { if (shown !== run.found) { shown = run.found; val.textContent = ' ' + shown; chip.hidden = shown === 0; } };

  m.on('enter', () => { clear(); paint(); });                    // a life begins: reset transient state
  m.on('sim', dt => {                                            // rules: only while playing
    if (Math.random() < dt * .2) add(P.x + rnd(-20, 20) , P.z + rnd(-20, 20));
    for (const it of items) if (it.on && Math.hypot(it.x - P.x, it.z - P.z) < P.L) {
      it.on = false; run.found++; prof.best = Math.max(prof.best, run.found); paint();
      G.feed(.02, it.x, it.y + .5, it.z); G.ui.note('Found one', run.found + ' this life', 'gold'); G.emit('feat', 'landmark:found', 'example');
    }
  });
  m.on('frame', (dt, mode, sdt) => {                             // visuals: every frame, title screen included
    let n = 0;
    for (const it of items) { if (!it.on) continue; it.t += sdt;
      pos.set(it.x, it.y + .6 + Math.sin(it.t * 3) * .1, it.z); q.setFromAxisAngle(up, it.t); scl.setScalar(clamp(it.t * 2, 0, 1) * .5);
      mesh.setMatrixAt(n++, mx.compose(pos, q, scl)); }
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
  });
  m.modify('speed', v => run.found > 5 ? v * 1.05 : v);          // a stat tweak, guarded by this module's own state
  m.panel({ title: 'Example', render(el) { const r = document.createElement('div'); r.className = 'prow'; r.textContent = 'Best'; const b = document.createElement('b'); b.textContent = String(prof.best); r.appendChild(b); el.appendChild(r); } });
});
