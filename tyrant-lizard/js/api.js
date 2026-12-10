'use strict';
/* =============================================================================================
   TYRANT LIZARD · MODULE API                                   (read all of this before coding)
   =============================================================================================
   Every feature beyond the core game lives in ONE file, js/mods/<name>.js, written like this:

       G.mod('weather', m => {
         const run = m.run({ wet: 0 });                 // saved with this life
         m.on('sim', dt => { ... });                    // game events
         m.modify('speed', v => v * .95);               // adjust a number the game computes
       });

   The setup function runs once at start-up, after the 3D world, the player object and G.ui
   exist. A module that throws is caught; after 8 errors it is switched off and its HUD hidden,
   and the rest of the game carries on. Never edit another file. Never replace a G.* function.

   --------------------------------------------------------------------------------------------
   1. THE MODULE HANDLE  m
   --------------------------------------------------------------------------------------------
   m.name                      the module's name
   m.on(event, fn)             listen to a game event (section 2)
   m.modify(stat, fn)          fn(value, ctx) -> new value, for a named number (section 3)
   m.run(defaults)             -> object saved inside THIS LIFE's save. It is reset to `defaults`
                               when a new egg hatches and refilled when a save is continued. Keep
                               the same object (never reassign it); JSON-safe values only; small.
   m.profile(defaults)         -> object saved for this DEVICE, kept across lives (unlocks, bests).
   m.css(text)                 add a stylesheet. Prefix every selector with .m-<name> or #m-<name>.
   m.hud(slot, className)      -> a new <div class="m-<name> ..."> inside a HUD slot. Slots:
                                 'tl'   column under the player's name bars (status chips, trackers)
                                 'tr'   row left of the pause button (tiny indicators, <= 28 px high)
                                 'top'  top-centre strip (one wide bar at a time: boss health, alerts)
                                 'acts' extra round action buttons above Roar/Sprint (use m.action)
                               Slots only show during play. Keep things small: the middle of the
                               screen belongs to the dinosaur.
   m.action({ label, onPress })-> { el, ring(p), show(on), wait(on) }  a round HUD button (max ~2 in
                               the whole game, so only for a real new verb). ring(p) fills 0..1.
   m.panel({ title, render(el), order })   add a page to the pause menu. render(el) is called each
                               time the page opens, with an empty scrollable <div> to fill.
   m.setting({ key, label, values, def, onChange }) -> getter()   a cycle-through switch on the
                               shared Settings page; the choice is saved for the device.
   m.species(key, def)         define an animal (same fields as G.SP entries in js/dino.js; it is
                               merged over the biped/quadruped defaults). Returns the species.
   m.spawnWeight(key, [w0..w5]) let the ambient spawner pick that species; one weight per player
                               stage (0 = never). Built-in weights run .4 (rare) to 6 (everywhere).
   m.trait(key, { name, text })add an adaptation to the evolve-screen pool. Give it its effect
                               with m.modify(..) guarded by `G.S.traits[key]`.
   m.log(...args)              console.log with the module's name in front

   --------------------------------------------------------------------------------------------
   2. EVENTS                    m.on(name, (a, b, c, d) => ...)
   --------------------------------------------------------------------------------------------
   Flow
     'enter' (continued)        a life begins: new egg (false) or a save continued (true). Player is
                                placed, the world is populated, m.run() data is ready. Reset your
                                transient state and remove anything you put in the scene.
     'mode' (mode, prev)        'title' | 'intro' | 'play' | 'evolve' | 'dead' | 'apex' | 'pause'
     'frame' (dt, mode, sdt)    every drawn frame (not while paused), after the camera has moved and
                                before rendering. dt is real seconds; sdt is game seconds (smaller
                                in slow motion). Animate visuals here. Runs on the title screen too.
     'sim' (dt)                 every simulation step while playing. Game rules go here.
     'draw' (ctx, w, h)         2D overlay canvas, CSS pixels, during play only; drawn over the 3D
                                view and under the HUD. Use G.project() for world positions.
     'shadows' ()               add blob shadows now with G.shadowAdd(x, z, width, length, heading)
     'light' (L)                lighting has just been set for the time of day; adjust G.light now
                                (weather, flashes). It is recomputed every frame, so changes do not
                                accumulate: multiply or lerp, every frame you want the effect.
     'pause' () 'resume' () 'save' () 'resize' (w, h) 'quality' (q: 1 high, 0 low)
     'audio' (ctx, out)         the AudioContext exists (first tap). Connect your nodes to `out`.
   Player
     'eat' (gain, source)       growth was gained; source is the carcass/nest/npc or null
     'bite' (npc, dmg)          the player's bite landed
     'hurt' (source, dmg)       the player lost health
     'death' (source) 'respawn' ()
     'roar' (radius, scared)    the player roared; scared = how many animals it stunned
     'evolve' (stage, species)  the player has just become the next species (mid-cutscene)
     'trait' (key)              an adaptation was chosen
     'apex' ()                  full-grown Tyrannosaurus reached
     'treefall' (trunk)         the player pushed a tree over
   Animals
     'spawn' (npc) 'despawn' (npc)
     'damage' (npc, dmg, by)    by is G.P, another npc, or a module's source object
     'kill' (npc, by, rho)      rho = how big it was relative to the player (1 = same weight class)
     'step' (who, x, z, L)      a footfall; who is G.P or an npc
   Between modules
     'feat' (id, data)          the shared bus. A module announces a notable moment with
                                G.emit('feat', id, data); any module may listen (trophies, narration,
                                music, morph unlocks) without knowing who sent it. The ids are fixed:
                                  weather:rain weather:storm weather:fog weather:clear (data: 0..1)
                                  weather:lightning (data: {x, z})     sky:event (data: name)
                                  landmark:found (data: name)          fish:caught
                                  croc:ambush  croc:slain              boss:spawn  boss:slain (data: name)
                                  pack:join (data: size)  pack:lost    alpha:slain  nemesis:slain (data: name)
                                  nighthunters:repelled                migration:start  migration:end
                                  quest:done (data: title)             trophy:won (data: title)
                                  frenzy:start (data: level)  frenzy:end   stealth:ambush
                                  skin:unlocked (data: name)           legacy:gained (data: points)
                                Emit only the ids your own feature owns. Never rely on another module
                                being present: every module must work alone.

   --------------------------------------------------------------------------------------------
   3. STATS                     m.modify(name, (v, ctx) => v * 1.1)
   --------------------------------------------------------------------------------------------
     'maxHp'        multiplier on the player's health (base 1). Call G.sizeUpdate() after it changes.
     'speed'        the player's speed this step (m/s), after sprint and water
     'biteDamage'   damage of a landed bite            ctx.target = the npc
     'damageTaken'  damage about to hit the player     ctx.source = the attacker
     'gain'         growth from a meal (0..1 of a stage)  ctx.source
     'regen'        health regained per second, as a fraction of max
     'staminaDrain' 'staminaRegen'   per second while sprinting / resting
     'roarRadius'   'roarCooldown'
     'alertRadius'  how close the player gets before prey bolts     ctx.npc
     'detectRadius' how far away a big predator notices the player  ctx.npc
     'npcSpeed'     an animal's wanted speed this step              ctx.npc
     'hunterCap'    how many predators may hunt the player at once
     'pop'          how many animals the ambient spawner keeps alive (base 22)
     'fogScale'     0.25..1 pulls the haze in (never out)
     'camDist'      0.6..1.8 multiplier on the chase camera's distance
   ctx is one shared object; read it at once, do not keep it.

   --------------------------------------------------------------------------------------------
   4. WHAT YOU CAN READ AND CALL
   --------------------------------------------------------------------------------------------
   Maths      G.clamp G.lerp G.sstep(a,b,x) G.rnd(a,b) G.pick(arr) G.TAU G.angDiff(a,b) G.hash(x,z,seed)
              G.n2(x,z) Perlin noise -1..1.   G.col(hex) -> THREE.Color in linear space (ALWAYS use
              this for colours; the renderer outputs sRGB with ACES tone mapping).
   three.js   r128, global THREE.  G.scene  G.cam  G.renderer.  Headings: +Z is "forward" at th = 0,
              x += sin(th), z += cos(th).  Y is up.  1 unit = 1 metre.
   Player     G.P  { x, y, z, th, v (speed), L (length, m), hp, maxHp, run (base speed), stam 0..1,
              sprinting, swim, inv (seconds of invulnerability), dead, lust, sp (species), d (model:
              d.mesh), anim, roarCD, roarMax, hurtT }.  Size drives everything: a hatchling is
              0.6 m, the adult rex 12.3 m. Scale effects by P.L.
   State      G.S  { mode, stage 0..5, g growth 0..1, traits {key:1}, seen {speciesKey:1}, apex,
              stats { kills, meals, time (s), deaths, big, bigL }, danger 0|.5|1, pal }
              G.STAGES = ['compy','raptor','dilo','carno','allo','rex'].  G.TRAITS.  G.SP species.
   Animals    G.npcs: array of { key, sp, L, x, y, z, th, v, hp, maxHp, st (state: idle walk flee
              stun aggro wind lunge recover feed dead), tgt, dead, meat, legend, nest, ally, alive,
              d.mesh, anim, data, name }.  G.rhoOf(npc) = its weight class relative to the player:
              < .5 swallowed whole, <= 1.7 can be bitten, > 1.25 with temper 'hunt' = it hunts you.
              sp.temper: 'flee' | 'hunt' | 'defend' | 'titan'.  sp.diet: 'c' meat, 'h' plants.
   Spawning   G.spawn(key, x, z, opts) -> npc.   opts: size (0..1 of adult length), legend, pal
              (colour overrides, section 6), hp / dmg / gain (multipliers), name, data (yours),
              extra: true (do not count toward the ambient population), keep: true (never
              auto-despawn with distance), ally: true (the player cannot bite it, it ignores the
              player, roars do not stun it), biteable: true|false (override the size rule),
              brain(npc, dt, cmd, live) -> true to drive it yourself this step: set cmd.v (m/s),
              cmd.th (heading wanted), cmd.turn (rad/s); set npc.anim.bite/roar/eat for poses.
              G.spawnGroup(key, x, z, opts) a herd.  G.spawnAt(key, rMin, rMax, opts) a herd on dry
              land at W.fog * rMin..rMax from the player (.8..1 is just out of sight); may return
              null.  G.spawnNest(x, z, L).  G.removeNpc(npc).  G.damageNpc(npc, dmg, by).
              G.killNpc(npc, by).  G.ai.flee(npc, from, secs)  G.ai.aggro(npc, target, secs)
              G.ai.calm(npc).  G.huntersOn() -> predators after the player right now.
   Player     G.feed(gain, x, y, z, source)   grant growth (0.05 is a snack, 0.2 a feast).
   verbs      G.hurtPlayer(source, dmg)       source: an npc, or { cause: 'A lightning strike', x, z }.
                                              dmg is halved, then capped at 34% of max health.
              G.doRoar()   G.sizeUpdate(heal)   G.setSpecies(G.STAGES[G.S.stage]) rebuilds the
              player's model (after changing G.S.pal or a trait that changes looks).
   World      G.WATER (water level, y)   G.height(x, z, lod) terrain height (lod 1 = cheap)
              G.groundY(x, z) exact ground under the streamed mesh   G.groundNormal(x, z, e, outVec3)
              G.forest(x, z) -1 open plain .. 1 deep forest    G.trunks [{x,y,z,s}] standing trees
              G.isFelled(t)  G.fellTree(t, dx, dz)   G.water (mesh)
              G.world { time 0..1 (0 dawn, .25 noon, .5 dusk, .75 midnight), dayLen (s), night 0..1,
              day 0..1, fog (stream radius, m), fogVis (visible radius) }
              G.focus { x, y, z, L }  what the camera is centred on (the player, or the wandering
              rex on the title screen). Ambient effects should follow G.focus, not G.P.
              G.light { sun (DirectionalLight), hemi (HemisphereLight), fog (scene.fog), sky (sky
              shader uniforms: uZen uHor uSunCol uCloud colours, uCover 0..1 overcast, uStar), day,
              night, sunDir, lightDir }
              G.uni.uTime  shared shader clock.  G.patch(material, wind 0|1) gives a material the
              wind sway and the see-through window around the player (for tall plants).
   Effects    G.fx.burst(kind, x, y, z, count, scale, dx, dz)   kinds: dust blood chunk leaf shell
              splash glow ember.  G.shadowAdd (inside 'shadows').
              G.slowmo(scale .15..1, seconds <= 2.5)  slow motion for a beat.
              G.camera.cut({ x, y, z, ang, dist, h, lookH, rate } | fn(tLeft, dt) -> spec, seconds)
              borrow the camera to orbit a point (ang = bearing, h = height above the point).
              G.project(x, y, z) -> { x, y, on } in CSS pixels, or null when behind the camera.
              The returned object is reused: read it at once.
   UI         G.ui.note(title, text, tone)   small queued banner for unlocks and milestones; tone
                                             '' | 'gold' | 'blood'. USE THIS for most messages.
              G.ui.toast(title, sub)         the big centre title. Rare, earned moments only.
              G.ui.caption(text, secs)       a line of story text low on the screen (queued).
              G.ui.float(x, y, z, text, 'grow'|'')  a number/word floating up from a world point.
              G.ui.shake(0..1)  G.ui.flash(0..1)  G.ui.buzz(ms)  G.ui.arrow(dx, dz, cssColour, size,
              pulse) an edge-of-screen pointer (call inside 'draw').
              G.opts { haptics, shake, flash }  comfort multipliers the UI honours.
              G.opts may also carry switches other modules set (e.g. G.opts.cb colour-blind-safe
              threat colours); read them defensively.
   Sound      G.audio: roar(L, vol, 'h' for a honk) bite crunch gulp step thud crack hurt squeak
              splash click grow sting.  For your own synthesis use G.audio.ctx and connect to
              G.audio.out (both null until the 'audio' event; mute is handled by `out`).
              G.audio.noiseBuf is 2 s of white noise.  G.audio.mix { wind, bugs, drone, beat } are
              0..1 volumes of the built-in ambience, if you need to duck them.
   Saving     G.save() writes the save now (it also happens every few seconds during play).
   Views      G.vw, G.vh viewport in CSS px.  G.portrait.  G.quality 1|0.

   --------------------------------------------------------------------------------------------
   5. HOUSE RULES
   --------------------------------------------------------------------------------------------
   Feel       The player asked for a power fantasy that is HARD TO DIE in and EASY TO EVOLVE in.
              Add delight, spectacle and reasons to keep playing. Nothing may kill without a clear
              warning and an easy escape; nothing may take growth away; no timers that punish.
              A perfect run from egg to rex takes about 5 minutes of game time; a person, about 10.
   Cost       Phones. Per module: no allocations in 'frame'/'sim'/'draw' (reuse vectors and arrays),
              at most 2 draw calls for ambient effects (InstancedMesh or Points, <= 400 instances),
              no per-frame DOM writes unless the value changed, no new lights, no render targets,
              no shadows maps. Aim for well under 0.3 ms a frame.
   Looks      Low-poly, flat-shaded, sun-lit: MeshPhongMaterial({ vertexColors or color: G.col(..),
              flatShading: true }). Materials keep fog on. A custom ShaderMaterial must end its
              fragment shader with  #include <tonemapping_fragment>  #include <encodings_fragment>.
              In GLSL write 1.-smoothstep(lo,hi,x), never smoothstep(hi,lo,x). InstancedMesh: call
              setColorAt before lowering .count. Set frustumCulled = false on things you move by
              matrix. Dispose what you remove.
   HUD budget One chip per module in 'tl', hidden unless it is telling the player something now.
   HUD        Use the tokens: var(--bone) text, var(--bone-dim) secondary, var(--ember) accent,
              var(--blood) danger, var(--panel) / var(--line) surfaces, var(--ui) and var(--display)
              fonts. Ready-made classes: .chip (.gold .warn; put a <b> inside for the accent word),
              .mbar > i (mini meter; set style.transform = 'scaleX(p)'), .btn, .btn.go, and inside
              panels .prow (label + <b>value</b>), .pgrid + .tile (.locked), .phead, .pnote.
              Build DOM with createElement/textContent, never innerHTML with game data. Touch
              targets >= 44 px. No emoji. Sentence case. Honour prefers-reduced-motion.
   Words      Short, vivid, plain. Real palaeontology where a fact is stated. No jokes that break
              the mood; this is a nature documentary with teeth.

   --------------------------------------------------------------------------------------------
   6. COLOURS OF ANIMALS
   --------------------------------------------------------------------------------------------
   A palette is { base, back, belly, stripe, eye, acc } of hex numbers (any subset). Pass it as
   opts.pal to G.spawn, or set G.S.pal and call G.setSpecies(...) to recolour the player.

   --------------------------------------------------------------------------------------------
   7. TESTING  (URL switches)
   --------------------------------------------------------------------------------------------
   ?mods=a,b   load only these modules      ?mods=none   the bare game      ?nomods=a,b   all but
   G.modStats() -> [{ name, off, errors, ms (avg per frame), calls }]   G.modErrors -> the log
   ============================================================================================= */
