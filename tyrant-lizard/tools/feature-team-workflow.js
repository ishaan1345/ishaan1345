export const meta = {
  name: 'tyrant-lizard-feature-teams',
  description: 'Feature teams for the Tyrant Lizard game: a game designer, a developer and a QA engineer per module',
  phases: [
    { title: 'Design', detail: 'a game designer writes the spec for each feature' },
    { title: 'Build', detail: 'a developer implements the feature as one module file' },
    { title: 'QA', detail: 'a QA engineer plays, reviews and fixes the module' },
  ],
}

const ROOT = '/home/user/ishaan1345/tyrant-lizard'
const SCR = '/home/user/ishaan1345/tyrant-lizard'   // NOTE: prompts below still say ${SCR}/tl/smoke.js; the harness now lives at tools/smoke.js
const features = (args && args.features) || []

const S = { type: 'string' }
const SPEC = { type: 'object', properties: { pitch: S, experience: S, mechanics: S, numbers: S, apiPlan: S, visuals: S, ui: S, audio: S, saveData: S, performance: S, testPlan: S, outOfScope: S }, required: ['pitch', 'mechanics', 'apiPlan', 'visuals', 'ui', 'performance', 'testPlan', 'outOfScope'] }
const BUILD = { type: 'object', properties: { file: S, lines: { type: 'number' }, summary: S, tested: S, knownIssues: S, apiGaps: S }, required: ['file', 'summary', 'tested', 'knownIssues'] }
const QA = { type: 'object', properties: { verdict: { type: 'string', enum: ['pass', 'fixed', 'broken'] }, summary: S, fixes: S, remaining: S, msPerFrame: { type: 'number' }, smokeOk: { type: 'boolean' } }, required: ['verdict', 'summary', 'fixes', 'remaining', 'smokeOk'] }

async function run(prompt, opts) {
  let r = null
  try { r = await agent(prompt, opts) } catch (e) { log(opts.label + ': failed on ' + opts.model + ' (' + String(e).slice(0, 140) + ')') }
  if (r == null) {
    log(opts.label + ': no result on ' + opts.model + ', retrying once on the session model')
    const o = Object.assign({}, opts); delete o.model; o.label = opts.label + ' retry'
    try { r = await agent(prompt, o) } catch (e) { r = null }
  }
  return r
}

