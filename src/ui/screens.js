import * as THREE from 'three'
import { ParticleHero } from '../scene/particles.js'
import { TAB_COLORS } from './hud.js'

// The app's screens and the animated moves between them:
//   intro    front page: the ink-dot sculpture and the "Start learning" button
//   starting the dots fly to the outlines of the menu cards, then the cards appear
//   menu     one card per topic, each with a live 3D preview
//   opening  the chosen card's 3D window grows to fill the screen, the other cards fall away
//   topic    the normal app (main.js does everything)
//   closing  the topic shrinks back into its card
//
// Graphics used here: one renderer draws many small views (viewport + scissor), and the
// growing view blends between two cameras so the model never jumps.

export const SCREEN_SETTINGS = {
  openTime: 0.95,   // seconds for card → full screen
  closeTime: 0.85,  // seconds for full screen → card
  menuSpin: 0.22,   // how fast the previews turn
  hoverSpin: 0.95,  // ...and when pointed at
}

const CARD_TEXT = [
  'Protons, neutrons and the electron shells of 10 elements',
  'Cut the planet open, from the crust to the inner core',
  'Real 3D shapes of water, caffeine, glucose and more',
  'Unzip the double helix and match the base pairs',
  'An animal cell and each of its parts, up close',
  'Chloroplasts, the cell wall and what makes plants green',
  'Visit the Sun, the eight planets and our Moon',
]

// Window colour of each card: its tab colour mixed with white (the solar system gets night sky).
// WebGL paints it (the card's window is see-through, so the 3D drawn underneath shows).
function windowTint(hex, space) {
  if (space) return new THREE.Color().setRGB(0.063, 0.102, 0.208, THREE.SRGBColorSpace)
  const n = parseInt(hex.slice(1), 16)
  const mix = (c) => (c / 255) * 0.45 + 0.55
  return new THREE.Color().setRGB(mix((n >> 16) & 255), mix((n >> 8) & 255), mix(n & 255), THREE.SRGBColorSpace)
}

