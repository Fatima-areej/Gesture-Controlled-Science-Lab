import './style.css'
import { HandTracker } from './tracking/handTracker.js'
import { HandReader } from './gestures/detector.js'
import { createScene } from './scene/scene.js'
import { Interaction } from './scene/interaction.js'
import { Pointer } from './scene/pointer.js'
import { MouseInput } from './input/mouse.js'
import { HandCursor } from './input/handCursor.js'
import { applyInkStyle } from './scene/inkStyle.js'
import { createAtomTopic } from './topics/atom.js'
import { createEarthTopic } from './topics/earth.js'
import { createMoleculesTopic } from './topics/molecules.js'
import { createDnaTopic } from './topics/dna.js'
import { createCellTopic } from './topics/cell.js'
import { createPlantCellTopic } from './topics/plantCell.js'
import { createSolarTopic } from './topics/solar.js'
import { Voice } from './voice/speech.js'
import { createVoiceControl } from './voice/voiceControl.js'
import { createScreens } from './ui/screens.js'

import {
  setStatus, setTitle, setTopicTabs, setLegend, setGuide, showHands,
  setVoiceState, setVoiceHeard, setVoiceReply, noteInput, setFistMeter,
} from './ui/hud.js'

export const APP_SETTINGS = {
  fistHold: 0.7, // seconds a fist must be held to open the menu (so it never happens by accident)
}

const tracker = new HandTracker(
  document.getElementById('webcam'),
  document.getElementById('overlay')
)
const reader = new HandReader()
const world = createScene(document.getElementById('scene-container'))

// All topics are built once and added to the scene. Only the current one is visible.
// (Hiding instead of removing also hides their 3D labels.)
const topics = [
  createAtomTopic(), createEarthTopic(), createMoleculesTopic(), createDnaTopic(),
  createCellTopic(), createPlantCellTopic(), createSolarTopic(),
]
for (const t of topics) {
  t.root.visible = false
  world.scene.add(t.root)
}
let topic = topics[0]

const interaction = new Interaction(topic.root)
const cursorEl = document.getElementById('cursor')
const pointer = new Pointer(world.camera, cursorEl, document.getElementById('part-label'))
const handCursor = new HandCursor(cursorEl) // point-and-pinch for the front page and menu

// 3D labels are only shown inside a topic
world.labelRenderer.domElement.style.display = 'none'

// A topic can ask for its own page look (the solar system uses a dark "space" page)
function applyTheme() {
  document.body.classList.toggle('space', topic.theme === 'space')
}

// Page heading + paper tabs + guide card (its last line says what pull-apart does in this topic)
function showTitle() {
  const i = topics.indexOf(topic)
  setTitle(topic.name, topic.subtitle, !!topic.next, i + 1)
  setTopicTabs(topics.map((t) => t.name), i)
  setGuide(topic.pullHint)
}

// Called by the screens when a topic has finished growing out of its menu card
function enterTopic(i) {
  topic = topics[i]
  topics.forEach((t) => (t.root.visible = t === topic))
  interaction.setTarget(topic.root)
  handCursor.release()
  world.labelRenderer.domElement.style.display = ''
  applyTheme()
  showTitle()
}

// Called by the screens when going back to the menu
function leaveTopic() {
  pointer.hide()
  setFistMeter(0)
  world.labelRenderer.domElement.style.display = 'none'
  return { index: topics.indexOf(topic), pull: interaction.pull }
}

const screens = createScreens({ world, topics, enterTopic, leaveTopic, handCursor })
document.getElementById('menu-button').addEventListener('click', () => screens.showMenu())

// Mouse and touch: the same actions as the gestures
new MouseInput(document.getElementById('scene-container'), interaction, pointer, () => noteInput('mouse'))

// Switch topic while already inside one (tabs, number keys, voice): instant
function switchTopic(i) {
  if (screens.mode !== 'topic') {
    screens.openTopic(i)
    return
  }
  if (!topics[i] || topics[i] === topic) return
  topic.root.visible = false
  topic = topics[i]
  topic.root.visible = true
  pointer.hide()
  interaction.setTarget(topic.root)
  applyTheme()
  showTitle()
}

