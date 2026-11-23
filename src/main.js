import './style.css'
import { HandTracker } from './tracking/handTracker.js'
import { HandReader } from './gestures/detector.js'
import { createScene } from './scene/scene.js'
import { Interaction } from './scene/interaction.js'
import { Pointer } from './scene/pointer.js'
import { applyInkStyle } from './scene/inkStyle.js'
import { createAtomTopic } from './topics/atom.js'
import { createEarthTopic } from './topics/earth.js'
import { createMoleculesTopic } from './topics/molecules.js'
import { createDnaTopic } from './topics/dna.js'
import { createCellTopic } from './topics/cell.js'
import { createPlantCellTopic } from './topics/plantCell.js'

import { setStatus, setTitle, setTopicTabs, setLegend, setGuide, showHands } from './ui/hud.js'

const tracker = new HandTracker(
  document.getElementById('webcam'),
  document.getElementById('overlay')
)
const reader = new HandReader()
const world = createScene(document.getElementById('scene-container'))

// All topics are built once and added to the scene. Only the current one is visible.
// (Hiding instead of removing also hides their 3D labels.)
const topics = [createAtomTopic(), createEarthTopic(), createMoleculesTopic(), createDnaTopic(), createCellTopic(), createPlantCellTopic()]
for (const t of topics) {
  t.root.visible = false
  world.scene.add(t.root)
}
let topic = topics[0]
topic.root.visible = true

const interaction = new Interaction(topic.root)
const pointer = new Pointer(
  world.camera,
  document.getElementById('cursor'),
  document.getElementById('part-label')
)

// Page heading + paper tabs + guide card (its last line says what pull-apart does in this topic)
function showTitle() {
  const i = topics.indexOf(topic)
  setTitle(topic.name, topic.subtitle, !!topic.next, i + 1)
  setTopicTabs(topics.map((t) => t.name), i)
  setGuide(topic.pullHint)
}

function switchTopic(i) {
  if (!topics[i] || topics[i] === topic) return
  topic.root.visible = false
  topic = topics[i]
  topic.root.visible = true
  pointer.hide()
  interaction.setTarget(topic.root)
  showTitle()
}

showTitle()

// TEMPORARY keyboard controls (menu and voice come later)
window.addEventListener('keydown', (e) => {
  const number = parseInt(e.key)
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

function loop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.1)
  lastTime = now

  const results = tracker.update()
  if (results) {
    const aspect = tracker.video.videoWidth / tracker.video.videoHeight
    const hands = reader.read(results, aspect)
    pointer.update(hands, topic.root, interaction.mode === 'idle')
    interaction.update(hands, aspect)
    showHands(hands, interaction.mode, interaction.targetPull)
  }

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
  } catch (err) {
    setStatus('Error: ' + err.message)
    console.error(err)
  }
}

main()
