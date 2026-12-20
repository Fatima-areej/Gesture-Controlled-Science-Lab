import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { glossyMaterial } from '../scene/materials.js'

// protons = electrons (neutral atom). neutrons = most common isotope.
export const ELEMENTS = [
  { name: 'Hydrogen', symbol: 'H', protons: 1, neutrons: 0 },
  { name: 'Helium', symbol: 'He', protons: 2, neutrons: 2 },
  { name: 'Lithium', symbol: 'Li', protons: 3, neutrons: 4 },
  { name: 'Carbon', symbol: 'C', protons: 6, neutrons: 6 },
  { name: 'Nitrogen', symbol: 'N', protons: 7, neutrons: 7 },
  { name: 'Oxygen', symbol: 'O', protons: 8, neutrons: 8 },
  { name: 'Neon', symbol: 'Ne', protons: 10, neutrons: 10 },
  { name: 'Sodium', symbol: 'Na', protons: 11, neutrons: 12 },
  { name: 'Chlorine', symbol: 'Cl', protons: 17, neutrons: 18 },
  { name: 'Calcium', symbol: 'Ca', protons: 20, neutrons: 20 },
]

const ATOM = {
  shellRadius: [0.8, 1.2, 1.6, 2.0],                              // ring sizes
  shellTilt: [[0.4, 0.2], [-0.5, 0.5], [1.0, -0.3], [-1.2, 0.9]], // ring angles (x, y) for the 3D look
  spread: 0.5,          // pull-apart: rings grow up to 50% bigger
  orbitSpeed: 1.2,      // radians per second for shell 1 (outer shells are slower)
  particleSize: 0.09,   // proton / neutron radius
  electronSize: 0.08,
  electronHitSize: 0.2, // invisible bigger ball, so small electrons are easy to point at
}

// Bohr rule for the first 20 elements: shells hold 2, then 8, then 8, then the rest
const SHELL_CAPACITY = [2, 8, 8, 2]
function shellCounts(electrons) {
  const counts = []
  let left = electrons
  for (const cap of SHELL_CAPACITY) {
    if (left <= 0) break
    const n = Math.min(cap, left)
    counts.push(n)
    left -= n
  }
  return counts
}

// Nucleus: protons and neutrons spread evenly on a small ball (Fibonacci sphere)
function buildNucleus(el) {
  const group = new THREE.Group()
  group.userData.label = `Nucleus: ${el.protons} protons, ${el.neutrons} neutrons`

  const total = el.protons + el.neutrons
  const geo = new THREE.SphereGeometry(ATOM.particleSize, 24, 18)
  const protonMat = glossyMaterial(0xff5a5a)
  const neutronMat = glossyMaterial(0xbfc6d4)

  // Ball size so the particles just touch: n small circles ≈ surface of the ball
  const ballRadius = total === 1 ? 0 : ATOM.particleSize * Math.sqrt(total / 3.2)
  const golden = Math.PI * (3 - Math.sqrt(5)) // golden angle: spreads points evenly

  for (let i = 0; i < total; i++) {
    // Mix protons and neutrons evenly instead of all protons first
    const isProton = Math.floor(((i + 1) * el.protons) / total) > Math.floor((i * el.protons) / total)
    const y = total === 1 ? 0 : 1 - (2 * (i + 0.5)) / total // from top (+1) to bottom (-1)
    const ring = Math.sqrt(1 - y * y)
    const theta = golden * i

    const particle = new THREE.Mesh(geo, isProton ? protonMat : neutronMat)
    particle.position.set(Math.cos(theta) * ring, y, Math.sin(theta) * ring).multiplyScalar(ballRadius)
    group.add(particle)
  }
  return group
}

