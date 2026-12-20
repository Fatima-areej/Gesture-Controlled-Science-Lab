// Models that only compare mode uses:
//   createSwitcher  one side that can show several models in turn (‹ ›), like Earth / Mars / Moon
//   createPlanet    a planet (or the Sun, or the Moon) as a textured ball, for "planet vs planet"
import * as THREE from 'three'
import { createEarthTopic } from '../topics/earth.js'
import { BODIES as SOLAR_BODIES } from '../topics/solar.js'

// Real sizes and numbers for planet vs planet (diameter in km, day in hours, year in Earth days,
// distance from the Sun in million km). null = does not apply (the Sun has no year).
export const PLANET_NUMBERS = {
  sun: { km: 1392700, day: 609, year: null, moons: null, dist: null },
  mercury: { km: 4879, day: 4223, year: 88, moons: 0, dist: 58 },
  venus: { km: 12104, day: 2802, year: 225, moons: 0, dist: 108 },
  earth: { km: 12742, day: 24, year: 365, moons: 1, dist: 150 },
  moon: { km: 3474, day: 709, year: 365, moons: 0, dist: 150 },
  mars: { km: 6779, day: 24.6, year: 687, moons: 2, dist: 228 },
  jupiter: { km: 139820, day: 9.9, year: 4333, moons: 95, dist: 778 },
  saturn: { km: 116460, day: 10.7, year: 10759, moons: 146, dist: 1434 },
  uranus: { km: 50724, day: 17.2, year: 30687, moons: 28, dist: 2871 },
  neptune: { km: 49244, day: 16.1, year: 60190, moons: 16, dist: 4495 },
}

// Earth / Mars / Moon cut open: thickness of each layer in km (real values) and the diameter.
// Keys are Earth's layer names (Mars's all-liquid core counts as an "outer core").
export const WORLD_NUMBERS = {
  earth: { km: 12742, 'Inner core': 1221, 'Outer core': 2259, Mantle: 2856, Crust: 35 },
  mars: { km: 6779, 'Inner core': 0, 'Outer core': 1830, Mantle: 1510, Crust: 50 },
  moon: { km: 3474, 'Inner core': 240, 'Outer core': 90, Mantle: 1367, Crust: 40 },
}

// One side that shows one of several models. items = [{ id, build }]. Models are built the first
// time they are shown. Only the model on show is inside root (so pointing never finds the others).
export function createSwitcher(name, items, start = 0) {
  const root = new THREE.Group()
  const built = []
  let index = -1
  let pull = 0

  function show(i) {
    i = (i + items.length) % items.length
    if (i === index) return
    if (index >= 0) root.remove(built[index].root)
    index = i
    if (!built[i]) built[i] = items[i].build()
    built[i].setPullApart(pull)
    root.add(built[i].root)
  }
  show(start)

  return {
    name,
    root,
    get current() {
      return built[index]
    },
    get id() {
      return items[index].id
    },
    get radius() {
      return built[index].radius
    },
    get sizeRatio() {
      return built[index].sizeRatio
    },
    get subtitle() {
      return built[index].title
    },
    next() {
      show(index + 1)
    },
    previous() {
      show(index - 1)
    },
    setPullApart(amount) {
      pull = amount
      built[index].setPullApart(amount)
    },
    update(dt) {
      built[index].update(dt)
    },
  }
}

export function createWorld(id) {
  return createEarthTopic(id)
}

// ---------- Planets ----------

const loader = new THREE.TextureLoader()
const TEXTURES = {
  sun: '/textures/planets/sun.jpg',
  earth: '/textures/earth.jpg',
}
const textureOf = (id) => TEXTURES[id] || `/textures/planets/${id}.jpg`

function load(material, file, done) {
  loader.load(file, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace
    material.map = tex
    material.color.set(0xffffff)
    material.needsUpdate = true
    if (done) done(tex)
  })
}

// The facts shown when pointing at a body: the solar system topic's facts
function factsOf(id) {
  const data = SOLAR_BODIES.find((b) => b.id === id)
  return data ? data.facts : []
}

export function nameOf(id) {
  const data = SOLAR_BODIES.find((b) => b.id === id)
  return data ? data.name : id
}

// A body as a ball of radius 2 (the bigger side of a pair is drawn at this size)
function createPlanet(id) {
  const data = SOLAR_BODIES.find((b) => b.id === id)
  const R = 2
  const root = new THREE.Group()
  const spinner = new THREE.Group() // turns on its own; root is turned by the user
  const tilt = new THREE.Group() // the planet's real tilt (Uranus lies on its side)
  tilt.rotation.x = THREE.MathUtils.degToRad(data.tilt || 0) // leans towards you: Saturn's rings show
  root.add(tilt)
  tilt.add(spinner)

  const isSun = id === 'sun'
  const material = isSun
    ? new THREE.MeshBasicMaterial({ color: 0xffb347 })
    : new THREE.MeshStandardMaterial({ color: new THREE.Color(data.color), roughness: 0.85 })
  load(material, textureOf(id))
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 48), material)
  ball.userData.label = data.name
  ball.userData.details = factsOf(id)
  ball.userData.twin = 'Body' // pointing at one body lights up the other one
  spinner.add(ball)

  let radius = R
  if (data.rings) {
    // Saturn's rings: the picture is a strip from the inner edge to the outer edge
    const [inner, outer] = data.rings.map((r) => (r / data.radius) * R)
    const geometry = new THREE.RingGeometry(inner, outer, 128, 1)
    const pos = geometry.attributes.position
    const uv = geometry.attributes.uv
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i))
      uv.setXY(i, (r - inner) / (outer - inner), 0.5)
    }
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xe6cf91, side: THREE.DoubleSide, transparent: true, roughness: 0.9, depthWrite: false })
    load(ringMat, '/textures/planets/saturn_ring.png')
    const rings = new THREE.Mesh(geometry, ringMat)
    rings.rotation.x = -Math.PI / 2
    rings.userData.label = "Saturn's rings"
    rings.userData.details = ['Ice and rock, mostly less than 1 km thick', 'About 280,000 km across']
    spinner.add(rings)
    radius = outer
  }

  const numbers = PLANET_NUMBERS[id]
  return {
    id,
    title: data.name,
    root,
    radius,
    size: numbers.km,
    sizeRatio: numbers.km / PLANET_NUMBERS.earth.km,
    setPullApart() {},
    update(dt) {
      spinner.rotation.y += dt * (isSun ? 0.05 : 0.25)
    },
  }
}

export const PLANET_ORDER = ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']

export function createPlanetSide(startId) {
  return createSwitcher(
    'Planets',
    PLANET_ORDER.map((id) => ({ id, build: () => createPlanet(id) })),
    PLANET_ORDER.indexOf(startId)
  )
}

export const WORLD_ORDER = ['earth', 'mars', 'moon']

export function createWorldSide(startId) {
  return createSwitcher(
    'Worlds',
    WORLD_ORDER.map((id) => ({ id, build: () => createWorld(id) })),
    WORLD_ORDER.indexOf(startId)
  )
}