// Voice: the mic turns speech into commands, and the app can talk back
const voice = new Voice({
  onHeard: (guesses) => {
    noteInput('voice')
    onHeard(guesses)
  },
  onState: setVoiceState,
})
const onHeard = createVoiceControl(
  {
    topics,
    getTopic: () => topic,
    switchTopic,
    refresh: showTitle,
    interaction,
    pointer,
    mode: () => screens.mode,
    start: () => screens.start(),
    openTopic: (i) => screens.openTopic(i),
    showMenu: () => screens.showMenu(),
  },
  voice,
  { heard: setVoiceHeard, reply: setVoiceReply }
)
document.getElementById('mic-button').addEventListener('click', () => voice.toggle())
setVoiceState(voice.supported ? 'off' : 'unsupported')

// Keyboard (also a backup when gestures or voice don't work)
window.addEventListener('keydown', (e) => {
  if (e.key === 'm' || e.key === 'M') {
    voice.toggle()
    return
  }
  const number = parseInt(e.key)
  const mode = screens.mode

  if (mode === 'intro') {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      screens.start()
    } else if (number >= 1 && number <= topics.length) {
      screens.openTopic(number - 1)
    }
    return
  }
  if (mode === 'menu') {
    if (number >= 1 && number <= topics.length) screens.openTopic(number - 1)
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') screens.moveFocus(1)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') screens.moveFocus(-1)
    return
  }
  if (mode !== 'topic') return // a screen change is playing

  if (e.key === 'Escape') {
    screens.showMenu()
    return
  }
  if (number >= 1 && number <= topics.length) {
    switchTopic(number - 1)
    return
  }
  if (e.key === 'ArrowRight' && topic.next) topic.next()
  else if (e.key === 'ArrowLeft' && topic.previous) topic.previous()
  else if (e.key === 'r' || e.key === 'R') interaction.reset()
  else return
  showTitle()
})

let lastTime = performance.now()
let lastHands = []
let fistTime = 0

function loop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.1)
  lastTime = now
  const inTopic = screens.mode === 'topic'

  const results = tracker.update()
  if (results) {
    const aspect = tracker.video.videoWidth / tracker.video.videoHeight
    const hands = reader.read(results, aspect)
    lastHands = hands
    if (inTopic) {
      pointer.updateHand(hands, interaction.mode === 'idle')
      interaction.update(hands, aspect)
    } else {
      handCursor.update(hands)
    }
    showHands(hands, inTopic ? interaction.mode : 'idle', interaction.targetPull)
    if (hands.length > 0) noteInput('hands')
  }

  if (!inTopic) {
    // Front page, menu, or a move between screens: the screens draw everything
    screens.update(dt)
    requestAnimationFrame(loop)
    return
  }

  // Holding a fist opens the menu (a ring fills up first, so it is never a surprise)
  fistTime = lastHands.some((h) => h.gesture === 'fist') ? fistTime + dt : 0
  setFistMeter(Math.max(0, (fistTime - 0.15) / (APP_SETTINGS.fistHold - 0.15)))
  if (fistTime >= APP_SETTINGS.fistHold) {
    fistTime = 0
    screens.showMenu()
    requestAnimationFrame(loop)
    return
  }

  // Every frame, camera or not: spin slowing down, smooth zoom / pull, and the part under the cursor
  interaction.tick(dt)
  pointer.update(topic.root)

  topic.setPullApart(interaction.pull)
  topic.update(dt)
  // Optional cartoon look (toon shading + ink outlines). Topics use realistic materials by default;
  // a topic can switch this on with  inkStyle: true
  if (topic.inkStyle) applyInkStyle(topic.root)
  setLegend(topic.legend || null) // topics without a legend (Earth) hide the sticky note

  world.render()
  requestAnimationFrame(loop)
}

async function main() {
  requestAnimationFrame(loop)
  try {
    setStatus('Loading hand tracker…')
    await tracker.start()
    showHands([], 'idle') // camera ready: caption says "no hands yet"
    voice.start() // after the camera, so the two permission questions don't appear at once
  } catch (err) {
    setStatus('Error: ' + err.message)
    console.error(err)
  }
}

main()