const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)
const lerp = (a, b, t) => a + (b - a) * t
const copyRect = (r) => ({ left: r.left, top: r.top, width: r.width, height: r.height })
const fullRect = () => ({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight })
const lerpRect = (a, b, t) => ({
  left: lerp(a.left, b.left, t),
  top: lerp(a.top, b.top, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
})

// Restart a CSS animation class (remove, let the browser notice, add again)
function restartClass(el, name) {
  el.classList.remove(name)
  void el.offsetWidth
  el.classList.add(name)
}

function setBodyMode(mode) {
  document.body.classList.remove('mode-intro', 'mode-menu', 'mode-topic')
  document.body.classList.add('mode-' + mode)
}

// world = { scene, camera, renderer }. enterTopic(i) / leaveTopic() are main.js's.
export function createScreens({ world, topics, enterTopic, leaveTopic, handCursor }) {
  const { renderer, scene, camera } = world
  const introEl = document.getElementById('intro')
  const menuEl = document.getElementById('menu')
  const gridEl = document.getElementById('menu-grid')
  const captionEl = document.getElementById('figure-caption')

  let mode = 'intro'
  let t = 0
  let chosen = -1
  let fromRect = null
  let startPull = 0
  let startScale = 1
  let afterStart = null
  const startTurn = new THREE.Quaternion()
  const IDENTITY = new THREE.Quaternion()
  setBodyMode('intro')

  // ---------- Front page ----------

  const hero = new ParticleHero((text) => {
    captionEl.classList.remove('show')
    setTimeout(() => {
      captionEl.textContent = text
      captionEl.classList.add('show')
    }, 300)
  })

  // The title is written in the handwriting font: start drawing once it has loaded (or after 1.5 s)
  const fontReady = document.fonts
    ? Promise.race([document.fonts.load('700 150px Caveat'), new Promise((r) => setTimeout(r, 1500))])
    : Promise.resolve()
  fontReady.then(() => introEl.classList.add('go'))

  document.getElementById('start-button').addEventListener('click', () => start())

  // While the front page plays, prepare every topic's shaders in the background (the GPU compiles
  // them in parallel where it can). Otherwise the menu would stutter the first time it draws them.
  setTimeout(() => {
    topics.forEach((t) => (t.root.visible = true))
    const hide = () => {
      if (mode !== 'topic') topics.forEach((t) => (t.root.visible = false)) // the menu sets them per card
    }
    const compiling = renderer.compileAsync ? renderer.compileAsync(scene, camera) : Promise.resolve(renderer.compile(scene, camera))
    compiling.then(hide, hide)
  }, 1500)

  // Mouse position, so the dots can move out of its way
  let mouse = null
  let mouseTime = 0
  window.addEventListener('pointermove', (e) => {
    mouse = { x: (e.clientX / window.innerWidth) * 2 - 1, y: 1 - (e.clientY / window.innerHeight) * 2 }
    mouseTime = performance.now()
  })

  // ---------- Menu cards ----------

  const cards = topics.map((topic, i) => {
    const card = document.createElement('button')
    card.type = 'button'
    card.className = 'topic-pick'
    card.dataset.hand = ''
    card.style.setProperty('--tab-color', TAB_COLORS[i % TAB_COLORS.length])
    card.style.setProperty('--i', i)
    card.style.setProperty('--tilt', `${(i % 2 ? 1 : -1) * (0.5 + ((i * 37) % 10) / 12)}deg`)

    const win = document.createElement('span')
    win.className = 'tc-window' + (topic.theme === 'space' ? ' space' : '')
    const label = document.createElement('span')
    label.className = 'tc-label'
    const key = document.createElement('kbd')
    key.textContent = i + 1
    const name = document.createElement('span')
    name.className = 'tc-name'
    name.textContent = topic.name
    label.append(key, name)
    const text = document.createElement('span')
    text.className = 'tc-text'
    text.textContent = CARD_TEXT[i] || ''
    card.append(win, label, text)

    card.addEventListener('click', () => openTopic(i))
    // Tilt towards the mouse, like a card on a desk
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect()
      card.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - 0.5) * -7}deg`)
      card.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 9}deg`)
    })
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--rx', '0deg')
      card.style.setProperty('--ry', '0deg')
    })
    gridEl.append(card)
    return card
  })
  const windows = cards.map((c) => c.querySelector('.tc-window'))
  const tints = topics.map((topic, i) => windowTint(TAB_COLORS[i % TAB_COLORS.length], topic.theme === 'space'))

  const isHot = (i) =>
    cards[i].matches(':hover') || cards[i].classList.contains('hand-hover') || cards[i].matches(':focus-visible')

  // Preview turn for each topic (it keeps going, so closing can land on it)
  const spin = topics.map((_, i) => i * 1.3)
  const previewTurn = topics.map(() => new THREE.Quaternion())
  const euler = new THREE.Euler()

  function updatePreviews(dt, skip) {
    topics.forEach((topic, i) => {
      spin[i] += dt * (isHot(i) ? SCREEN_SETTINGS.hoverSpin : SCREEN_SETTINGS.menuSpin)
      previewTurn[i].setFromEuler(euler.set(0.22, spin[i], 0))
      if (i === skip) return
      topic.root.quaternion.copy(previewTurn[i])
      topic.root.scale.setScalar(1)
      topic.setPullApart(0)
      topic.update(dt)
    })
  }

  // ---------- Drawing many views with one renderer ----------

  const cardCamera = new THREE.PerspectiveCamera(34, 1, 0.1, 1000)
  cardCamera.position.set(0, 0, 9.6) // frames the same size as the main camera, with less perspective
  const flyCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000)

  function beginViews(clear = true) {
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight)
    if (clear) renderer.clear()
    renderer.setScissorTest(true)
  }
  function endViews() {
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight)
    renderer.setClearColor(0x000000, 0) // back to see-through (the paper shows behind the 3D)
  }

  // Draw topic i into a rectangle of the screen (CSS pixels), on its card's window colour.
  // tint = how strong that colour is (1 = card window, 0 = see-through like the full topic view).
  function drawTopic(i, rect, cam, tint = 1) {
    if (rect.width < 2 || rect.height < 2) return
    const x = rect.left
    const y = window.innerHeight - rect.top - rect.height // WebGL counts from the bottom
    renderer.setViewport(x, y, rect.width, rect.height)
    renderer.setScissor(x, y, rect.width, rect.height)
    renderer.setClearColor(tints[i], tint)
    cam.aspect = rect.width / rect.height
    cam.updateProjectionMatrix()
    topics.forEach((t, k) => (t.root.visible = k === i))
    renderer.render(scene, cam)
  }

  // All card previews except `skip`. shownFor = seconds since the cards started appearing
  // (each card's 3D appears just after its paper does).
  function drawCards(skip, shownFor = Infinity) {
    cards.forEach((card, i) => {
      if (i === skip || shownFor < i * 0.07 + 0.15) return
      const r = windows[i].getBoundingClientRect()
      if (r.bottom < 0 || r.top > window.innerHeight) return
      drawTopic(i, r, cardCamera)
    })
  }

  // ---------- Moving between screens ----------

  // Front page → menu. then() runs when the menu is ready (used to open a topic straight away).
  function start(then) {
    if (mode !== 'intro') return
    mode = 'starting'
    t = 0
    afterStart = then || null
    introEl.classList.add('leaving')
    menuEl.hidden = false
    menuEl.classList.add('pre') // laid out but invisible: measure where the cards will be
    setBodyMode('menu')
    hero.flyToRects(cards.map((c) => c.getBoundingClientRect()), camera)
  }

  // Menu → topic i (from the front page: start first)
  function openTopic(i) {
    if (mode === 'intro') {
      start(() => openTopic(i))
      return
    }
    if (mode !== 'menu') return
    mode = 'opening'
    chosen = i
    t = 0
    fromRect = copyRect(windows[i].getBoundingClientRect())
    startTurn.copy(topics[i].root.quaternion)
    cards[i].classList.add('chosen')
    menuEl.classList.remove('entering')
    restartClass(menuEl, 'opening')
    document.body.classList.toggle('space', topics[i].theme === 'space') // the page darkens as it grows
  }

  // Topic → menu
  function showMenu() {
    if (mode !== 'topic') return
    const info = leaveTopic()
    chosen = info.index
    startPull = info.pull
    mode = 'closing'
    t = 0
    const root = topics[chosen].root
    startTurn.copy(root.quaternion)
    startScale = root.scale.x
    menuEl.hidden = false
    menuEl.classList.remove('opening', 'pre')
    cards.forEach((c) => c.classList.remove('chosen', 'landed'))
    cards[chosen].classList.add('waiting') // its paper appears when the model lands on it
    restartClass(menuEl, 'entering')
    setBodyMode('menu')
    document.body.classList.remove('space')
  }

  // Keyboard: ← → moves between cards
  function moveFocus(step) {
    const now = cards.indexOf(document.activeElement)
    const next = now < 0 ? 0 : (now + step + cards.length) % cards.length
    cards[next].focus()
  }

  // ---------- Every frame (all screens except "topic") ----------

  function update(dt) {
    const cursor = handCursor.ndc || (mouse && performance.now() - mouseTime < 4000 ? mouse : null)

    if (mode === 'intro') {
      hero.layout(window.innerWidth / window.innerHeight)
      hero.setCursor(cursor)
      hero.update(dt)
      endViews()
      hero.render(renderer, camera)
      return
    }

    if (mode === 'starting') {
      t += dt
      hero.setCursor(null)
      hero.update(dt)
      endViews()
      hero.render(renderer, camera)
      const reveal = 1.2 // the dots have almost reached the card outlines
      if (t >= reveal) {
        if (menuEl.classList.contains('pre')) {
          menuEl.classList.remove('pre')
          restartClass(menuEl, 'entering')
        }
        updatePreviews(dt)
        beginViews(false)
        drawCards(-1, t - reveal)
        endViews()
      }
      if (t >= 2.3) {
        mode = 'menu'
        introEl.hidden = true
        if (afterStart) {
          const next = afterStart
          afterStart = null
          next()
        }
      }
      return
    }

    if (mode === 'menu') {
      updatePreviews(dt)
      beginViews()
      drawCards(-1)
      endViews()
      return
    }

    if (mode === 'opening') {
      t += dt
      const u = ease(Math.min(1, t / SCREEN_SETTINGS.openTime))
      updatePreviews(dt, chosen)
      const topic = topics[chosen]
      topic.root.quaternion.slerpQuaternions(startTurn, IDENTITY, u) // ends facing front, like the topic view
      topic.setPullApart(0)
      topic.update(dt)
      flyCamera.fov = lerp(34, 60, u)
      flyCamera.position.z = lerp(9.6, 5, u)
      beginViews()
      if (t < 0.3) drawCards(chosen) // the others fall away
      drawTopic(chosen, lerpRect(fromRect, fullRect(), u), flyCamera, 1 - u)
      endViews()
      if (u >= 1) {
        mode = 'topic'
        menuEl.hidden = true
        menuEl.classList.remove('opening', 'entering')
        cards[chosen].classList.remove('chosen')
        setBodyMode('topic')
        enterTopic(chosen)
      }
      return
    }

    if (mode === 'closing') {
      t += dt
      const u = ease(Math.min(1, t / SCREEN_SETTINGS.closeTime))
      updatePreviews(dt, chosen)
      const topic = topics[chosen]
      topic.root.quaternion.slerpQuaternions(startTurn, previewTurn[chosen], u)
      topic.root.scale.setScalar(lerp(startScale, 1, u))
      topic.setPullApart(lerp(startPull, 0, u))
      topic.update(dt)
      flyCamera.fov = lerp(60, 34, u)
      flyCamera.position.z = lerp(5, 9.6, u)
      beginViews()
      drawCards(chosen, t)
      drawTopic(chosen, lerpRect(fullRect(), windows[chosen].getBoundingClientRect(), u), flyCamera, u)
      endViews()
      if (u >= 1) {
        mode = 'menu'
        cards[chosen].classList.remove('waiting')
        cards[chosen].classList.add('landed')
        cards[chosen].focus({ preventScroll: true })
      }
    }
  }

  return {
    get mode() {
      return mode
    },
    start,
    openTopic,
    showMenu,
    moveFocus,
    update,
  }
}
