<div align="center">

# Science Lab

### Hold science in your hands.

An interactive 3D science notebook that you control with your bare hands, your voice, or a mouse.
Turn an atom, cut open the Earth, unzip DNA and fly past Saturn, all inside the browser.

<!-- Live demo: after deploying, add your link here, for example  **[Open the live demo](https://your-project.vercel.app)** -->


<img src="docs/screenshots/home.jpg" alt="Science Lab front page with a stippled caffeine molecule drawn in ink dots" width="100%">

</div>

## Overview

Science Lab turns a webcam into a natural way of exploring science. Point at a part of a 3D model to learn what it is, pinch to turn it, pull your hands apart to open it up, and ask questions out loud. Every model is built in code and driven by real data, from the electron shells of each element to molecule shapes from PubChem and the true proportions of the Earth's layers.

It needs no installation, no account and no special hardware. Hand tracking runs on your own device in real time.

## Highlights

| | |
|---|---|
| **Three ways to interact** | Hands through the webcam, voice commands, or mouse and keyboard. Every action works with each of them. |
| **Seven topics** | Atom, Earth's layers, Molecules, DNA, Animal cell, Plant cell and the Solar system, each with several views to explore. |
| **Point and ask** | Point at any part and say "what is this?" to hear about exactly that part. |
| **AI helper** | Google Gemini understands questions in your own words and answers them out loud. |
| **Quizzes** | Questions that test understanding. Some ask you to find the answer on the real 3D model. |
| **Compare mode** | Two models side by side. Point at a part and its twin lights up on the other side. |
| **Accessibility** | Light and dark high contrast, larger text, a larger pointer, colour blind safe colours and a font designed for easier reading. |
| **Adjustable controls** | Pointer speed, steadiness, pinch sensitivity and hold times can all be tuned to suit different hands. |

## Gallery

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/menu.jpg" alt="Topic menu with live 3D previews"><br><sub><b>Topic menu.</b> Every card shows its model live.</sub></td>
    <td width="50%"><img src="docs/screenshots/cell.jpg" alt="Animal cell with a part pointed at and its facts shown"><br><sub><b>Point and ask.</b> The pointed part lights up, its facts appear and the voice answers.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/earth.jpg" alt="Earth cut open to show its layers"><br><sub><b>Earth's layers.</b> A wedge is cut away to reveal the crust, mantle and cores, painted by custom shaders.</sub></td>
    <td><img src="docs/screenshots/cell-open.jpg" alt="Animal cell opened to show its organelles"><br><sub><b>Inside the cell.</b> Pull your hands apart to open the cell and label every organelle.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/dna.jpg" alt="DNA double helix"><br><sub><b>DNA.</b> A double helix of 16 base pairs that unzips into two strands.</sub></td>
    <td><img src="docs/screenshots/molecule.jpg" alt="Caffeine molecule in ball and stick style"><br><sub><b>Molecules.</b> Real 3D structures from PubChem, from water to cholesterol.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/solar.jpg" alt="Solar system overview"><br><sub><b>Solar system.</b> Fly from the Sun to each planet. Speed up time to watch the years go by.</sub></td>
    <td><img src="docs/screenshots/compare.jpg" alt="Animal cell and plant cell compared side by side"><br><sub><b>Compare mode.</b> An animal cell next to a plant cell, with what they share and what sets them apart.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/quiz.jpg" alt="Animal cell quiz"><br><sub><b>Quizzes.</b> Answer with a pinch, a click, a key or your voice.</sub></td>
    <td><img src="docs/screenshots/settings.jpg" alt="Settings card with the accessibility options"><br><sub><b>Settings.</b> Tune the hand controls and make the screen easier to see.</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/dark.jpg" alt="Dark high contrast theme"><br><sub><b>Dark high contrast.</b> Black page, white and yellow text, strong borders on every card.</sub></td>
  </tr>
</table>

## How to use it

### With your hands

| Gesture | What it does |
|---|---|
| Point with your index finger | Moves the pointer. Pointing at a part shows its name and facts. |
| Pinch (thumb and index finger) | Chooses a button, card or tab. Pinch and move to turn the model, and twist your wrist to roll it. |
| Pinch with both hands | Move your hands apart or together to zoom. |
| Open both hands | Move them apart to open the model: cut it open, unzip it, or speed up time. |
| Close both fists for a moment | Returns to the menu. A ring fills first, so it never happens by accident. |
| Open hand or V sign during a quiz | Locks or frees the model, so a pinch only picks an answer. |

A thin red ring fills around the pointer as your fingers close, showing what the pinch is about to choose. The pointer also slows slightly over buttons, which makes small targets easier to hit.

### With your voice

Press **M** or the mic button. Point at a part and say **"what is this?"**, or say a topic or a name such as "DNA", "caffeine" or "Saturn". Commands like "zoom in", "open it", "turn left", "next", "quiz me", "compare", "settings" and "menu" work anywhere. Say **"help"** to hear them all.

### With a mouse and keyboard

| Input | Action |
|---|---|
| Hover, drag, scroll | See a part, turn the model, zoom |
| Right drag or double click | Open the model |
| `1` to `7` | Open a topic |
| `←` `→` | Next or previous view (elements, molecules, planets, organelles) |
| `R`, `Esc` | Reset the view, go back |
| `S`, `M`, `C` | Settings, microphone, compare |
| `A` to `D`, `Enter` | Answer a quiz question, go to the next one |

## The AI helper

When a Gemini key is set, the voice understands everyday wording and answers questions in a sentence or two.

* "Take me to the ringed planet" opens Saturn.
* "Can you make it a little bigger?" zooms in.
* "Why does it need oxygen?" while pointing at a mitochondrion answers about that part.
* Follow up questions such as "and in plants?" keep the conversation going.

The AI can only choose from the commands the app already has, so it never does anything unexpected. It is switched off during quizzes so that it cannot give away answers, and the app works fully without it.

## Under the hood

### Graphics

* **Procedural models.** Cells, organelles and nuclei are shaped from 3D fractal noise, so no two parts look machine perfect. DNA backbones and cell fibres follow smooth spline curves.
* **Custom GLSL shaders.** The Earth's interior, the Sun, planet lighting with day and night sides, atmospheres, clouds and Saturn's rings, including the shadow the planet casts on them.
* **Organic tissue shader.** Injected into the standard material so organelles get fine bumps and natural colour variation while keeping physically based lighting.
* **Physically based rendering.** Image based lighting from a prefiltered environment, clearcoat and sheen materials, and neutral tone mapping.
* **Cut away views.** Clipping planes open the Earth and the cells, and they turn together with the model.
* **Performance.** Instancing draws hundreds of ribosomes and 1,400 asteroids in a single draw call. The front page animates 9,000 points on the GPU.

### Interaction design

* **Reliable gestures.** Every measurement is relative to the size of your hand, so gestures work near or far from the camera. Pinches use two thresholds to stop flickering, and a gesture must hold for a few frames before it counts.
* **Forgiving pinch.** Fingertips slide while they close. The app chooses what was under the pointer just before the pinch began, a detail found by reviewing real recordings frame by frame.
* **Sticky targets.** The pointer slows over buttons, which makes them effectively larger and easier to reach.
* **Clear feedback.** Hover glows, labels, the filling pinch ring, a live camera view and a voice card that shows what was heard and what was answered.
* **Self healing voice.** The microphone restarts by itself after silence, network loss or a refused start.

## Tech stack

| Area | Technology |
|---|---|
| 3D rendering | [Three.js](https://threejs.org) with custom GLSL shaders |
| Hand tracking | [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker), running on the GPU in the browser |
| Voice | Web Speech API for recognition and speech |
| AI | [Google Gemini API](https://ai.google.dev) (free tier) |
| Molecule data | [PubChem](https://pubchem.ncbi.nlm.nih.gov) |
| Build and hosting | [Vite](https://vite.dev), [Vercel](https://vercel.com) |

## Getting started

You need [Node.js](https://nodejs.org) 18 or newer, a webcam, and Chrome or Edge for voice.

```bash
git clone https://github.com/Fatima-areej/Gesture-Controlled-Science-Lab.git
cd Gesture-Controlled-Science-Lab
npm install
npm run dev
```

Open the address shown in the terminal (usually `http://localhost:5173`) and allow access to the camera.

### Turning on the AI helper (optional)

1. Create a free API key at [Google AI Studio](https://aistudio.google.com) using a personal Google account.
2. Copy `.env.example` to a new file named `.env.local` and paste the key after `VITE_GEMINI_API_KEY=`.
3. Restart `npm run dev`.

`.env.local` is ignored by Git and is never committed.

## Deploying to Vercel

The project deploys to Vercel as a standard Vite site. A small server function in `api/gemini.js` keeps the Gemini key on the server, so visitors never see it.

1. Import the repository at [vercel.com/new](https://vercel.com/new). Vercel detects Vite automatically.
2. Under **Settings › Environment Variables**, add `GEMINI_API_KEY` with your key. Do not add `VITE_GEMINI_API_KEY` here, because anything with that prefix is sent to the browser.
3. Deploy. Every push to the main branch deploys again automatically.

Without `GEMINI_API_KEY` the site still works in full, with the AI helper switched off.

## Project structure

```
api/          server function that keeps the AI key private on Vercel
src/
  main.js     starts everything and runs the main loop
  tracking/   webcam and hand tracking
  gestures/   recognises point, pinch, open hand, fist and V sign
  input/      mouse, pinch selection and the sticky pointer
  scene/      renderer, materials, shaders, turning, zooming and pointing
  topics/     one file per topic, every model built in code
  quiz/       questions and the quiz
  compare/    compare mode and its pairs
  voice/      speech recognition, speech and voice commands
  ai/         the Gemini helper
  ui/         front page, menu, settings and on screen panels
public/       hand tracking model, molecule data, textures and fonts
docs/         screenshots
```

## Privacy

Hand tracking runs entirely on your device, and camera images never leave the browser. Speech recognition uses the browser's built in service. When the AI helper is on, it receives only the sentence you said and the names shown on screen.

## Credits

* Planet textures by [Solar System Scope](https://www.solarsystemscope.com/textures/), licensed under CC BY 4.0.
* Molecule structures from [PubChem](https://pubchem.ncbi.nlm.nih.gov).
* The easy to read font is [Lexend](https://fonts.google.com/specimen/Lexend), licensed under the SIL Open Font License.
* Hand tracking by [MediaPipe](https://ai.google.dev/edge/mediapipe) from Google.