const common = f => `You are part of a studio of about 100 AI game designers, developers and QA engineers building TYRANT LIZARD at the same time. Your team owns exactly one feature: "${f.name}".

THE GAME
Tyrant Lizard is a 3D dinosaur growth game for phones that runs in a browser (three.js r128, plain <script> files sharing a global G, no build step). The player hatches as a 0.6 m Compsognathus, hunts and eats to grow, and evolves through six species (Compsognathus, Velociraptor, Dilophosaurus, Carnotaurus, Allosaurus, Tyrannosaurus rex), choosing one adaptation at each evolution. Portrait phone is the main target (390x844); landscape must work too. Look: low-poly, flat-shaded, sunlit, warm; HUD in bone / ember / blood tones with Cinzel and Barlow Condensed type. Tone: a nature documentary with teeth. The player asked for a power fantasy that is HARD TO DIE in and EASY TO EVOLVE in.

WHERE THINGS ARE
${ROOT}/js/api.js  THE MODULE API. Its long header comment is your contract: read every line of it before anything else.
${ROOT}/js/core.js, dino.js (species table and procedural dinosaur models), world.js (terrain, plants, sky, particles), audio.js, game.js (the simulation), main.js (camera, HUD, flow, saving), and ${ROOT}/index.html (markup, design tokens, shared CSS classes). Read whatever you need; lines are long, so grep for the function you care about rather than reading whole files.
${ROOT}/js/mods/${f.name}.js  YOUR module file (a stub until your developer fills it). 30 other teams own the other files in js/mods/.
${SCR}/tl/template.js  a short example module showing the house idioms.
${SCR}/shots/base/  screenshots of the game as it is now (new.png, land.png, victim.png, panel.png, hud-l.png). Open them with the Read tool to see the look you must match.

HARD RULES
1. The only file anyone on your team may create or change inside the repository is ${ROOT}/js/mods/${f.name}.js. Every other file is frozen or belongs to another agent who is working right now. If the API lacks something, work around it inside the module and report the gap.
2. No git command that changes anything (no add, commit, stash, checkout, restore, reset, clean). Other agents share this working tree; a stash or checkout would destroy their work.
3. Scratch files and screenshots go only in ${SCR}/shots/${f.name}/ . Leave no processes running.
4. The module must work alone (other modules may be absent or broken) and must never throw.

THE TEST TOOL
node ${SCR}/tl/smoke.js --mods ${f.name} [options]
It plays the real game in headless Chromium (software GL, about 30-40 fps) and prints JSON: errors, modErrors, per-module milliseconds per frame ("mods"), fps, game state, and the screenshots it wrote.
  --stage N --g X      continue a seeded save at stage N (0 Compsognathus .. 5 rex) and growth X (0..1). Default: hatch a new egg.
  --traits a,b         adaptations already owned          --time T    time of day (0 dawn, .25 noon, .5 dusk, .75 midnight)
  --secs N             seconds of play (default 12, max 90)   --speed N   simulation steps per frame (3 = fast-forward)
  --bot hunt|wander|idle|victim|none   who plays (default hunt, a competent hunter; victim walks into predators)
  --size 844x390       landscape phone (default 390x844)      --title     stay on the title screen
  --at "S:js"          run a JavaScript expression in the page S seconds into play and print its result; repeatable. Use it to force the feature to happen (spawn things beside the player, set G.world.time, call a debug hook, read state).
  --shot FILE.png      screenshot at the end; --shots N adds N evenly spaced ones (FILE-1.png ...)
  --pause | --panel "Title"   open the pause menu, or one of its pages, before the final screenshot
  --profile '{"${f.name}":{...}}' and --run '{...}'   seed saved module data       --reduced   emulate prefers-reduced-motion
Always pass --mods ${f.name}: it tests the module in isolation and stops other teams' half-written files from loading. Exit code 1 means something threw. Runs queue for a free slot and can take a minute, so prefer one run with several --at steps over many runs. Open the screenshots with the Read tool: a feature that runs without errors but looks wrong is not done. To tile screenshots into one image: node ${SCR}/tl/sheet.js OUT.png A.png B.png ...
A module may expose one small debug handle, window.__${f.name.replace(/-/g, '_')} = { ... }, so tests can trigger rare events.`

const designPrompt = f => `${common(f)}

YOUR ROLE: GAME DESIGNER for "${f.name}".

THE BRIEF FROM THE CREATIVE DIRECTOR
${f.brief}

Write the design specification that a developer will implement next, alone, in one sitting, as a single module of roughly 250 to 600 lines. You do not write the module and you do not edit any file. Do this:
1. Read the API header in js/api.js in full. Skim the parts of game.js, world.js, main.js and dino.js that your feature touches, so that every mechanic you specify is really buildable through the API; name the events, stats and helpers to use. Look at the baseline screenshots.
2. Decide what makes this feature feel great on a phone in the first 30 seconds and still welcome after 20 minutes. Cut everything else. Two things done beautifully beat six done thinly.
3. Specify exact rules and numbers (distances in metres, scaled by the player's length P.L where it matters; timers; chances; caps; rewards as growth fractions), exact UI copy, colours as hex, and how it behaves for a 0.6 m hatchling and a 12 m rex, at night, on the title screen, in landscape, and with reduced motion.
4. State the performance plan (draw calls, instance counts, what is pooled) and what is saved (the shapes of m.run and m.profile data).
5. Give a test plan: exact smoke.js commands, with --at expressions and a suggested debug handle, that prove it works, and what the screenshots should show.
Return the spec through the structured output. Be concrete and decisive: no option lists, no "could".`

