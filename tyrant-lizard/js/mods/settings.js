'use strict';
/* Tyrant Lizard · settings — comfort and control: vibration, screen shake, flashes, camera distance,
   left-handed buttons, large HUD text, an FPS counter and colour-blind-safe threat colours.
   Publishes G.opts.cb (bool) and G.opts.cbCol = { threat, safe, neutral } hex numbers for other modules:
   with cb on, draw threats with cbCol.threat (sky blue) instead of red, safe/pickups with cbCol.safe. */
G.mod('settings', m => {
  const reduced = (() => { try { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } })();
  const SHAKE = { Off: 0, Low: .4, Full: 1 }, FLASH = { Off: 0, Dim: .35, Full: 1 }, CAM = { Near: .8, Normal: 1, Far: 1.35 };
  const KEYS = { haptics: ['On', 'Off'], shake: ['Off', 'Low', 'Full'], flash: ['Off', 'Dim', 'Full'], cam: ['Near', 'Normal', 'Far'], hand: ['Right', 'Left'], text: ['Normal', 'Large'], fps: ['Off', 'On'], cb: ['Off', 'On'] };
  const CB_COL = { threat: 0x3aa0ff, safe: 0xf2b03c, neutral: 0xf3ead8 };
  let fpsOn = false, acc = 0, n = 0, shownFps = -1;

  const chip = m.hud('tr', 'chip'); chip.hidden = true;
  const num = document.createElement('b'), unit = document.createElement('span');
  unit.textContent = 'FPS'; unit.style.fontSize = '.66rem'; chip.appendChild(num); chip.appendChild(unit);

  function apply() {
    try {
      if (!G.opts || typeof G.opts !== 'object') G.opts = { haptics: true, shake: 1, flash: 1 };
      const o = G.opts, cb = cbG() === 'On';
      o.haptics = hapG() === 'On'; o.shake = SHAKE[shakeG()]; o.flash = FLASH[flashG()];
      o.cb = cb; o.cbCol = CB_COL;
      const cl = document.body.classList;
      cl.toggle('m-settings-left', handG() === 'Left'); cl.toggle('m-settings-big', textG() === 'Large'); cl.toggle('m-settings-cb', cb);
      const st = document.documentElement.style;
      if (cb) st.setProperty('--blood', '#3aa0ff'); else st.removeProperty('--blood');
      fpsOn = fpsG() === 'On'; chip.hidden = !fpsOn;
      if (!fpsOn) { acc = 0; n = 0; }
    } catch (e) {}
  }
  const safe = f => { try { f(); } catch (e) {} };
  const mk = (key, label, def, pre) => m.setting({ key, label, values: KEYS[key], def, onChange: () => { apply(); if (pre) safe(pre); } });

  const hapG = mk('haptics', 'Vibration', 'On', () => { if (hapG() === 'On' && navigator.vibrate) navigator.vibrate(40); });
  const shakeG = mk('shake', 'Screen shake', reduced ? 'Off' : 'Full', () => { if (shakeG() !== 'Off') G.ui.shake(.5); });
  const flashG = mk('flash', 'Flashes', reduced ? 'Dim' : 'Full', () => { if (flashG() !== 'Off') G.ui.flash(.4); });
  const camG = mk('cam', 'Camera distance', 'Normal');
  const handG = mk('hand', 'Action buttons', 'Right');
  const textG = mk('text', 'HUD text', 'Normal');
  const fpsG = mk('fps', 'FPS counter', 'Off');
  const cbG = mk('cb', 'Colour-blind colours', 'Off');

  m.modify('camDist', v => v * (CAM[camG()] || 1));

  m.css(`
.m-settings-left .acts{right:auto;left:calc(var(--sl) + 16px);flex-direction:row-reverse}
.m-settings-left #slot-acts{right:auto;left:calc(var(--sl) + 20px);flex-direction:row}
.m-settings-big .who{transform:scale(1.25);transform-origin:top left;width:min(46vw,200px)}
.m-settings-big #note,.m-settings-big #caption,.m-settings-big #toast{zoom:1.15}
.m-settings-cb .meter.hp i{background-image:repeating-linear-gradient(135deg,rgba(0,0,0,.28) 0 3px,transparent 3px 6px)}
`);

  m.on('frame', dt => {
    if (!fpsOn || !(dt > 0) || dt > .25) return;
    acc += dt; n++;
    if (acc < .5) return;
    const f = Math.round(n / acc); acc = 0; n = 0;
    if (f === shownFps) return;
    shownFps = f; num.textContent = String(f);
    num.style.color = f >= 45 ? 'var(--ember)' : 'var(--bone)';
    chip.classList.toggle('warn', f < 30);
  });
  m.on('enter', apply);
  apply();

  window.__settings = {
    set(key, value) {
      try {
        const vals = KEYS[key]; if (!vals || vals.indexOf(value) < 0) return false;
        const p = G.modData.profile, st = p._settings || (p._settings = {});
        st['settings.' + key] = value; apply(); return true;
      } catch (e) { return false; }
    },
    get() {
      const o = G.opts || {};
      return { shake: o.shake, flash: o.flash, haptics: o.haptics, cb: o.cb, left: document.body.classList.contains('m-settings-left'),
        big: document.body.classList.contains('m-settings-big'), camMult: CAM[camG()], fpsShown: !chip.hidden,
        blood: getComputedStyle(document.documentElement).getPropertyValue('--blood').trim() };
    },
    fps() { return shownFps; }
  };
});
