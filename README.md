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

## Controls

| Gesture | Does |
|---|---|
| Point with the index finger | Moves the cursor; pointing at a part shows its name and facts |
| Pinch (thumb + index) and move | Rotates the model |
| Pinch with both hands, move apart / together | Zoom in / out |
| Both hands open and straight, move apart | Pull apart: cut open / unzip / spread (depends on the topic) |

Keyboard: `1`–`6` switch topic, `←` `→` next / previous variant (element, molecule, organelle…), `R` reset view.

## Topics

| # | Topic | Pull apart does | ← → switches |
|---|---|---|---|
| 1 | Atom (Bohr model) | Spreads the shells | 10 elements |
| 2 | Earth | Cuts a wedge to show the layers | – |
| 3 | Molecules (real PubChem data) | 3D → 2D textbook drawing | 10 molecules |
| 4 | DNA | Unzips the double helix | – |
| 5 | Animal cell | Cuts open / spreads parts | 7 views: whole cell, nucleus, mitochondrion, rough ER, Golgi, lysosome, centrioles |
| 6 | Plant cell | Cuts open / separates layers | 3 views: whole cell, chloroplast, cell wall |

## Project structure

```
index.html              page layout (notebook-style UI)
src/
  main.js               starts everything, main loop, keyboard
  style.css             "Lab Notebook" light theme
  tracking/             webcam + MediaPipe hand tracking, smoothing
  gestures/             gesture detection (pinch, open palm, point…)
  scene/
    scene.js            renderer, camera, lighting
    interaction.js      rotate / zoom / pull-apart from gestures
    pointer.js          index-finger cursor + hover labels
    materials.js        glossy + organic (textured) materials, shader add-on
    shapes.js           natural shapes made from noise (blobs, beans, sacs…)
    effects.js          hover glow
  topics/               one file per topic; each returns the same "topic" object
  ui/hud.js             title card, tabs, sticky-note legend, guide card, camera panel
public/                 hand model, WASM, molecule data
scripts/download-molecules.mjs   re-downloads molecule data from PubChem (node scripts/download-molecules.mjs)
```

### Adding a topic

A topic is a function returning:

```js
{ name, root, radius, subtitle, pullHint, legend,
  setPullApart(t),   // t: 0 closed → 1 fully pulled apart
  update(dt),        // called every frame
  next?, previous? } // optional variants for ← →
```

Add it to the `topics` list in `src/main.js`. For multi-view topics, see `createViewTopic` in `src/topics/cell.js`.

## Roadmap

- [x] Hand tracking, gestures, rotate / zoom / pull-apart, pointer + labels
- [x] Topics: atom, Earth, molecules, DNA, animal cell, plant cell
- [ ] Mouse controls (needed for the gesture-vs-mouse usability study)
- [ ] Home screen + menu
- [ ] Quiz mode + results
- [ ] Tutorial / help
- [ ] Settings (incl. dark "chalkboard" theme)
- [ ] Voice commands
- [ ] Deploy (Vercel / GitHub Pages), usability study (time, errors, SUS), report, video

Note: `public/data/dna/1bna.pdb` (a real DNA crystal structure) is currently unused. It was kept for a possible "real atoms" DNA view.
