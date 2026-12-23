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
import { Quiz, hasQuiz, bestScore, wantsQuiz, QUIZ_SETTINGS } from './quiz/quiz.js'
import { Compare, wantsCompare, PAIRS } from './compare/compare.js'
import { Settings, settingsWords } from './ui/settings.js'
import { normalize } from './voice/commands.js'
import { PinchPicker } from './input/pinchPicker.js'
import { createAssistant, questionForAi } from './ai/assistant.js'

import {
  setStatus, setTitle, setTopicTabs, setLegend, setGuide, showHands,
  setVoiceState, setVoiceHeard, setVoiceReply, noteInput, setFistMeter,
} from './ui/hud.js'

export const APP_SETTINGS = {
  fistHold: 0.7, // seconds BOTH hands must be held in fists to open the menu (one fist never leaves by accident)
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
const quizButton = document.getElementById('quiz-button')
const compareButton = document.getElementById('compare-button')
function showTitle() {
  if (compare.active) {
    setTitle('Compare', compare.pair.title, false, topics.length + 1 + compare.pairIndex)
    return
  }
  const i = topics.indexOf(topic)
  setTitle(topic.name, topic.subtitle, !!topic.next, i + 1)
  setTopicTabs(topics.map((t) => t.name), i)
  setGuide(topic.pullHint)
  quizButton.hidden = !hasQuiz(topic) || quiz.active
  compareButton.hidden = compare.pairFor(topic.name) < 0 || quiz.active
}

// Called by the screens when a topic has finished growing out of its menu card.
// quiz = it was opened from the menu's Quizzes tab: start its quiz.
function enterTopic(i, { quiz: startQuiz = false } = {}) {
  topic = topics[i]
  topics.forEach((t) => (t.root.visible = t === topic))
  interaction.setTarget(topic.root)
  handCursor.release()
  world.labelRenderer.domElement.style.display = ''
  applyTheme()
  showTitle()
  if (startQuiz) quiz.start(i)
}

// Called by the screens when going back to the menu
function leaveTopic() {
  quiz.stop({ leaving: true })
  pointer.hide()
  setFistMeter(0)
  world.labelRenderer.domElement.style.display = 'none'
  return { index: topics.indexOf(topic), pull: interaction.pull }
}

// Compare mode: two models side by side (see compare/compare.js)
const compare = new Compare({
  world, interaction, pointer,
  voice: { say: (text) => voice.say(text) },
  reply: (text) => setVoiceReply(text),
  showMenu: () => screens.showMenu(),
})

// Called by the screens when the two models have reached their places
function enterCompare(k) {
  if (k >= 0) compare.prepare(k) // the pair card that was chosen (keeps sides already set)
  compare.enter()
  handCursor.release()
  world.labelRenderer.domElement.style.display = 'none' // each side has its own label layer
  document.body.classList.remove('space')
  showTitle()
}

// Called by the screens when going back to the menu from compare mode
function leaveCompare() {
  setFistMeter(0)
  return compare.leave()
}

// A topic's "Compare" button (or "compare" said in a topic): its pair, starting from what is shown
function compareFromTopic() {
  const k = compare.pairFor(topic.name)
  if (k < 0) return false
  quiz.stop()
  compare.prepare(k)
  // atoms and molecules: the one on screen on the left, the next one on the right
  const name = PAIRS[k].id === 'atoms' ? topic.element.name : PAIRS[k].id === 'molecules' && topic.info ? topic.info.name : null
  if (name) {
    compare.showVariant(0, name)
    compare.showVariant(1, name)
    compare.pair.sides[1].topic.next()
  }
  // solar system: the body you are visiting next to Earth (Earth next to Jupiter)
  if (PAIRS[k].id === 'planets') {
    const visiting = topic.subtitle.startsWith('Overview') ? 'Earth' : topic.subtitle.split('·')[0].trim()
    compare.showVariant(0, visiting)
    compare.showVariant(1, visiting === 'Earth' ? 'Jupiter' : 'Earth')
  }
  if (PAIRS[k].id === 'worlds') {
    compare.showVariant(0, 'Earth')
    compare.showVariant(1, 'Mars')
  }
  screens.openCompare(k)
  return true
}

const screens = createScreens({
  world, topics, enterTopic, leaveTopic, handCursor,
  quizInfo: (t) => (hasQuiz(t) ? { questions: QUIZ_SETTINGS.questions, best: bestScore(t) } : null),
  compare, enterCompare, leaveCompare,
})
document.getElementById('menu-button').addEventListener('click', () => screens.showMenu())
// The paper tabs at the top: a click (or a pinch, see headerHands) opens that topic, like keys 1-7
document.getElementById('topic-tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('[data-pick]')
  if (tab && screens.mode === 'topic') switchTopic(Number(tab.dataset.topic))
})

