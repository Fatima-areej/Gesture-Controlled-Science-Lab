// Compare mode: two models side by side, with a "difference board" between them.
//
//   twins     point at a part on one model: the same part lights up on the other model, and a red
//             ink thread is drawn across to it. If the other model does not have it, a red stamp
//             says so ("No cell wall").
//   board     the card in the middle lists what is different (cells: only animal / both / only plant;
//             atoms and molecules: the numbers side by side, and what they mean). Pinch (or click) a
//             row to pin it: its parts light up on both models, with threads.
//   together  one pinch turns BOTH models (so they are always seen from the same side), two open
//             hands pull both apart, the mouse and voice work as in a topic.
//   sides     ‹ › above a model changes it (the atom or the molecule on that side).
//
// Graphics: each side has its own scene and camera, drawn into its own part of the screen with one
// renderer (viewport + scissor), plus its own label layer (CSS2DRenderer) for the handwritten notes.
import * as THREE from 'three'
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { createViewTopic } from '../topics/cell.js'
import { buildWholeCell } from '../topics/cellParts.js'
import { buildWholePlantCell } from '../topics/plantCell.js'
import { createAtomTopic, ELEMENTS } from '../topics/atom.js'
import { createMoleculesTopic } from '../topics/molecules.js'
import { MOLECULES } from '../topics/moleculeList.js'
import { createDnaTopic } from '../topics/dna.js'
import { BODIES as SOLAR_BODIES } from '../topics/solar.js'
import { createWorldSide, createPlanetSide, PLANET_NUMBERS, PLANET_ORDER, WORLD_NUMBERS, nameOf } from './sides.js'
import { setGlow } from '../scene/effects.js'
import { PinchPicker } from '../input/pinchPicker.js'
import { normalize, parseCommand } from '../voice/commands.js'
import { TAB_COLORS } from '../ui/hud.js'

export const COMPARE_SETTINGS = {
  boardWidth: 330, // px: the difference board in the middle
  top: 96,         // px: the models start below the page heading
  bottom: 18,
  fov: 42,         // camera lens of each side (degrees)
  fit: 1.0,        // room around each model (1 = the topic's radius touches the edges)
  smallest: 0.03,  // true-size pairs: a body smaller than this (× the big one) is drawn bigger, to be seen
  trueSizeRoom: 1.15, // true-size pairs: a little room around the bigger body
}

// ---------- What is compared ----------

// Cells: what each part means for the comparison. only = 'A' (animal) or 'B' (plant).
const CELL_PARTS = {
  'Cell wall': { only: 'B', note: 'A stiff wall of cellulose: it keeps a plant cell boxy and firm' },
  Chloroplast: { only: 'B', note: 'Makes food from sunlight (photosynthesis): why plants are green' },
  'Central vacuole': { only: 'B', note: 'One huge water bag that presses out and keeps the cell firm' },
  Plasmodesma: { only: 'B', note: 'Tunnels through the wall to the next plant cell' },
  Centrioles: { only: 'A', note: 'Help an animal cell divide. Most plant cells have none' },
  Lysosome: { only: 'A', note: 'Bags of enzymes that digest waste. Plants use the vacuole instead' },
  Nucleus: { note: 'Holds the DNA, the instructions for the whole cell' },
  Nucleolus: { note: 'Builds ribosomes' },
  Mitochondrion: { note: 'Releases energy from food. Plants need them too, not only chloroplasts' },
  'Rough ER': { note: 'Covered in ribosomes: makes proteins' },
  'Golgi apparatus': { note: 'Packs proteins and sends them on' },
  Ribosome: { note: 'Builds proteins' },
  'Cell membrane': { note: 'Controls what goes in and out (in plants, just inside the wall)' },
}

// DNA vs RNA (A = DNA, B = RNA). missing = what the stamp says on the side without it.
const DNA_PARTS = {
  'Backbone of strand 1': { note: "Sugar and phosphate. DNA's sugar is deoxyribose, RNA's is ribose (one more oxygen)" },
  'Backbone of strand 2': { only: 'A', missing: 'Only one strand', note: 'DNA has two strands twisted together. RNA has one' },
  'Hydrogen bonds': { only: 'A', missing: 'No hydrogen bonds here', note: "They hold DNA's two strands together. RNA has no partner strand" },
  'Thymine (T)': { only: 'A', missing: 'No thymine', note: 'RNA uses uracil (U) in its place' },
  'Uracil (U)': { only: 'B', missing: 'No uracil', note: 'Only in RNA. Like thymine, it pairs with adenine' },
  'Adenine (A)': { note: 'In both. Pairs with T in DNA, with U in RNA' },
  'Guanine (G)': { note: 'In both. Pairs with cytosine' },
  'Cytosine (C)': { note: 'In both. Pairs with guanine' },
}

// DNA vs RNA: the facts that are not parts
const DNA_FACTS = [
  ['strands', '2 (double helix)', '1'],
  ['sugar', 'deoxyribose', 'ribose'],
  ['bases', 'A T G C', 'A U G C'],
  ['job', 'keeps the instructions', 'carries a copy out'],
  ['where', 'stays in the nucleus', 'goes to a ribosome'],
  ['lasts', 'a whole life', 'minutes to hours'],
]

// Earth / Mars / Moon layers, from the centre out
const WORLD_LAYERS = [
  ['Inner core', 'solid inner core'],
  ['Outer core', 'liquid outer core'],
  ['Mantle', 'mantle'],
  ['Crust', 'crust'],
]

// One fun fact per body (without the topic's "Press 2 ..." tips)
const SOLAR_FUN = Object.fromEntries(
  SOLAR_BODIES.map((b) => [b.id, (b.fun || '').split(/(?<=\.) /).filter((t) => !/\b(press|say)\b/i.test(t)).join(' ')])
)

const km = (v) => (v === 0 ? 'none' : Math.round(v).toLocaleString('en-US')) // the row label says "km"
const times = (r) => (r >= 10 ? Math.round(r).toLocaleString('en-US') : r.toFixed(1))
// planet numbers: hours → "24 h" / "176 d", days → "88 d" / "11.9 yr", million km → "150 M km"
const hours = (h) => (h < 48 ? `${h} h` : `${Math.round(h / 24)} d`)
const days = (d) => (d < 1000 ? `${d} d` : `${(d / 365.25).toFixed(1)} yr`)

