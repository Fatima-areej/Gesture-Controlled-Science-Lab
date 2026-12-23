# Gesture Controlled 3D Science Lab

Our CS 337 (HCI and Computer Graphics) semester project.

Explore 3D science models with your bare hands through a webcam, your voice, or the mouse. Turn an atom, cut open the Earth, unzip DNA, fly through the solar system, take a quiz, or put two models side by side and compare them. Everything runs in the browser, built with Three.js for the 3D, MediaPipe for hand tracking and the Web Speech API for voice. A free Gemini AI helper understands questions in your own words.

## Getting started

You need Node.js 18 or newer, a webcam, and Chrome or Edge (for voice).

```bash
npm install
npm run dev
```

Open the link that appears (usually http://localhost:5173) and allow the camera.

## What's inside

**Front page.** The title writes itself, and thousands of ink dots morph between science drawings. Click Start learning, point at it and pinch, say "start", or press Enter.

**Menu.** Three tabs:

* **All topics**: atom, Earth's layers, molecules, DNA, animal cell, plant cell and the solar system, each with a live 3D preview.
* **Quizzes**: eight questions for the atom, the animal cell and the solar system. Some ask you to find a part on the real model. Your best score is saved.
* **Compare**: six pairs side by side. Animal vs plant cell, atom vs atom, molecule vs molecule, Earth vs Mars (or the Moon), DNA vs RNA, and planet vs planet at true size. Point at a part and its twin lights up on the other side, with a red thread between them.

**Settings.** Press S, say "settings", or use the Settings button. The card has two pages (press Tab or pinch the page name to switch):

* **Hands:** pointer speed, steadiness, how much the pointer slows down over buttons, pinch sensitivity, hold times, and whether answers are read aloud.
* **Seeing:** high contrast (Light is white with black text, Dark is black with white and yellow text), bigger text, a bigger pointer with a brighter glow, colour blind safe colours (with marks on right and wrong answers and letters on every DNA base), and an easy to read font.

## Using your hands

* **Point** with your index finger to move the pointer. Point at a part to see its name and facts.
* **Pinch** (thumb and index finger) to choose a button or card, or pinch and move to turn the model. Pinch a numbered tab at the top to jump to that topic.
* **Pinch with both hands** and move them apart or together to zoom.
* **Open both hands** and move them apart to pull the model apart (cut open, unzip, speed up time).
* **Close both fists** for a moment to go back to the menu.
* **In a quiz**, an open hand locks the model so pinching only picks answers, and a V sign (two fingers) frees it again.

A thin red ring fills around the pointer as your fingers close, so you can see what a pinch will choose. The pointer slows down a little over buttons to make them easier to hit.

## Mouse and keyboard

* Hover over a part to see it, drag to turn, scroll to zoom, right drag or double click to pull apart.
* Number keys open topics, arrow keys switch between variants (elements, molecules, planets), R resets the view, Esc goes back.
* M turns the mic on or off, S opens settings. In the menu, Q and C switch to the Quizzes and Compare tabs. In a topic, C opens its comparison.
* In a quiz, press A to D (or 1 to 4) to answer, Enter for the next question, S to skip.

## Talking to it

Turn the mic on with M or the mic button. Point at a part and say **"what is this?"** to hear about it. You can also say a topic or a name ("DNA", "caffeine", "Saturn"), "zoom in", "open it", "turn left", "next", "quiz me", "compare", "menu" or "help".

If Chrome stops listening for any reason, the app starts the mic again by itself. To see what the mic is doing, press F12 and look at the Console for lines starting with `[voice]`.

## The AI helper

With a free Gemini key, the voice understands any wording and answers questions:

* "take me to the ringed planet" opens Saturn
* "can you make it a little bigger" zooms in
* "why does it need oxygen?" while pointing at a mitochondrion gives a short spoken answer about that part
* follow up questions work too, like "and in plants?"

The AI can only choose from the app's own commands, and it stays off during quizzes so it can't give away answers. Long answers fold back to one line once they've been read out; hover over the voice card to read them again.

**Setting it up**

1. Go to aistudio.google.com with a personal Google account (school accounts often don't get the free tier) and create an API key.
2. Copy `.env.example`, name the copy `.env.local`, and paste your key after `VITE_GEMINI_API_KEY=`
3. Restart `npm run dev`.

Without a key everything else works as normal. Only your sentence and the names on screen are sent, never the camera or your voice. `.env.local` is never committed, but anyone using the app can see the key in their browser, so keep it private and never turn on billing for it.

## Project structure

```
index.html            page layout
src/
  main.js             starts everything and runs the main loop
  style.css           the notebook look
  tracking/           webcam and hand tracking
  gestures/           recognizing pinch, point, open hand, fist and V sign
  input/              mouse, the menu hand cursor, pinch picking, the smart pointer
  scene/              renderer, camera, turning and zooming, pointer and labels
  topics/             one file per topic
  quiz/               quiz questions and the quiz itself
  compare/            compare mode and its pairs
  voice/              speech recognition, speaking, and voice commands
  ai/                 the Gemini AI helper
  ui/                 front page, menu, settings, and everything drawn over the 3D
public/               hand model, molecule data, Earth and planet pictures
```

Planet pictures come from [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0). The easy to read font is [Lexend](https://fonts.google.com/specimen/Lexend) (SIL Open Font License).