(() => {
const G = window.G; if (!G) return;
const defs = [], list = [], handlers = {}, modifiers = {}, panels = [], settings = [];
const data = G.modData = { run: {}, profile: {} };
const clone = o => JSON.parse(JSON.stringify(o === undefined ? {} : o));
const $ = id => document.getElementById(id);
let frames = 0, cur = null;
G.modErrors = [];

let only = null, none = null;
try { const q = new URLSearchParams(location.search); only = q.get('mods'); none = q.get('nomods'); } catch (e) {}
const wanted = name => {
  if (only !== null) { if (only === 'none' || only === '') return false; if (only !== 'all') return only.split(',').indexOf(name) >= 0; }
  if (none) return none.split(',').indexOf(name) < 0;
  return !(G.MODS_OFF && G.MODS_OFF[name]);
};

function fail(m, e, where) {
  m.errors++;
  if (G.modErrors.length < 60) G.modErrors.push({ mod: m.name, where, msg: String(e && e.message || e), stack: String(e && e.stack || '').split('\n').slice(0, 4).join('\n') });
  try { console.error('[mod ' + m.name + '] ' + where + ':', e); } catch (x) {}
  if (m.errors >= 8 && !m.off && !m.core) {
    m.off = true; try { console.error('[mod ' + m.name + '] switched off after repeated errors'); } catch (x) {}
    try { for (const el of document.querySelectorAll('.m-' + m.name)) el.hidden = true; } catch (x) {}
  }
}

G.mod = (name, setup) => { defs.push({ name: String(name), setup }); };

G.emit = (ev, a, b, c, d) => {
  if (ev === 'frame') frames++;
  const hs = handlers[ev]; if (!hs) return;
  for (let i = 0; i < hs.length; i++) {
    const h = hs[i], m = h.m; if (m.off) continue;
    const t0 = performance.now();
    try { h.fn(a, b, c, d); } catch (e) { fail(m, e, ev); }
    m.ms += performance.now() - t0; m.calls++;
  }
};
G.stat = (name, v, ctx) => {
  const ms = modifiers[name]; if (!ms) return v;
  for (let i = 0; i < ms.length; i++) {
    const h = ms[i]; if (h.m.off) continue;
    try { const r = h.fn(v, ctx); if (typeof r === 'number' && r === r) v = r; } catch (e) { fail(h.m, e, 'stat ' + name); }
  }
  return v;
};
G.modStats = () => list.map(m => ({ name: m.name, off: m.off, errors: m.errors, ms: +(m.ms / Math.max(1, frames)).toFixed(4), calls: m.calls }));
G.modsResetStats = () => { frames = 0; for (const m of list) { m.ms = 0; m.calls = 0; } };

function slot(id) { return $('slot-' + id) || $('slot-tl') || document.body; }
function make(name, core) {
  const m = { name, core: !!core, off: false, errors: 0, ms: 0, calls: 0, runDef: null };
  m.on = (ev, fn) => { (handlers[ev] || (handlers[ev] = [])).push({ m, fn }); return m; };
  m.modify = (st, fn) => { (modifiers[st] || (modifiers[st] = [])).push({ m, fn }); return m; };
  m.run = defaults => { m.runDef = JSON.stringify(defaults || {}); return data.run[name] = JSON.parse(m.runDef); };
  m.profile = defaults => data.profile[name] = Object.assign(clone(defaults), data.profile[name] || {});
  m.css = text => { const s = document.createElement('style'); s.dataset.mod = name; s.textContent = text; document.head.appendChild(s); return s; };
  m.hud = (where, cls) => { const el = document.createElement('div'); el.className = 'm-' + name + (cls ? ' ' + cls : ''); slot(where).appendChild(el); return el; };
  m.action = o => {
    const b = document.createElement('button'), s = document.createElement('span'); b.className = 'act mini m-' + name; s.textContent = o.label || ''; b.appendChild(s);
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (G.S.mode !== 'play' || m.off) return; try { o.onPress && o.onPress(); } catch (er) { fail(m, er, 'action'); } });
    slot('acts').appendChild(b);
    return { el: b, ring(p) { b.style.setProperty('--p', G.clamp(p, 0, 1).toFixed(2)); }, show(on) { b.hidden = !on; }, wait(on) { b.classList.toggle('wait', !!on); } };
  };
  m.panel = o => { panels.push({ m, title: o.title || name, render: o.render, order: o.order === undefined ? 50 : o.order }); };
  m.setting = o => {
    const id = name + '.' + o.key, store = data.profile._settings || (data.profile._settings = {});
    if (o.values.indexOf(store[id]) < 0) store[id] = o.def === undefined ? o.values[0] : o.def;
    settings.push({ m, id, o });
    return () => store[id];
  };
  m.species = (key, def) => { const sp = G.SP[key] = G.defSpecies(def); if (!sp.herd) sp.herd = [1, 1]; return sp; };
  m.spawnWeight = (key, w) => { for (let s = 0; s < G.SPAWN.length; s++) if (w[s] > 0 && G.SP[key]) G.SPAWN[s].push([key, w[s]]); };
  m.trait = (key, t) => { G.TRAITS[key] = { name: t.name, text: t.text, mod: name }; };
  m.log = function () { try { console.log.apply(console, ['[' + name + ']'].concat([].slice.call(arguments))); } catch (e) {} };
  return m;
}