const shells = (el) => el.shells.map((n) => n).join(' · ')
const outer = (el) => el.shells[el.shells.length - 1]
const fullShell = (el) => (el.shells.length === 1 ? outer(el) === 2 : outer(el) === 8)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}` // plural(2, 'more proton') = "2 more protons"

export const PAIRS = [
  {
    id: 'cells',
    title: 'Animal cell vs Plant cell',
    text: 'What does a plant cell have that an animal cell does not?',
    colors: [TAB_COLORS[4 % TAB_COLORS.length], TAB_COLORS[5 % TAB_COLORS.length]],
    from: ['Cell', 'Plant cell'], // the topics with a "Compare" button that opens this pair
    canStep: false,
    build: () => [createViewTopic('Cell', [buildWholeCell]), createViewTopic('Plant cell', [buildWholePlantCell])],
    names: () => ['Animal cell', 'Plant cell'],
  },
  {
    id: 'atoms',
    title: 'Atom vs atom',
    text: 'Two elements, shell by shell: what changes with each proton?',
    colors: [TAB_COLORS[0], TAB_COLORS[3]],
    from: ['Atom'],
    canStep: true,
    build: () => {
      const a = createAtomTopic() // Carbon
      const b = createAtomTopic()
      b.next()
      b.next() // Oxygen
      return [a, b]
    },
    names: (a, b) => [a, b].map((t) => `${t.element.name} (${t.element.symbol})`),
  },
  {
    id: 'molecules',
    title: 'Molecule vs molecule',
    text: 'Same atoms, different shapes: line two molecules up',
    colors: [TAB_COLORS[2], TAB_COLORS[1]],
    from: ['Molecules'],
    canStep: true,
    build: () => {
      const a = createMoleculesTopic() // Water
      const b = createMoleculesTopic()
      b.next() // Carbon dioxide
      return [a, b]
    },
    names: (a, b) => [a, b].map((t) => t.subtitle.split('·').slice(0, 2).join('·').trim()),
  },
  {
    id: 'worlds',
    title: 'Earth vs Mars',
    text: 'Cut both open, at true size: whose core is bigger?',
    colors: [TAB_COLORS[0], TAB_COLORS[1]],
    from: ["Earth's layers"],
    canStep: true,
    trueSize: true,
    build: () => [createWorldSide('earth'), createWorldSide('mars')],
    names: (a, b) => [a.subtitle, b.subtitle],
  },
  {
    id: 'dna',
    title: 'DNA vs RNA',
    text: 'Two strands or one, T or U: the copy that leaves the nucleus',
    colors: [TAB_COLORS[3], TAB_COLORS[2]],
    from: ['DNA'],
    canStep: false,
    parts: DNA_PARTS,
    build: () => [createDnaTopic('dna'), createDnaTopic('rna')],
    names: () => ['DNA', 'RNA'],
  },
  {
    id: 'planets',
    title: 'Planet vs planet',
    text: 'True sizes side by side, from the Moon to the Sun',
    colors: [TAB_COLORS[0], TAB_COLORS[3]],
    from: ['Solar system'],
    canStep: true,
    trueSize: true,
    build: () => [createPlanetSide('earth'), createPlanetSide('jupiter')],
    names: (a, b) => [a.subtitle, b.subtitle],
  },
]
PAIRS[0].parts = CELL_PARTS

const pairIndex = (id) => PAIRS.findIndex((p) => p.id === id)

// "Electron · shell 2 (4 in this shell)" → "Electron",  "Nucleus: 6 protons" → "Nucleus"
function partName(obj) {
  return obj.userData.label.split('·')[0].split(':')[0].trim()
}

// The name used to find a part's twin (a body sets its own: Mars's core is Earth's "Outer core")
function keyOf(obj) {
  return obj.userData.twin || partName(obj)
}

function isShown(obj) {
  while (obj) {
    if (!obj.visible) return false
    obj = obj.parent
  }
  return true
}

function el(tag, className, text) {
  const e = document.createElement(tag)
  if (className) e.className = className
  if (text !== undefined) e.textContent = text
  return e
}

// The card window colour of a side: its colour mixed with white (like the menu cards)
function tintOf(hex) {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c) => (c / 255) * 0.45 + 0.55
  return new THREE.Color().setRGB(mix((n >> 16) & 255), mix((n >> 8) & 255), mix(n & 255), THREE.SRGBColorSpace)
}

const lerp = (a, b, t) => a + (b - a) * t
// (a DOMRect cannot be copied with { ...rect }: its fields are getters)
const plainRect = (r) => ({ left: r.left, top: r.top, width: r.width, height: r.height })
const lerpRect = (a, b, t) => ({
  left: lerp(a.left, b.left, t),
  top: lerp(a.top, b.top, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
})

// Does the sentence ask to compare? ("compare", "side by side", "carbon versus oxygen")
export function wantsCompare(guesses) {
  return guesses.some((g) => /\b(compare|comparing|comparison|side by side|versus|vs)\b/.test(normalize(g)))
}

// Element / molecule names in a sentence, in the order they were said
function namesIn(text, list) {
  const found = []
  for (const item of list) {
    const words = [item.name.toLowerCase(), ...(item.id ? [item.id.replace(/-/g, ' ')] : [])]
    for (const w of words) {
      const at = text.search(new RegExp(`\\b${w}s?\\b`)) // "earths layers", "two carbons"
      if (at >= 0) {
        found.push({ at, name: item.name })
        break
      }
    }
  }
  // "carbon dioxide" also contains "carbon": keep the longer name
  return found
    .filter((f) => !found.some((g) => g !== f && g.name.length > f.name.length && g.name.toLowerCase().includes(f.name.toLowerCase()) && g.at <= f.at))
    .sort((a, b) => a.at - b.at)
    .map((f) => f.name)
}

// app = { world, interaction, pointer, voice, reply, showMenu }
export class Compare {
  constructor(app) {
    this.app = app
    this.active = false
    this.built = false
    this.pairIndex = 0
    this.pinned = null       // part name pinned from the board
    this.glowing = new Set() // parts lit up by compare mode (not the one under the pointer)
    this.lastPos = null
    this.pinchBlock = false  // a pinch that chose a button must not also turn the models
    this.lastGesture = {}
    this.partsAge = 0
    this.previewSpin = PAIRS.map((_, k) => k * 1.7)
    this.previewTurn = new THREE.Quaternion()
    this.picker = new PinchPicker()
    this.tmp = new THREE.Vector3()
    this.buildDom()
  }

  // ---------- Building (once, the first time it is needed) ----------

  ensureBuilt() {
    if (this.built) return
    this.built = true
    const env = this.app.world.scene.environment
    this.pairs = PAIRS.map((pair) => {
      const topics = pair.build()
      const sides = topics.map((topic, s) => {
        const scene = new THREE.Scene()
        scene.environment = env
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9bb0, 0.6))
        const sun = new THREE.DirectionalLight(0xffffff, 1.8)
        sun.position.set(3, 5, 4)
        scene.add(sun)
        const holder = new THREE.Group() // true-size pairs: makes the smaller body smaller
        holder.add(topic.root)
        scene.add(holder)
        return {
          topic,
          scene,
          holder,
          camera: new THREE.PerspectiveCamera(COMPARE_SETTINGS.fov, 1, 0.1, 1000),
          tint: tintOf(pair.colors[s]),
          parts: [],
          partsKey: '',
        }
      })
      return { ...pair, sides }
    })
  }

  // Prepare the GPU programs in the background, so the first preview does not stutter
  warmUp() {
    this.ensureBuilt()
    const { renderer } = this.app.world
    for (const pair of this.pairs) {
      for (const side of pair.sides) {
        if (renderer.compileAsync) renderer.compileAsync(side.scene, side.camera).catch(() => {})
      }
    }
  }

  get pair() {
    return this.pairs[this.pairIndex]
  }

  get topicA() {
    return this.pair.sides[0].topic
  }

  // Which pair a topic's "Compare" button opens (-1 = none)
  pairFor(topicName) {
    return PAIRS.findIndex((p) => p.from.includes(topicName))
  }

  // ---------- Page parts (board, name plates, threads, stamps) ----------

  buildDom() {
    this.boardEl = el('aside', '')
    this.boardEl.id = 'compare-board'
    this.plates = [0, 1].map((s) => {
      const plate = el('div', 'cmp-plate')
      const prev = el('button', 'cmp-step', '‹')
      const next = el('button', 'cmp-step', '›')
      for (const [b, dir] of [[prev, 'previous'], [next, 'next']]) {
        b.type = 'button'
        b.dataset.pick = ''
        b.title = dir === 'next' ? 'Next' : 'Previous'
        b.addEventListener('click', () => this.step(s, dir))
      }
      const name = el('span', 'cmp-name')
      const tag = el('span', 'cmp-side', s === 0 ? 'A' : 'B')
      plate.append(tag, prev, name, next)
      document.body.append(plate)
      return { plate, name, prev, next }
    })
    this.stamps = [0, 1].map(() => {
      const stamp = el('div', 'cmp-stamp')
      stamp.append(el('strong'), el('span'))
      document.body.append(stamp)
      return stamp
    })
    // The threads: one SVG over the whole screen
    const NS = 'http://www.w3.org/2000/svg'
    this.svg = document.createElementNS(NS, 'svg')
    this.svg.id = 'compare-threads'
    this.threads = [0, 1].map(() => {
      const path = document.createElementNS(NS, 'path')
      path.setAttribute('class', 'cmp-thread')
      const dot = document.createElementNS(NS, 'circle')
      dot.setAttribute('class', 'cmp-dot')
      dot.setAttribute('r', '6')
      this.svg.append(path, dot)
      return { path, dot }
    })
    this.chip = el('div', 'cmp-chip')
    document.body.append(this.boardEl, this.svg, this.chip)

    // One label layer per side (the handwritten notes of each model)
    this.labelLayers = [0, 1].map(() => {
      const r = new CSS2DRenderer()
      r.domElement.className = 'cmp-labels'
      document.getElementById('scene-container').append(r.domElement)
      return r
    })

    // Mouse: clicking a part pins it (like pinching its row on the board)
    const container = document.getElementById('scene-container')
    let down = null
    container.addEventListener('pointerdown', (e) => {
      if (this.active) down = { x: e.clientX, y: e.clientY, part: this.app.pointer.hovered }
    })
    container.addEventListener('pointerup', (e) => {
      if (!down) return
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
      const part = down.part
      down = null
      if (this.active && moved < 6 && part) this.pin(keyOf(part))
    })
  }

  // Screen layout (CSS pixels): model A on the left, the board in the middle, model B on the right
  rects() {
    const s = COMPARE_SETTINGS
    const W = window.innerWidth
    const H = window.innerHeight
    const board = Math.min(s.boardWidth, W * 0.27)
    const half = (W - board) / 2
    const height = H - s.top - s.bottom
    return {
      A: { left: 0, top: s.top, width: half, height },
      B: { left: half + board, top: s.top, width: half, height },
      board: { left: half, top: 70, width: board, height: H - 70 - 26 },
    }
  }

  layoutDom() {
    const r = this.rects()
    Object.assign(this.boardEl.style, { left: `${r.board.left + 8}px`, top: `${r.board.top}px`, width: `${r.board.width - 16}px`, height: `${r.board.height}px` })
    ;[r.A, r.B].forEach((rect, s) => {
      Object.assign(this.plates[s].plate.style, { left: `${rect.left + rect.width / 2}px`, top: `${rect.top - 14}px` })
      const layer = this.labelLayers[s]
      layer.setSize(rect.width, rect.height)
      Object.assign(layer.domElement.style, { position: 'absolute', left: `${rect.left}px`, top: `${rect.top}px`, pointerEvents: 'none' })
    })
  }

  // ---------- Enter / leave ----------

  // k = which pair. sides = optional names for A and B ("Sodium", "Caffeine")
  prepare(k, sides = []) {
    this.ensureBuilt()
    this.pairIndex = k
    sides.forEach((name, s) => name && this.showVariant(s, name))
  }

  // Step side s until it shows `name` (atoms and molecules)
  showVariant(s, name) {
    const topic = this.pairs[this.pairIndex].sides[s].topic
    if (!topic.next) return
    const want = name.toLowerCase()
    const first = topic.subtitle
    for (let i = 0; i < 20 && !topic.subtitle.toLowerCase().startsWith(want); i++) {
      topic.next()
      if (topic.subtitle === first) break
    }
    if (topic.subtitle !== first) this.clearLabels()
  }

  // Called when compare mode is on screen (after the opening move)
  enter() {
    this.active = true
    this.pinned = null
    this.boardKey = ''
    const { interaction, pointer } = this.app
    interaction.setTarget(this.pair.sides[0].topic.root) // both turn together: B copies A
    pointer.hide()
    pointer.labelsHidden = false
    this.picker.clear()
    document.body.classList.add('comparing')
    this.layoutDom()
    this.refresh()
  }

  // The label layers keep the notes of models drawn before: empty them when the pair changes
  clearLabels() {
    for (const layer of this.labelLayers) layer.domElement.replaceChildren()
  }

  // Back to the menu: returns what the closing move needs
  leave() {
    if (!this.active) return null
    this.active = false
    this.pinned = null
    this.setGlowing(new Set())
    this.picker.reset()
    this.hideThreads()
    this.app.pointer.hide()
    this.app.pointer.cursorEl.classList.remove('over-card')
    document.body.classList.remove('comparing')
    this.clearLabels()
    const A = this.pair.sides[0].topic.root
    return { pull: this.app.interaction.pull, turn: A.quaternion.clone(), scale: A.scale.x }
  }

  // Switch to another pair while comparing (voice "compare atoms", keys 1-3)
  setPair(k) {
    if (k === this.pairIndex || !PAIRS[k]) return
    const turn = this.pair.sides[0].topic.root.quaternion.clone()
    this.setGlowing(new Set())
    this.clearLabels()
    this.pairIndex = k
    this.pinned = null
    this.app.interaction.setTarget(this.pair.sides[0].topic.root)
    this.pair.sides[0].topic.root.quaternion.copy(turn)
    this.refresh()
  }

  // ‹ › on side s
  step(s, dir) {
    const topic = this.pair.sides[s].topic
    if (!this.pair.canStep || !topic[dir]) return
    topic[dir]()
    this.pinned = null
    this.clearLabels() // the notes of the model that was there before
    this.refresh()
    this.app.reply(this.pair.names(this.pair.sides[0].topic, this.pair.sides[1].topic)[s])
  }

  pin(name) {
    this.pinned = this.pinned === name ? null : name
    this.refresh()
  }

  // ---------- The board ----------

  refresh() {
    if (!this.active) return
    const pair = this.pair
    const [A, B] = pair.sides.map((s) => s.topic)
    const names = pair.names(A, B)
    names.forEach((n, s) => {
      const p = this.plates[s]
      if (p.name.textContent !== n) p.name.textContent = n
      p.prev.hidden = p.next.hidden = !pair.canStep
    })
    const key = pair.id + names.join('|') + (A.info ? 1 : 0) + (B.info ? 1 : 0) + this.pinned
    if (key === this.boardKey) return
    this.boardKey = key
    this.boardEl.replaceChildren()
    const head = el('div', 'cmp-head')
    head.append(el('div', 'cmp-kicker', 'Compare'), el('div', 'cmp-title', `${names[0]} vs ${names[1]}`))
    this.boardEl.append(head)
    const body = el('div', 'cmp-body')
    this.boardEl.append(body)
    if (pair.id === 'cells') this.cellBoard(body, names)
    else if (pair.id === 'atoms') this.atomBoard(body, A.element, B.element)
    else if (pair.id === 'molecules') this.moleculeBoard(body, A.info, B.info)
    else if (pair.id === 'worlds') this.worldBoard(body, A, B)
    else if (pair.id === 'dna') this.dnaBoard(body, names)
    else if (pair.id === 'planets') this.planetBoard(body, A, B)
    body.append(el('p', 'cmp-how', 'Point at a part: its twin lights up on the other side. Pinch a row to pin it. Pinch and move to turn both.'))
  }

  // A row that can be pinned (part = the part name it lights up)
  row(part, ...children) {
    const b = el('button', 'cmp-row' + (part && this.pinned === part ? ' pinned' : ''))
    b.type = 'button'
    if (part) {
      b.dataset.pick = ''
      b.dataset.part = part
      b.addEventListener('click', () => this.pin(part))
    } else {
      b.disabled = true
    }
    b.append(...children)
    return b
  }

  cellBoard(body, names) {
    this.partsBoard(body, names, CELL_PARTS, 'A plant cell has a wall, chloroplasts and one big vacuole, so it is boxy and green. An animal cell has no wall, so it is round and soft.')
  }

  // Parts in three groups: only in B / in both / only in A. Pinch one to light it up.
  partsBoard(body, names, PARTS, lead) {
    const group = (title, list, cls) => {
      const box = el('div', 'cmp-group ' + cls)
      box.append(el('div', 'cmp-group-title', title))
      const chips = el('div', 'cmp-chips')
      for (const name of list) {
        const chip = this.row(name, el('span', '', name))
        chip.classList.add('cmp-chipbtn')
        chips.append(chip)
      }
      box.append(chips)
      return box
    }
    const parts = Object.entries(PARTS)
    const the = (n) => (n === n.toUpperCase() ? n : `the ${n.toLowerCase()}`) // "the plant cell", "RNA"
    body.append(
      el('p', 'cmp-lead', lead),
      group(`Only in ${the(names[1])}`, parts.filter(([, v]) => v.only === 'B').map(([k]) => k), 'only-b'),
      group('In both', parts.filter(([, v]) => !v.only).map(([k]) => k), 'both'),
      group(`Only in ${the(names[0])}`, parts.filter(([, v]) => v.only === 'A').map(([k]) => k), 'only-a')
    )
    if (this.pinned && PARTS[this.pinned]) body.append(el('p', 'cmp-note', PARTS[this.pinned].note))
  }

  dnaBoard(body, names) {
    this.partsBoard(body, names, DNA_PARTS, 'RNA is a working copy of a piece of DNA: one strand instead of two, and uracil (U) instead of thymine (T).')
    const table = el('div', 'cmp-facts')
    for (const [label, a, b] of DNA_FACTS) table.append(el('span', 'cmp-val a', a), el('span', 'cmp-label', label), el('span', 'cmp-val b', b))
    body.append(table)
  }

  // Earth / Mars / Moon cut open
  worldBoard(body, A, B) {
    const [a, b] = [A.id, B.id]
    const [na, nb] = [WORLD_NUMBERS[a], WORLD_NUMBERS[b]]
    const table = el('div', 'cmp-table wide')
    table.append(this.statRow('wide (km)', na.km, nb.km, "Earth's surface", km))
    table.append(el('div', 'cmp-caption', 'Layers, from the centre out (km thick)'))
    for (const [part, label] of WORLD_LAYERS) table.append(this.statRow(label, na[part], nb[part], part, km))
    body.append(table)

    const notes = []
    if (a === b) notes.push(`Both sides show ${A.subtitle}. Change one with ‹ ›.`)
    else {
      const [big, small] = na.km >= nb.km ? [A, B] : [B, A]
      notes.push(`${big.subtitle} is ${times(WORLD_NUMBERS[big.id].km / WORLD_NUMBERS[small.id].km)} × as wide as ${small.subtitle.replace(/^The/, 'the')}. Both are drawn at their true sizes.`)
    }
    for (const side of a === b ? [A] : [A, B]) {
      const n = WORLD_NUMBERS[side.id]
      if (!n['Inner core']) notes.push(`${side.subtitle} has no solid inner core: its whole core is liquid.`)
      const core = ((n['Inner core'] + n['Outer core']) / (n.km / 2)) * 100
      notes.push(`${side.subtitle}'s core reaches ${Math.round(core)}% of the way from the centre to the surface.`)
    }
    if ((a === 'earth') !== (b === 'earth')) notes.push('Only Earth still has a strong magnetic field: its liquid outer core keeps flowing.')
    const list = el('ul', 'cmp-notes')
    for (const n of notes) list.append(el('li', '', n))
    body.append(list)
  }

  // Planet vs planet: true sizes and their numbers
  planetBoard(body, A, B) {
    const [na, nb] = [PLANET_NUMBERS[A.id], PLANET_NUMBERS[B.id]]
    const table = el('div', 'cmp-table wide')
    const add = (label, key, show) => {
      if (na[key] === null || nb[key] === null) return
      table.append(this.statRow(label, na[key], nb[key], null, show))
    }
    add('wide (km)', 'km', km)
    add('one day', 'day', hours)
    add('one year', 'year', days)
    add('moons', 'moons', (v) => v)
    add('from the Sun (million km)', 'dist', (v) => v.toLocaleString('en-US'))
    body.append(table)

    const notes = []
    if (A.id === B.id) notes.push(`Both sides show ${A.subtitle}. Change one with ‹ ›.`)
    else {
      const [big, small] = na.km >= nb.km ? [A, B] : [B, A]
      const r = PLANET_NUMBERS[big.id].km / PLANET_NUMBERS[small.id].km
      notes.push(`${big.subtitle} is ${times(r)} × as wide as ${small.subtitle.replace(/^The/, 'the')}: about ${times(r ** 3)} of them would fit inside it.`)
      if (1 / r < COMPARE_SETTINGS.smallest) notes.push(`${small.subtitle} is drawn bigger than its true size here, or it would be too small to see.`)
      else notes.push('Both are drawn at their true sizes.')
    }
    const fun = (side) => {
      const d = SOLAR_FUN[side.id]
      return d ? `${side.subtitle}: ${d}` : null
    }
    for (const side of A.id === B.id ? [A] : [A, B]) if (fun(side)) notes.push(fun(side))
    const list = el('ul', 'cmp-notes')
    for (const n of notes) list.append(el('li', '', n))
    body.append(list)
  }

  // Two numbers side by side with small bars; the bigger one is marked
  statRow(label, a, b, part, show = (v) => v) {
    const max = Math.max(a, b, 1)
    const bar = (v, side) => {
      const box = el('span', `cmp-bar ${side}${v > (side === 'a' ? b : a) ? ' more' : ''}`)
      const fill = el('i')
      fill.style.width = `${(v / max) * 100}%`
      box.append(fill)
      return box
    }
    return this.row(part, el('span', 'cmp-val a', String(show(a))), bar(a, 'a'), el('span', 'cmp-label', label), bar(b, 'b'), el('span', 'cmp-val b', String(show(b))))
  }

  atomBoard(body, a, b) {
    const table = el('div', 'cmp-table')
    table.append(
      this.statRow('protons', a.protons, b.protons, 'Nucleus'),
      this.statRow('neutrons', a.neutrons, b.neutrons, 'Nucleus'),
      this.statRow('electrons', a.protons, b.protons, 'Electron'),
      this.statRow('shells', a.shells.length, b.shells.length, 'Electron'),
      this.statRow('outer e⁻', outer(a), outer(b), 'Electron')
    )
    body.append(table)
    const shellsLine = el('div', 'cmp-shells')
    shellsLine.append(el('span', '', shells(a)), el('span', 'cmp-mid', 'electrons per shell'), el('span', '', shells(b)))
    body.append(shellsLine)

    // What the numbers mean
    const notes = []
    const d = b.protons - a.protons
    if (d === 0) notes.push(`Both sides show ${a.name}. Change one with ‹ ›.`)
    else {
      const [big, small] = d > 0 ? [b, a] : [a, b]
      const n = Math.abs(d)
      notes.push(`${big.name} has ${plural(n, 'more proton')} than ${small.name}, so ${plural(n, 'more electron')} too.`)
    }
    if (a.shells.length !== b.shells.length) notes.push(`${a.name} uses ${plural(a.shells.length, 'shell')}, ${b.name} ${plural(b.shells.length, 'shell')}: bigger atoms need more shells.`)
    if (d !== 0 && outer(a) === outer(b)) notes.push(`Both have ${plural(outer(a), 'outer electron')}, so they react in a similar way: same group of the periodic table.`)
    for (const e of d === 0 ? [a] : [a, b]) if (fullShell(e)) notes.push(`${e.name}'s outer shell is full, so it hardly reacts with anything.`)
    const list = el('ul', 'cmp-notes')
    for (const n of notes) list.append(el('li', '', n))
    body.append(list)
  }

  moleculeBoard(body, a, b) {
    if (!a || !b) {
      body.append(el('p', 'cmp-lead', 'Loading the molecules…'))
      return
    }
    const formula = el('div', 'cmp-shells')
    formula.append(el('span', 'cmp-formula', a.formula), el('span', 'cmp-mid', 'formula'), el('span', 'cmp-formula', b.formula))
    body.append(formula)
    const table = el('div', 'cmp-table')
    const symbols = [...new Set([...a.elements, ...b.elements].map((e) => e.symbol))]
    const count = (m, sym) => (m.elements.find((e) => e.symbol === sym) || { count: 0 }).count
    for (const sym of symbols) {
      const info = [...a.elements, ...b.elements].find((e) => e.symbol === sym)
      table.append(this.statRow(`${info.name}`, count(a, sym), count(b, sym), `${info.name} (${sym})`))
    }
    table.append(this.statRow('atoms', a.atomCount, b.atomCount, null), this.statRow('bonds', a.bondCount, b.bondCount, null))
    body.append(table)

    const notes = []
    const has = (m, sym) => count(m, sym) > 0
    const both = symbols.filter((s) => has(a, s) && has(b, s))
    if (both.length) notes.push(both.length === symbols.length ? `Both are made of the same elements: ${both.join(', ')}.` : `Both contain ${both.join(', ')}.`)
    for (const [m, o] of [[a, b], [b, a]]) {
      const own = symbols.filter((s) => has(m, s) && !has(o, s))
      if (own.length) notes.push(`Only ${m.name.toLowerCase()} has ${own.join(', ')}.`)
    }
    if (a.atomCount !== b.atomCount) {
      const [big, small] = a.atomCount > b.atomCount ? [a, b] : [b, a]
      notes.push(`${big.name} is bigger: ${big.atomCount} atoms against ${small.atomCount}.`)
    }
    notes.push(`${a.name}: ${a.fact}.`, `${b.name}: ${b.fact}.`)
    const list = el('ul', 'cmp-notes')
    for (const n of notes) list.append(el('li', '', n))
    body.append(list)
  }

  // ---------- Hands (every camera frame while comparing) ----------

  onHands(hands) {
    if (!this.active) return
    const pos = this.app.pointer.handPos
    if (pos) this.lastPos = pos
    const overUi = (p) => {
      const under = p && document.elementFromPoint(p.x * window.innerWidth, p.y * window.innerHeight)
      return !!(under && under.closest('#compare-board, .cmp-plate, #topic-card'))
    }
    this.app.pointer.cursorEl.classList.toggle('over-card', !!pos && overUi(pos))

    // Rows and ‹ › are chosen with a pinch; a pinch anywhere else turns the models
    const chosen = this.picker.onHands(hands, pos, (p) => {
      const under = document.elementFromPoint(p.x * window.innerWidth, p.y * window.innerHeight)
      const pick = under && under.closest('#compare-board [data-pick], .cmp-plate [data-pick], #topic-card [data-pick]')
      return pick && !pick.disabled ? pick : null
    })
    if (chosen) chosen.click()

    // A pinch that starts on the board or a name plate never turns the models
    for (const h of hands) {
      const started = h.gesture === 'pinch' && this.lastGesture[h.side] !== 'pinch'
      if (started && (chosen || overUi(this.lastPos))) this.pinchBlock = true
      this.lastGesture[h.side] = h.gesture
    }
    if (!hands.some((h) => h.gesture === 'pinch')) this.pinchBlock = false
  }

  // ---------- Keyboard (returns true if the key was used) ----------

  key(e) {
    if (!this.active) return false
    if (e.key === 'Escape') {
      this.app.showMenu()
      return true
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      this.step(e.shiftKey ? 0 : 1, e.key === 'ArrowRight' ? 'next' : 'previous')
      return true
    }
    if (e.key === 'r' || e.key === 'R') {
      this.app.interaction.reset()
      return true
    }
    const n = parseInt(e.key)
    if (n >= 1 && n <= PAIRS.length) {
      this.setPair(n - 1)
      return true
    }
    return n >= 1 // other number keys would open topics
  }

  // ---------- Voice (returns true if the sentence was for compare mode) ----------

  // From any screen: "compare carbon and sodium", "compare cells" → { pair, sides } or null
  pairFromSpeech(guesses) {
    for (const g of guesses) {
      const text = normalize(g)
      const both = (list) => (list.length === 1 ? [null, list[0]] : list.slice(0, 2))
      if (/\b(dna|rna)\b/.test(text)) return { pair: pairIndex('dna'), sides: [] }
      // "earth's layers and mars", "inside of the moon": cut open. Else planets are whole balls.
      const inside = /\b(layer|layers|inside|insides|core|cores|mantle|crust|cut)\b/.test(text)
      const bodies = namesIn(text, PLANET_ORDER.map((id) => ({ name: nameOf(id).replace(/^The /, ''), id })))
        .map((n) => (n === 'Sun' || n === 'Moon' ? `The ${n}` : n))
      const worlds = bodies.filter((n) => ['Earth', 'Mars', 'The Moon'].includes(n))
      // only Earth, Mars or the Moon named: cut open, unless sizes are asked for (or planets are on show)
      const asBalls = /\b(planet|planets|size|sizes|big|bigger|small|smaller)\b/.test(text) || (this.active && this.pair.id === 'planets')
      if (worlds.length && (inside || (worlds.length === bodies.length && !asBalls))) return { pair: pairIndex('worlds'), sides: both(worlds) }
      if (bodies.length) return { pair: pairIndex('planets'), sides: both(bodies) }
      const atoms = namesIn(text, ELEMENTS)
      const mols = namesIn(text, MOLECULES)
      if (mols.length) return { pair: pairIndex('molecules'), sides: both(mols) }
      if (atoms.length) return { pair: pairIndex('atoms'), sides: both(atoms) }
      if (/\b(cell|cells|plant|plants|animal)\b/.test(text)) return { pair: pairIndex('cells'), sides: [] }
      if (/\b(atom|atoms|element|elements)\b/.test(text)) return { pair: pairIndex('atoms'), sides: [] }
      if (/\b(molecule|molecules|compound|compounds)\b/.test(text)) return { pair: pairIndex('molecules'), sides: [] }
      if (/\b(planet|planets|solar)\b/.test(text)) return { pair: pairIndex('planets'), sides: [] }
      if (inside || /\b(earth|world|worlds)\b/.test(text)) return { pair: pairIndex('worlds'), sides: [] }
    }
    return null
  }

  onHeard(guesses) {
    if (!this.active) return false
    const words = guesses.map(normalize)
    const said = (re) => words.some((w) => re.test(w))
    if (said(/\b(stop|end|exit|quit|leave|close) (the )?(compar\w*)\b/)) {
      this.app.showMenu()
      return true
    }
    // "compare atoms", "sodium", "carbon and neon", "caffeine"
    const wanted = this.pairFromSpeech(guesses)
    if (wanted) {
      this.setPair(wanted.pair)
      wanted.sides.forEach((name, s) => name && this.showVariant(s, name))
      this.refresh()
      this.app.reply(this.pair.names(this.pair.sides[0].topic, this.pair.sides[1].topic).join(' vs '))
      return true
    }
    if (said(/\b(next|another|forward)\b|\bprevious\b|\bgo back\b/)) {
      const left = said(/\bleft\b|\bfirst\b|\bside a\b/)
      this.step(left ? 0 : 1, said(/\bprevious\b|\bgo back\b/) ? 'previous' : 'next')
      return true
    }
    const command = parseCommand(guesses)
    if (command && command.action === 'describe' && !this.app.pointer.recentPart(2500)) {
      const notes = [...this.boardEl.querySelectorAll('.cmp-lead, .cmp-notes li')].map((n) => n.textContent)
      this.app.voice.say(notes.slice(0, 3).join(' '))
      this.app.reply(notes[0] || '')
      return true
    }
    if (command && command.target) {
      this.app.reply('Say "menu" first to open another topic')
      return true
    }
    return false // zoom, open, close, reset, turn, "what is this": as in a topic
  }

  // ---------- Every frame ----------

  // The parts of a side that have a name (collected again when the model changes)
  partsOf(side) {
    const key = side.topic.subtitle + side.topic.root.children.length + (side.topic.info ? 1 : 0)
    if (key !== side.partsKey || this.partsAge++ > 60) {
      this.partsAge = 0
      side.partsKey = key
      side.parts = []
      side.topic.root.traverse((o) => o.userData.label && side.parts.push(o))
    }
    return side.parts
  }

  matches(side, name) {
    return this.partsOf(side).filter((o) => isShown(o) && keyOf(o) === name)
  }

  // Screen point (CSS px) of the middle of a part, as drawn by a side
  screenPoint(obj, side, rect) {
    if (!obj.userData.center) {
      const box = new THREE.Box3().setFromObject(obj)
      obj.userData.center = box.isEmpty() ? new THREE.Vector3() : obj.worldToLocal(box.getCenter(new THREE.Vector3()))
    }
    const v = this.tmp.copy(obj.userData.center)
    obj.localToWorld(v)
    v.project(side.camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }

  // The match drawn closest to (x, y)
  closest(list, side, rect, x, y) {
    let best = null
    for (const obj of list) {
      const p = this.screenPoint(obj, side, rect)
      const d = Math.hypot(p.x - x, p.y - y)
      if (!best || d < best.d) best = { p, d }
    }
    return best && best.p
  }

  setGlowing(set) {
    const hovered = this.app.pointer.hovered
    for (const o of this.glowing) if (!set.has(o) && o !== hovered) setGlow(o, false)
    for (const o of set) setGlow(o, true) // again every frame: parts that share a material
    if (hovered) setGlow(hovered, true)
    this.glowing = set
  }

  update(dt) {
    if (!this.active) return
    const { interaction, pointer } = this.app
    const [A, B] = this.pair.sides
    // B is turned and zoomed exactly like A
    B.topic.root.quaternion.copy(A.topic.root.quaternion)
    B.topic.root.scale.copy(A.topic.root.scale)
    this.sizeSides(this.pair)
    for (const side of this.pair.sides) {
      side.topic.setPullApart(interaction.pull)
      side.topic.update(dt)
    }
    this.refresh() // the board follows the models (molecules load a moment later)

    // Which side the pointer is on
    const r = this.rects()
    const rects = [r.A, r.B]
    const pos = pointer.handPos || pointer.mousePos
    let s = -1
    if (pos) {
      const x = pos.x * window.innerWidth
      const y = pos.y * window.innerHeight
      const under = document.elementFromPoint(x, y)
      const onUi = under && under.closest('#compare-board, .cmp-plate')
      if (!onUi) s = rects.findIndex((rc) => x >= rc.left && x <= rc.left + rc.width && y >= rc.top && y <= rc.top + rc.height)
    }
    const side = this.pair.sides[s]
    pointer.update(side ? side.topic.root : null, side ? { camera: side.camera, rect: rects[s] } : null)

    // Twins: the hovered part's name on the other side; else the pinned row on both sides
    const glow = new Set()
    this.hideThreads()
    const hovered = pointer.hovered
    if (hovered && s >= 0) {
      const name = keyOf(hovered)
      const o = 1 - s
      const twins = this.matches(this.pair.sides[o], name)
      for (const t of twins) glow.add(t)
      const x = pos.x * window.innerWidth
      const y = pos.y * window.innerHeight
      // aim at the twin drawn at the same place on the other side
      const mx = rects[o].left + ((x - rects[s].left) / rects[s].width) * rects[o].width
      const my = rects[o].top + ((y - rects[s].top) / rects[s].height) * rects[o].height
      const end = this.closest(twins, this.pair.sides[o], rects[o], mx, my)
      if (end) this.drawThread(0, { x, y }, end, s === 0 ? 1 : -1)
      this.explain(name, s, o, !!end, end || { x: mx, y: my })
    } else if (this.pinned) {
      const row = this.boardEl.querySelector(`[data-part="${CSS.escape(this.pinned)}"]`)
      const rb = row ? row.getBoundingClientRect() : null
      this.pair.sides.forEach((sd, k) => {
        const twins = this.matches(sd, this.pinned)
        for (const t of twins) glow.add(t)
        if (!rb) return
        const start = { x: k === 0 ? rb.left : rb.right, y: rb.top + rb.height / 2 }
        const end = this.closest(twins, sd, rects[k], rects[k].left + rects[k].width / 2, rects[k].top + rects[k].height / 2)
        if (end) this.drawThread(k, start, end, k === 0 ? -1 : 1)
        else this.showStamp(k, this.missingText(this.pinned, k), rects[k])
      })
    }
    this.setGlowing(glow)
    this.draw(rects[0], rects[1])
    this.pair.sides.forEach((sd, k) => {
      sd.topic.root.updateMatrixWorld()
      // a body drawn small (the Moon next to Earth): its notes would pile up, so only pointing names parts
      const small = sd.holder.scale.x < 0.45
      this.labelLayers[k].domElement.style.visibility = small ? 'hidden' : ''
      if (!small) this.labelLayers[k].render(sd.scene, sd.camera)
    })
  }

  // Chip and stamp for a hovered part: is it in both, or only on one side?
  explain(name, s, o, found, at) {
    const names = this.pair.names(this.pair.sides[0].topic, this.pair.sides[1].topic)
    const curated = this.pair.parts ? this.pair.parts[name] : null
    if (found) {
      this.chip.textContent = this.pair.id === 'planets' ? this.sizeLine(s, o) : curated ? `In both · ${curated.note.replace(/^In both\. /, '')}` : `Also in ${names[o]}`
      this.chip.className = 'cmp-chip visible both'
      Object.assign(this.chip.style, { left: `${at.x}px`, top: `${at.y}px` })
    } else {
      const r = this.rects()
      this.showStamp(o, this.missingText(name, o), o === 0 ? r.A : r.B)
    }
  }

  // What the stamp says when side o has no `name`
  missingText(name, o) {
    const names = this.pair.names(this.pair.sides[0].topic, this.pair.sides[1].topic)
    const curated = this.pair.parts ? this.pair.parts[name] : null
    if (curated && curated.only) return [curated.missing || `No ${name.toLowerCase()}`, curated.note]
    if (this.pair.id === 'cells') return ['Not drawn here', `${names[o]}s have it too`]
    if (this.pair.id === 'planets' && name === "Saturn's rings") return ['No bright rings', 'Only Saturn has big, bright rings']
    if (this.pair.id === 'worlds' && name === 'Inner core') return ['No solid inner core', `${names[o]}'s whole core is liquid`]
    return [`No ${name.replace(/\s*\(.*\)/, '').toLowerCase()}`, `${names[o].split('·')[0].trim()} has none`]
  }

  // Planets: "Jupiter is 11.0 × as wide as Earth"
  sizeLine(s, o) {
    const [me, other] = [this.pair.sides[s].topic, this.pair.sides[o].topic]
    const r = PLANET_NUMBERS[other.id].km / PLANET_NUMBERS[me.id].km
    if (Math.abs(r - 1) < 0.005) return 'The same size'
    return r > 1 ? `${other.subtitle} is ${times(r)} × as wide` : `${other.subtitle} is ${times(1 / r)} × smaller`
  }

  showStamp(k, [title, note], rect) {
    const stamp = this.stamps[k]
    stamp.children[0].textContent = title
    stamp.children[1].textContent = note
    Object.assign(stamp.style, { left: `${rect.left + rect.width / 2}px`, top: `${rect.top + rect.height * 0.22}px` })
    stamp.classList.add('visible')
  }

  // A curved ink thread from a to b (bend = which way it bows)
  drawThread(k, a, b, bend) {
    const { path, dot } = this.threads[k]
    const mx = (a.x + b.x) / 2
    const lift = Math.min(120, Math.abs(b.x - a.x) * 0.25) * bend
    path.setAttribute('d', `M${a.x},${a.y} C${mx},${a.y - lift} ${mx},${b.y - lift} ${b.x},${b.y}`)
    dot.setAttribute('cx', b.x)
    dot.setAttribute('cy', b.y)
    path.classList.add('visible')
    dot.classList.add('visible')
  }

  hideThreads() {
    for (const { path, dot } of this.threads) {
      path.classList.remove('visible')
      dot.classList.remove('visible')
    }
    for (const s of this.stamps) s.classList.remove('visible')
    this.chip.classList.remove('visible')
  }

  // ---------- Drawing ----------

  // True-size pairs: the bigger body is drawn at full size, the other one smaller by the real ratio.
  // Returns the radius both cameras must fit (null = each side fits its own model).
  sizeSides(pair) {
    if (!pair.trueSize) return null
    const [a, b] = pair.sides.map((sd) => sd.topic.sizeRatio)
    const big = Math.max(a, b)
    let fit = 0
    pair.sides.forEach((sd, k) => {
      const scale = Math.max(COMPARE_SETTINGS.smallest, (k ? b : a) / big)
      if (sd.holder.scale.x !== scale) {
        sd.holder.scale.setScalar(scale)
        sd.holder.updateMatrixWorld(true)
      }
      fit = Math.max(fit, sd.topic.radius * scale)
    })
    return fit * COMPARE_SETTINGS.trueSizeRoom
  }

  fitCamera(side, rect, fov, radius = side.topic.radius) {
    const cam = side.camera
    cam.fov = fov
    cam.aspect = rect.width / rect.height
    const v = THREE.MathUtils.degToRad(fov / 2)
    const h = Math.atan(Math.tan(v) * cam.aspect)
    cam.position.set(0, 0, (radius * COMPARE_SETTINGS.fit) / Math.sin(Math.min(v, h)))
    cam.updateProjectionMatrix()
  }

  // Draw the pair's two sides into two rectangles. tint = how strong the card colour is (0 = see-through)
  drawSides(pair, rectA, rectB, fov, tint) {
    const { renderer } = this.app.world
    const fit = this.sizeSides(pair)
    ;[rectA, rectB].forEach((rect, s) => {
      if (rect.width < 2 || rect.height < 2) return
      const side = pair.sides[s]
      const x = rect.left
      const y = window.innerHeight - rect.top - rect.height // WebGL counts from the bottom
      renderer.setViewport(x, y, rect.width, rect.height)
      renderer.setScissor(x, y, rect.width, rect.height)
      renderer.setClearColor(side.tint, tint)
      this.fitCamera(side, rect, fov, fit || side.topic.radius)
      renderer.render(side.scene, side.camera)
    })
  }

  // Full compare view: clear the whole canvas (see-through), then draw each side into its rectangle
  draw(rectA, rectB) {
    const { renderer } = this.app.world
    const full = () => renderer.setViewport(0, 0, window.innerWidth, window.innerHeight)
    renderer.setScissorTest(false)
    full()
    renderer.setClearColor(0x000000, 0)
    renderer.clear()
    renderer.setScissorTest(true)
    this.drawSides(this.pair, rectA, rectB, COMPARE_SETTINGS.fov, 0)
    renderer.setScissorTest(false)
    full()
    renderer.setClearColor(0x000000, 0)
  }

  // Menu: the card previews turn slowly. hot = the card being pointed at turns faster.
  updatePreviews(dt, hotIndex = -1, skip = -1) {
    if (!this.built) return
    this.pairs.forEach((pair, k) => {
      this.previewSpin[k] += dt * (k === hotIndex ? 0.95 : 0.22)
      if (k === skip) return
      const turn = this.previewTurn.setFromEuler(new THREE.Euler(0.22, this.previewSpin[k], 0))
      for (const side of pair.sides) {
        side.topic.root.quaternion.copy(turn)
        side.topic.root.scale.setScalar(1)
        side.topic.setPullApart(0)
        side.topic.update(dt)
      }
    })
  }

  previewTurnOf(k) {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(0.22, this.previewSpin[k], 0))
  }

  // A pair card's window: A in the left half, B in the right half
  drawCard(k, rect, fov = 34) {
    if (!this.built) return
    rect = plainRect(rect)
    const half = rect.width / 2
    this.drawSides(this.pairs[k], { ...rect, width: half }, { ...rect, left: rect.left + half, width: half }, fov, 1)
  }

  // Opening (u: 0 → 1): the two halves of `from` fly to their places. Closing: u from 1 → 0.
  drawMove(k, from, u, start, dt) {
    from = plainRect(from)
    const pair = this.pairs[k]
    const r = this.rects()
    const half = from.width / 2
    const a = lerpRect({ ...from, width: half }, r.A, u)
    const b = lerpRect({ ...from, left: from.left + half, width: half }, r.B, u)
    for (const side of pair.sides) {
      side.topic.root.quaternion.slerpQuaternions(start.turn, start.endTurn, start.forward ? u : 1 - u)
      side.topic.root.scale.setScalar(lerp(start.scale, 1, start.forward ? 0 : 1 - u))
      side.topic.setPullApart(start.forward ? 0 : start.pull * u)
      side.topic.update(dt)
    }
    this.drawSides(pair, a, b, lerp(34, COMPARE_SETTINGS.fov, u), 1 - u)
  }
}
