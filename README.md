# Gesture-Controlled 3D Virtual Science Lab

CS-337 (HCI + Computer Graphics) semester project.
Students explore 3D science models with bare-hand gestures through a webcam: no mouse, no controllers.
Built with **Three.js** (3D) and **MediaPipe Hand Landmarker** (hand tracking). Runs fully in the browser.

## Run it

Requirements: [Node.js](https://nodejs.org) 18+ and a webcam.

```bash
npm install
npm run dev
```

Open the link Vite prints (usually http://localhost:5173) and allow camera access.
Everything is local: the hand-tracking model (`public/models`), its WASM files (`public/wasm`) and the molecule data (`public/data`) are in the repo, so no internet is needed while running.

## Screens

1. **Front page.** The title writes itself in pen. On the right, about 9,000 ink dots form a stippled drawing that morphs from an atom to DNA, a molecule, a cell, the inside of the Earth and Saturn. The dots move out of the way of your finger or mouse. **Start learning** (click, point and pinch, say "start", or press `Enter`) sends the dots flying to the outlines of the topic cards.
2. **Menu.** One card per topic, each with a live, turning 3D preview. Point at a card and pinch, click it, press `1`–`7`, use `←` `→` and `Enter`, or say its name.
3. **Topic.** The chosen card's 3D window grows into the full view. To go back: **hold both hands in fists** for a moment (a ring fills up first), say "menu", press `Esc`, or click "‹ All topics".

## Controls

| Gesture | Does |
|---|---|
| Point with the index finger | Moves the cursor; pointing at a part shows its name and facts |
| Pinch (thumb + index) and move | Rotates the model |
| Pinch with both hands, move apart / together | Zoom in / out |
| Both hands open and straight, move apart | Pull apart: cut open / unzip / spread (depends on the topic) |
| Hold both hands in fists (about 0.7 s) | Back to the menu |
| On the front page and menu: point, then pinch | Click the button or card under the cursor |

Mouse / touch (same actions as the gestures, also for the gesture-vs-mouse study):

| Mouse | Touch | Does |
|---|---|---|
| Hover over a part | Tap a part | Shows its name and facts |
| Drag (let go while moving = it keeps spinning) | One-finger drag | Rotates the model |
| Scroll wheel | Two-finger pinch | Zoom |
| Right-drag or Shift + drag, left / right | – | Pull apart, step by step |
| Double-click | Double-tap | Open / close |

Keyboard: `1`–`7` switch topic, `←` `→` next / previous variant (element, molecule, organelle…), `R` reset view.

### Voice (Chrome or Edge, needs internet)

The mic turns on after the camera starts. `M` or the 🎤 button turns it on / off.
Voice works together with pointing: point at a part and say **"what is this?"**. The app reads out its facts
(it remembers the last part you pointed at for 3 seconds, so you can lower your hand while you speak; the part keeps glowing while its answer is read out).

| Say | Does |
|---|---|
| "what is this?" / "tell me about this" | Reads out the part you point at (or the whole model if you point at nothing) |
| "Earth", "show me DNA", "plant cell" | Switches topic |
| "caffeine", "carbon", "mitochondria", "cell wall" | Jumps straight to that molecule / element / view |
| "what is glucose?" | Jumps there and explains it |
| "zoom in" / "bigger", "zoom out" / "smaller" | Zoom |
| "open it" / "cut it open", "close it" | Pull apart / put back together |
| "turn left / right / up / down", "turn around", "stop spinning" | Rotate |
| "next", "previous", "reset" | Same as `→` `←` `R` |
| "help", "stop" | Lists the commands / stops talking |

## Topics

| # | Topic | Pull apart does | ← → switches |
|---|---|---|---|
| 1 | Atom (Bohr model) | Spreads the shells | 10 elements |
| 2 | Earth | Cuts a wedge to show the layers | – |
| 3 | Molecules (real PubChem data) | 3D → 2D textbook drawing | 10 molecules |
| 4 | DNA | Unzips the double helix | – |
| 5 | Animal cell | Cuts open / spreads parts | 7 views: whole cell, nucleus, mitochondrion, rough ER, Golgi, lysosome, centrioles |
| 6 | Plant cell | Cuts open / separates layers | 3 views: whole cell, chloroplast, cell wall |
| 7 | Solar system | Speeds up time (up to 60×) | 11 stops: overview, Sun, Mercury … Neptune, plus our Moon. The view flies smoothly to each one |

### Solar system details

- Dark "space" page while it is open (glowing things need a dark background); every other topic keeps the paper look.
- The Sun is the only light: each planet has a day and a night side. Earth shows city lights at night, clouds and a thin blue atmosphere.
- Jupiter's four big moons, Saturn's rings with Saturn's shadow on them, Uranus on its side, the Moon always showing Earth the same face.
- Asteroid belt: 1,400 rocks drawn in one draw call (instancing).
- Small planets have a bigger invisible target around them, so they are easy to point at.
- Voice: "show me Saturn", "the Moon", "solar system", "speed up", "slow down", or point at a planet and ask "what is this?".
- Sizes and distances are not to scale (real distances would make the planets invisible).
- Planet images: [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0 (`public/textures/planets/`).

## Project structure

```
index.html              page layout (notebook-style UI)
src/
  main.js               starts everything, main loop, keyboard
  style.css             "Lab Notebook" light theme
  tracking/             webcam + MediaPipe hand tracking, smoothing
  gestures/             gesture detection (pinch, open palm, point…)
  input/mouse.js        mouse + touch controls (drag, scroll, right-drag, double-click)
  input/handCursor.js   point-and-pinch "mouse" for the front page and menu
  ui/screens.js         front page, menu, and the animated moves between them (one renderer, many viewports)
  scene/particles.js    the front-page ink-dot sculpture (shapes made by code, morphing on the GPU)
  voice/
    speech.js           microphone → text, text → spoken voice (Web Speech API)
    commands.js         sentence → command (words for every topic, molecule, element, organelle)
    voiceControl.js     carries out commands; "this" = the part being pointed at
  scene/
    scene.js            renderer, camera, lighting
    interaction.js      rotate / zoom / pull-apart from gestures
    pointer.js          index-finger cursor + hover labels
    materials.js        glossy + organic (textured) materials, shader add-on
    shapes.js           natural shapes made from noise (blobs, beans, sacs…)
    effects.js          hover glow
  topics/               one file per topic; each returns the same "topic" object
    solar.js            solar system: planet data, lighting shaders, rings, belt, camera flights
  ui/hud.js             title card, tabs, sticky-note legend, guide card, camera panel
public/                 hand model, WASM, molecule data, Earth and planet textures
scripts/download-molecules.mjs   re-downloads molecule data from PubChem (node scripts/download-molecules.mjs)
```

### Adding a topic

A topic is a function returning:

```js
{ name, root, radius, subtitle, pullHint, legend,
  setPullApart(t),   // t: 0 closed → 1 fully pulled apart
  update(dt),        // called every frame
  next?, previous?,  // optional variants for ← →
  theme? }           // optional: 'space' gives the page a dark background
```

Add it to the `topics` list in `src/main.js`. For multi-view topics, see `createViewTopic` in `src/topics/cell.js`.

## Roadmap

- [x] Hand tracking, gestures, rotate / zoom / pull-apart, pointer + labels
- [x] Topics: atom, Earth, molecules, DNA, animal cell, plant cell, solar system
- [x] Mouse and touch controls
- [x] Front page, topic menu with live 3D previews, animated transitions, fist / Esc / voice to go back
- [ ] Quiz mode + results
- [ ] Tutorial / help
- [ ] Settings (incl. dark "chalkboard" theme)
- [x] Voice commands + voice-and-pointing ("what is this?")
- [ ] Deploy (Vercel / GitHub Pages), usability study (time, errors, SUS), report, video

Note: `public/data/dna/1bna.pdb` (a real DNA crystal structure) is currently unused. It was kept for a possible "real atoms" DNA view.