// Mouse and touch: the same actions as the gestures
new MouseInput(document.getElementById('scene-container'), interaction, pointer, () => noteInput('mouse'))

// Switch topic while already inside one (tabs, number keys, voice): instant
function switchTopic(i) {
  if (screens.mode !== 'topic') {
    screens.openTopic(i)
    return
  }
  if (!topics[i] || topics[i] === topic) return
  quiz.stop() // a quiz belongs to its topic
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
const onCommand = createVoiceControl(
  {
    topics,
    getTopic: () => (compare.active ? compare.topicA : topic),
    switchTopic,
    refresh: showTitle,
    interaction,
    pointer,
    mode: () => (screens.mode === 'compare' ? 'topic' : screens.mode), // compare mode: zoom, open, turn… work
    start: () => screens.start(),
    openTopic: (i) => screens.openTopic(i),
    showMenu: () => screens.showMenu(),
    // a sentence the command reader did not understand: the AI helper tries (not during a quiz)
    onUnknown: (guesses) => {
      if (aiCommand || quiz.active || !assistant.ready) return false
      assistant.handle(guesses[0])
      return true
    },
    helpExtra: () => (assistant.ready && !quiz.active ? 'Or just ask a question, like: why is Mars red?' : ''),
  },
  voice,
  { heard: setVoiceHeard, reply: setVoiceReply }
)

// The AI helper (Gemini, free tier): understands other wordings and answers questions.
// Needs a key in .env.local (see src/ai/gemini.js); without one, everything works as before.
let aiCommand = false // true while a command chosen by the AI runs (it must not ask the AI again)
const assistant = createAssistant({
  context() {
    const mode = screens.mode
    const part = pointer.recentPart(3000)
    return {
      screen: { intro: 'front page', menu: 'the topic menu', compare: 'compare mode (two models side by side)' }[mode] || 'a topic',
      topic: mode === 'topic' ? topic.name : null,
      showing: mode === 'topic' ? topic.subtitle.replace(/\s*·\s*\d+ of \d+$/, '') : null,
      compare: compare.active ? compare.pair.names(compare.pair.sides[0].topic, compare.pair.sides[1].topic).join(' vs ') : null,
      pointing: part ? { name: part.userData.label, facts: part.userData.details || [] } : null,
    }
  },
  run(text) {
    aiCommand = true
    try {
      return onHeard([text]) !== false
    } finally {
      aiCommand = false
    }
  },
  say(text) {
    setVoiceReply(text)
    voice.say(text)
  },
  reply: setVoiceReply,
})
// Settings: pointer speed, steadiness, sticky buttons, pinch sensitivity, hold times, speaking
const settings = new Settings({ appSettings: APP_SETTINGS, voice, pointer, reply: setVoiceReply })
const canOpenSettings = () => ['menu', 'topic', 'compare'].includes(screens.mode)
for (const id of ['settings-menu', 'settings-button']) {
  document.getElementById(id).addEventListener('click', () => settings.open())
}

// The quiz hears a sentence first ("B", "next", "stop quiz"…); "quiz me" starts one.
// Returns false if nobody understood the sentence.
function onHeard(guesses) {
  const settingsWish = guesses.map((g) => settingsWords(normalize(g))).find(Boolean)
  if (settingsWish === 'close' || (settingsWish === 'open' && canOpenSettings())) {
    setVoiceHeard(guesses[0])
    if (settingsWish === 'open') settings.open()
    else settings.close()
    return
  }
  // A real question ("why…", "how does…") goes to the AI helper, even if it contains a name the
  // command reader knows. Not during a quiz (it would give the answers away).
  if (!aiCommand && !quiz.active && assistant.ready && questionForAi(guesses)) {
    setVoiceHeard(guesses[0])
    assistant.handle(guesses[0])
    return
  }
  if (quiz.onHeard(guesses) || compare.onHeard(guesses)) {
    setVoiceHeard(guesses[0])
    return
  }
  // "compare", "compare carbon and sodium", "compare the cells"
  if (!quiz.active && !compare.active && wantsCompare(guesses)) {
    setVoiceHeard(guesses[0])
    const wanted = compare.pairFromSpeech(guesses)
    if (screens.mode === 'topic' && !wanted) {
      if (!compareFromTopic()) setVoiceReply(`${topic.name} has nothing to compare yet`)
    } else if (wanted && (screens.mode === 'menu' || screens.mode === 'topic' || screens.mode === 'intro')) {
      compare.prepare(wanted.pair, wanted.sides)
      screens.openCompare(wanted.pair)
      setVoiceReply(PAIRS[wanted.pair].title)
    } else if (screens.mode === 'menu') {
      screens.setTab('compare')
      setVoiceReply('Compare')
    }
    return
  }
  if (!quiz.active && wantsQuiz(guesses)) {
    setVoiceHeard(guesses[0])
    if (screens.mode === 'topic' && hasQuiz(topic)) quiz.start(topics.indexOf(topic))
    else if (screens.mode === 'topic') setVoiceReply(`${topic.name} has no quiz yet. Quizzes: ${topics.filter(hasQuiz).map((t) => t.name).join(', ')}`)
    else if (screens.mode === 'menu') {
      screens.setTab('quiz')
      setVoiceReply('Quizzes')
    } else setVoiceReply('Say "start" first')
    return
  }
  return onCommand(guesses)
}

// Quiz: starts from the menu's Quizzes tab, the "Quiz me" button, or by saying "quiz me"
const quiz = new Quiz({
  topics,
  getTopic: () => topic,
  interaction,
  pointer,
  world,
  voice,
  reply: setVoiceReply,
  showMenu: () => screens.showMenu(),
  onChange: () => showTitle(),
})
quizButton.addEventListener('click', () => quiz.start(topics.indexOf(topic)))
compareButton.addEventListener('click', () => compareFromTopic())

document.getElementById('mic-button').addEventListener('click', () => voice.toggle())
setVoiceState(voice.supported ? 'off' : 'unsupported')

// Keyboard (also a backup when gestures or voice don't work)
window.addEventListener('keydown', (e) => {
  if (e.key === 'm' || e.key === 'M') {
    voice.toggle()
    return
  }
  if (settings.key(e)) return // the settings card is open: its keys only
  if (screens.mode === 'topic' && quiz.key(e)) return // answers, next, skip, Esc = stop the quiz
  if ((e.key === 's' || e.key === 'S') && canOpenSettings()) {
    settings.open()
    return
  }
  if (screens.mode === 'compare') {
    compare.key(e) // Esc = menu, ← → change side B (Shift: side A), R = reset, 1-3 = pair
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
    if (number >= 1 && number <= topics.length) screens.openNumber(number)
    else if (e.key === 'q' || e.key === 'Q') screens.setTab(screens.quizTab ? 'explore' : 'quiz')
    else if (e.key === 'c' || e.key === 'C') screens.setTab(screens.tab === 'compare' ? 'explore' : 'compare')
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
  if ((e.key === 'c' || e.key === 'C') && !quiz.active) {
    compareFromTopic()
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

// The buttons at the top of a topic (All topics, Quiz me, Compare, Settings) and the topic tabs 1-7:
// a pinch on one chooses it (and does not turn the model). Quiz and compare mode do the same with their own picker.
const headerPicker = new PinchPicker()
let headerBlock = false
let headerPinching = false
function headerButtonAt(p) {
  if (!p) return null
  const under = document.elementFromPoint(p.x * window.innerWidth, p.y * window.innerHeight)
  const button = under && under.closest('#topic-card [data-pick], #topic-tabs [data-pick]')
  return button && !button.disabled ? button : null
}
function headerHands(hands) {
  const pos = pointer.handPos
  const chosen = headerPicker.onHands(hands, pos, headerButtonAt)
  const pinching = hands.some((h) => h.gesture === 'pinch')
  if (pinching && !headerPinching && (chosen || headerButtonAt(pos))) headerBlock = true
  if (!pinching) headerBlock = false
  headerPinching = pinching
  if (chosen) {
    headerPicker.reset()
    chosen.click()
  }
}

function loop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.1)
  lastTime = now
  const inTopic = screens.mode === 'topic'
  const inCompare = screens.mode === 'compare'

  const results = tracker.update()
  if (results) {
    const aspect = tracker.video.videoWidth / tracker.video.videoHeight
    const hands = reader.read(results, aspect)
    lastHands = hands
    if (settings.isOpen && (inTopic || inCompare)) {
      // the settings card is open: hands only choose on it (the model, quiz and compare wait)
      pointer.updateHand(hands, true)
      settings.onHands(hands, pointer.handPos)
    } else if (settings.isOpen) {
      handCursor.update(hands) // menu: its hand cursor clicks the choices
      settings.onHands(hands)
    } else if (inTopic) {
      pointer.updateHand(hands, interaction.mode === 'idle')
      quiz.onHands(hands) // quiz: pinch chooses; two fingers free the model, an open hand locks it
      if (!quiz.active) headerHands(hands) // the buttons at the top: a pinch chooses them
      const blocked = headerBlock || (quiz.active && quiz.headerBlock)
      if (!(quiz.active && quiz.modelLocked) && !blocked) interaction.update(hands, aspect) // locked: hands never move the model
    } else if (inCompare) {
      pointer.updateHand(hands, interaction.mode === 'idle')
      compare.onHands(hands) // pinch on the board or ‹ › chooses; anywhere else it turns both models
      if (!compare.pinchBlock) interaction.update(hands, aspect)
    } else {
      handCursor.update(hands)
    }
    showHands(hands, inTopic || inCompare ? interaction.mode : 'idle', interaction.targetPull)
    if (hands.length > 0) noteInput('hands')
  }

  if (!inTopic && !inCompare) {
    // Front page, menu, or a move between screens: the screens draw everything
    screens.update(dt)
    requestAnimationFrame(loop)
    return
  }

  // Holding BOTH hands in fists opens the menu (a ring fills up first, so it is never a surprise).
  // One fist alone does nothing: it happens too easily by accident.
  const bothFists = !settings.isOpen && lastHands.length >= 2 && lastHands.filter((h) => h.gesture === 'fist').length >= 2
  fistTime = bothFists ? fistTime + dt : 0
  setFistMeter(Math.max(0, (fistTime - 0.15) / (APP_SETTINGS.fistHold - 0.15)))
  if (fistTime >= APP_SETTINGS.fistHold) {
    fistTime = 0
    screens.showMenu()
    requestAnimationFrame(loop)
    return
  }

  if (inCompare) {
    // Both models, the twin highlights and the board (compare.js draws everything)
    interaction.tick(dt)
    compare.update(dt)
    requestAnimationFrame(loop)
    return
  }

  // Every frame, camera or not: spin slowing down, smooth zoom / pull, and the part under the cursor
  interaction.tick(dt)
  pointer.update(settings.isOpen ? null : topic.root) // (no parts light up behind the settings card)
  quiz.update(dt) // the panel's room for the model, and choosing an answer by holding still

  topic.setPullApart(interaction.pull)
  topic.update(dt)
  // Optional cartoon look (toon shading + ink outlines). Topics use realistic materials by default;
  // a topic can switch this on with  inkStyle: true
  if (topic.inkStyle) applyInkStyle(topic.root)
  setLegend(quiz.active ? null : topic.legend || null) // no legend in Earth; none in a quiz (it would give answers away)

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