/* called by main.js once the world exists: run every module's setup */
G.modsInit = savedProfile => {
  if (savedProfile && typeof savedProfile === 'object') data.profile = clone(savedProfile);
  const core = make('core', true); list.push(core); pauseMenu(core);
  for (const d of defs) {
    if (!wanted(d.name)) continue;
    const m = make(d.name); list.push(m); cur = m;
    try { d.setup(m); } catch (e) { fail(m, e, 'setup'); m.errors = 99; m.off = true; try { for (const el of document.querySelectorAll('.m-' + m.name)) el.hidden = true; } catch (x) {} }
  }
  cur = null; G.mods = list.filter(m => !m.core).map(m => m.name);
};
/* called by main.js when a life begins: reset every module's per-life data, then refill from the save */
G.modsEnter = savedRun => {
  for (const m of list) {
    if (!m.runDef) continue;
    const o = data.run[m.name]; for (const k of Object.keys(o)) delete o[k];
    Object.assign(o, JSON.parse(m.runDef), savedRun && savedRun[m.name] && typeof savedRun[m.name] === 'object' ? clone(savedRun[m.name]) : null);
  }
};

/* ---- pause-menu pages and the shared Settings page ---- */
function pauseMenu(core) {
  const box = $('pausePanels'), scr = $('panel'), body = $('panelBody'), title = $('panelTitle'), back = $('panelBack');
  if (!box || !scr) return;
  const close = () => { scr.hidden = true; };
  const open = p => {
    title.textContent = p.title; body.textContent = ''; body.scrollTop = 0;
    try { p.render(body); } catch (e) { fail(p.m, e, 'panel'); body.textContent = 'This page could not be shown.'; }
    $('pause').hidden = true; scr.hidden = false;
  };
  back.addEventListener('click', () => { try { G.audio.click(); } catch (e) {} close(); if (G.S.mode === 'pause') $('pause').hidden = false; });
  core.on('pause', () => {
    box.textContent = '';
    const all = panels.filter(p => !p.m.off).sort((a, b) => a.order - b.order);
    if (settings.some(s => !s.m.off)) all.push({ m: core, title: 'Settings', render: renderSettings });
    for (const p of all) { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = p.title; b.addEventListener('click', () => { try { G.audio.click(); } catch (e) {} open(p); }); box.appendChild(b); }
    box.hidden = !all.length;
  });
  core.on('mode', mode => { if (mode !== 'pause') close(); });
  function renderSettings(el) {
    const store = data.profile._settings || (data.profile._settings = {});
    for (const s of settings) {
      if (s.m.off) continue;
      const b = document.createElement('button'); b.className = 'btn small wide';
      const paint = () => { b.textContent = s.o.label + ': ' + store[s.id]; }; paint();
      b.addEventListener('click', () => {
        const v = s.o.values; store[s.id] = v[(v.indexOf(store[s.id]) + 1) % v.length]; paint();
        try { G.audio.click(); if (s.o.onChange) s.o.onChange(store[s.id]); } catch (e) { fail(s.m, e, 'setting'); }
        if (G.save) G.save();
      });
      el.appendChild(b);
    }
  }
}
})();