// One shell = a tilted container holding a ring, its electrons and a label
function buildShell(count, i) {
  const pivot = new THREE.Group()

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(ATOM.shellRadius[i], 0.008, 8, 128),
    new THREE.MeshBasicMaterial({ color: 0x1d3557, transparent: true, opacity: 0.45 }) // pencil-like orbit line
  )
  pivot.add(ring)

  const electronGeo = new THREE.SphereGeometry(ATOM.electronSize, 16, 16)
  const hitGeo = new THREE.SphereGeometry(ATOM.electronHitSize, 8, 8)
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })

  const electrons = []
  for (let k = 0; k < count; k++) {
    // Each electron gets its own material, so pointing glows only that one
    const electron = new THREE.Mesh(
      electronGeo,
      glossyMaterial(0x4fc3ff, { emissive: 0x0a3a5a }) // a faint glow of its own
    )
    electron.userData.label = `Electron · shell ${i + 1} (${count} in this shell)`
    electron.add(new THREE.Mesh(hitGeo, hitMat)) // invisible, easier to point at
    pivot.add(electron)
    electrons.push(electron)
  }

  // Label that sticks to the 3D shell, shown when pulled apart
  const div = document.createElement('div')
  div.className = 'model-label'
  div.textContent = `Shell ${i + 1}: ${count} e⁻`
  const label = new CSS2DObject(div)
  pivot.add(label)

  return { pivot, ring, electrons, label, tilt: ATOM.shellTilt[i], angle: Math.random() * Math.PI * 2 }
}

// Free GPU memory and remove HTML labels before rebuilding
function clearGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose()
    if (obj.material) obj.material.dispose()
    if (obj.isCSS2DObject) obj.element.remove()
  })
  group.clear()
}

export function createAtomTopic() {
  const root = new THREE.Group()
  let index = 3 // start with Carbon
  let shells = []
  let pull = 0

  function build() {
    clearGroup(root)
    const el = ELEMENTS[index]
    root.add(buildNucleus(el))
    shells = shellCounts(el.protons).map((n, i) => buildShell(n, i))
    for (const s of shells) root.add(s.pivot)
    layout(0)
  }

  // Position everything for the current pull amount. dt = seconds since last frame
  function layout(dt) {
    shells.forEach((s, i) => {
      const baseR = ATOM.shellRadius[i]
      const r = baseR * (1 + ATOM.spread * pull)

      // Tilted when closed, flat (facing you) when pulled apart
      s.pivot.rotation.set(s.tilt[0] * (1 - pull), s.tilt[1] * (1 - pull), 0)
      s.ring.scale.setScalar(r / baseR)

      // Electrons orbit, and slow down to a stop when pulled apart (easy to count)
      s.angle += (dt * ATOM.orbitSpeed * (1 - pull)) / (i + 1)
      const n = s.electrons.length
      s.electrons.forEach((e, k) => {
        const a = s.angle + (k * Math.PI * 2) / n
        e.position.set(Math.cos(a) * r, Math.sin(a) * r, 0)
      })

      s.label.position.set(0, r + 0.18, 0)
      s.label.element.style.opacity = Math.min(1, pull * 2)
    })
  }

  build()

  return {
    name: 'Atom',
    root,
    radius: 2.2,
    pullHint: 'spread the shells and count the electrons',
    // The element shown, with its electrons per shell (compare mode reads this)
    get element() {
      const el = ELEMENTS[index]
      return { ...el, shells: shellCounts(el.protons) }
    },
    get subtitle() {
      const el = ELEMENTS[index]
      return `${el.name} (${el.symbol}) · ${el.protons} electrons`
    },
        // Color key on the left
    get legend() {
      const el = ELEMENTS[index]
      return {
        title: `Parts of a ${el.name} atom`,
        items: [
          { color: '#ff5a5a', text: `Proton × ${el.protons}  (+ charge)` },
          { color: '#bfc6d4', text: `Neutron × ${el.neutrons}  (no charge)` },
          { color: '#4fc3ff', text: `Electron × ${el.protons}  (− charge)` },
        ],
        note: 'Simplified Bohr model: real electrons move in fuzzy clouds',
      }
    },

    next() {
      index = (index + 1) % ELEMENTS.length
      build()
    },
    previous() {
      index = (index - 1 + ELEMENTS.length) % ELEMENTS.length
      build()
    },
    setPullApart(amount) {
      pull = amount
    },
    update(dt) {
      layout(dt)
    },
  }
}