const buildPrompt = (f, spec) => `${common(f)}

YOUR ROLE: DEVELOPER for "${f.name}".

THE BRIEF FROM THE CREATIVE DIRECTOR
${f.brief}

THE DESIGNER'S SPEC
${spec ? JSON.stringify(spec, null, 1) : '(The spec did not arrive. Design it yourself from the brief, decisively, then build it.)'}

Implement the feature as ${ROOT}/js/mods/${f.name}.js.
- Begin the file with 'use strict'; and a 2 to 4 line comment saying what the player gets. Then one G.mod('${f.name}', m => { ... }) call. No globals except the optional small debug handle.
- Follow the house rules in the API header to the letter: allocation-free frame handlers, instancing, G.col for colours, design tokens and the shared classes for HUD, textContent rather than innerHTML, reduced motion, reset on 'enter'.
- Deviate from the spec where the code or a screenshot shows it is wrong or too costly, and say so in your report.
- Build in working slices: get the core running and tested, then add polish. Syntax-check with: node -e "new Function(require('fs').readFileSync('${ROOT}/js/mods/${f.name}.js','utf8'))"
- Test with smoke.js until the exit code is 0, your module's ms per frame is small (well under 0.3 is the goal, in software GL), and the screenshots look right in portrait and in landscape, at a small stage and at a large stage, and at night or on the title screen if relevant. Look at the screenshots yourself and fix what looks off: wrong scale, colours too loud, HUD overlap, things floating above or sunk into the ground.
- Quality bar: this ships to a player tonight. No TODOs, no placeholder text, no dead code.
Report through the structured output: what you built, exactly what you tested and saw, known issues, and any API gaps.`

const qaPrompt = (f, spec, build) => `${common(f)}

YOUR ROLE: QA ENGINEER for "${f.name}". The developer has just finished. You are the last person to touch this module before it ships, and you may fix what you find, in ${ROOT}/js/mods/${f.name}.js only.

THE BRIEF FROM THE CREATIVE DIRECTOR
${f.brief}

THE DESIGNER'S SPEC
${spec ? JSON.stringify(spec, null, 1) : '(none arrived)'}

THE DEVELOPER'S REPORT
${build ? JSON.stringify(build, null, 1) : '(none arrived: the module may be missing or half-written)'}

Do this:
1. Read the module top to bottom against the house rules in the API header. Hunt for: exceptions on edge cases (no animals nearby, player dead, title screen, a mode change in the middle of an effect, saved data with missing fields, 'enter' arriving twice); state that leaks from one life into the next; per-frame allocations and DOM writes; arrays that grow without bound; things never disposed; effects that ignore G.opts, reduced motion or mute; HUD overlap; copy that is unclear or off-tone; anything that can kill the player unfairly or slow their growth.
2. Play it. Run smoke.js in at least four situations: a new egg in portrait; a large stage (4 or 5) in landscape; at night; and a run that forces the feature's main moments with --at. Use --bot victim or --bot wander where relevant, and one 60-second soak with --speed 3. Open the screenshots. Check the module's ms per frame.
3. Fix every real problem you find, keeping the developer's design unless it is broken. Re-run to confirm, and syntax-check: node -e "new Function(require('fs').readFileSync('${ROOT}/js/mods/${f.name}.js','utf8'))"
4. If the module is missing or unsalvageable, write a smaller version that works rather than leave a broken or empty file.
Report the verdict through the structured output: 'pass' (no changes were needed), 'fixed' (you changed things and it now passes), or 'broken' (still failing; say exactly how).`

log('Teams starting: ' + features.map(f => f.name).join(', '))
const out = await pipeline(features,
  f => run(designPrompt(f), { label: 'design:' + f.name, phase: 'Design', schema: SPEC, model: f.models[0] }).then(spec => ({ spec })),
  (prev, f) => run(buildPrompt(f, prev.spec), { label: 'build:' + f.name, phase: 'Build', schema: BUILD, model: f.models[1] }).then(build => ({ spec: prev.spec, build })),
  (prev, f) => run(qaPrompt(f, prev.spec, prev.build), { label: 'qa:' + f.name, phase: 'QA', schema: QA, model: f.models[2] }).then(qa => ({ name: f.name, models: f.models, pitch: prev.spec ? prev.spec.pitch : null, build: prev.build, qa })),
)
return out.map((r, i) => r || { name: features[i].name, failed: true })
