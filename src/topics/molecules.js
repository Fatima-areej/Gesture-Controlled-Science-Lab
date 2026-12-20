import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { MOLECULES } from './moleculeList.js'
import { glossyMaterial } from '../scene/materials.js'

// Standard chemistry colors (CPK). radius in Ångström (ball-and-stick size, not real size)
const ELEMENTS = {
  1: { symbol: 'H', name: 'Hydrogen', color: 0xf1f3f6, radius: 0.25 }, // off-white, so it shows on the paper
  6: { symbol: 'C', name: 'Carbon', color: 0x707070, radius: 0.35 },
  7: { symbol: 'N', name: 'Nitrogen', color: 0x3a5cff, radius: 0.33 },
  8: { symbol: 'O', name: 'Oxygen', color: 0xff3b3b, radius: 0.33 },
  15: { symbol: 'P', name: 'Phosphorus', color: 0xff8c1a, radius: 0.4 },
  16: { symbol: 'S', name: 'Sulfur', color: 0xffd23f, radius: 0.4 },
}
const UNKNOWN_ELEMENT = { symbol: '?', name: 'Unknown element', color: 0xff66cc, radius: 0.33 }

const MOL = {
  fitRadius: 1.6,        // every molecule is scaled to about this size on screen
  bondRadius: 0.07,      // single bond thickness
  multiBondRadius: 0.05, // double/triple bonds are thinner sticks
  bondGap: 0.15,         // space between the sticks of a double/triple bond
  bondColor: 0x9aa4b4,   // a bit darker, so bonds show on white paper
  hitScale: 1.5,         // invisible bigger ball, so small atoms are easy to point at
}

const BOND_NAMES = { 1: 'single', 2: 'double', 3: 'triple' }
const UP = new THREE.Vector3(0, 1, 0)
const TOWARDS_YOU = new THREE.Vector3(0, 0, 1)
const NO_ROTATION = new THREE.Quaternion()

// Shared shapes (size is set per mesh with .scale)
const sphereGeo = new THREE.SphereGeometry(1, 32, 24)
const cylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 16)

function elementOf(number) {
  return ELEMENTS[number] || UNKNOWN_ELEMENT
}

function toCssColor(hex) {
  return '#' + hex.toString(16).padStart(6, '0')
}

// ---------- Reading PubChem data ----------

// PubChem JSON → { atoms: [{ aid, element, pos }], bonds: [{ a, b, order }] }  (a, b = atom index)
function parsePubChem(json) {
  const c = json.PC_Compounds[0]
  const conformer = c.coords[0].conformers[0]
  const coordIds = c.coords[0].aid

  // PubChem numbers atoms from 1 ("aid"). We use positions 0, 1, 2... in our arrays.
  const indexOf = {}
  c.atoms.aid.forEach((aid, i) => (indexOf[aid] = i))

  const atoms = c.atoms.element.map((element, i) => ({
    aid: c.atoms.aid[i],
    element,
    pos: new THREE.Vector3(),
  }))
  coordIds.forEach((aid, k) => {
    atoms[indexOf[aid]].pos.set(conformer.x[k], conformer.y[k], conformer.z ? conformer.z[k] : 0)
  })

  const b = c.bonds || { aid1: [], aid2: [], order: [] }
  const bonds = b.aid1.map((aid1, i) => ({
    a: indexOf[aid1],
    b: indexOf[b.aid2[i]],
    order: b.order[i],
  }))
  return { atoms, bonds }
}

async function fetchJson(file) {
  const response = await fetch(`/data/molecules/${file}`)
  if (!response.ok) throw new Error(`Missing file ${file}`)
  return response.json() // fails too if the file is missing (Vite sends a web page instead)
}

const cache = {}
async function loadMolecule(m) {
  if (!cache[m.id]) {
    const data = parsePubChem(await fetchJson(`${m.id}.json`))

    // 2D drawing positions, matched by PubChem atom id
    try {
      const flat = parsePubChem(await fetchJson(`${m.id}_2d.json`))
      const flatByAid = {}
      for (const a of flat.atoms) flatByAid[a.aid] = a.pos
      for (const a of data.atoms) {
        a.flat = flatByAid[a.aid] ? flatByAid[a.aid].clone() : new THREE.Vector3(a.pos.x, a.pos.y, 0)
      }
    } catch (err) {
      // No 2D file: just squash the 3D shape flat
      console.warn(`No 2D file for ${m.name}, squashing the 3D shape instead`, err)
      for (const a of data.atoms) a.flat = new THREE.Vector3(a.pos.x, a.pos.y, 0)
    }

    cache[m.id] = data
  }
  return cache[m.id]
}

// ---------- Building the 3D model ----------

// Direction to place the 2 or 3 sticks of a double/triple bond side by side.
// Uses a neighbor atom so the sticks lie flat in the molecule's plane (like in textbooks).
// key = which positions to use ('base' 3D or 'flatBase' 2D). fallback = used when no neighbor helps.
function bondSideways(data, bond, key, fallback) {
  const pos = (i) => data.atoms[i][key]
  const dir = new THREE.Vector3().subVectors(pos(bond.b), pos(bond.a)).normalize()

  for (const other of data.bonds) {
    if (other === bond) continue
    let from = null
    let neighbor = null
    if (other.a === bond.a || other.b === bond.a) {
      from = bond.a
      neighbor = other.a === bond.a ? other.b : other.a
    } else if (other.a === bond.b || other.b === bond.b) {
      from = bond.b
      neighbor = other.a === bond.b ? other.b : other.a
    }
    if (neighbor === null) continue

    const toNeighbor = new THREE.Vector3().subVectors(pos(neighbor), pos(from))
    const planeNormal = new THREE.Vector3().crossVectors(dir, toNeighbor)
    if (planeNormal.length() > 0.001) {
      return new THREE.Vector3().crossVectors(planeNormal, dir).normalize()
    }
  }
  // No usable neighbor (e.g. CO₂ is a straight line)
  return new THREE.Vector3().crossVectors(fallback, dir).normalize()
}

// Center a list of points on (0,0,0). Returns how far the farthest point is.
function centerPoints(points) {
  const center = new THREE.Vector3()
  for (const p of points) center.add(p)
  center.divideScalar(points.length)
  let far = 0
  for (const p of points) {
    p.sub(center)
    far = Math.max(far, p.length())
  }
  return far
}

// Count atoms per element, for the legend (C first, H second, then the rest by atomic number)
function countElements(data) {
  const counts = {}
  for (const a of data.atoms) counts[a.element] = (counts[a.element] || 0) + 1
  const order = (n) => (n === 6 ? 0 : n === 1 ? 1 : n + 1)
  return Object.keys(counts)
    .map(Number)
    .sort((x, y) => order(x) - order(y))
    .map((n) => ({ element: elementOf(n), count: counts[n] }))
}

function buildMolecule(data) {
  const content = new THREE.Group()

  // 3D and 2D positions, both centered. The 2D drawing is scaled to the same size as the 3D shape.
  for (const a of data.atoms) {
    a.base = a.pos.clone()
    a.flatBase = a.flat.clone()
  }
  const far3D = centerPoints(data.atoms.map((a) => a.base))
  const far2D = centerPoints(data.atoms.map((a) => a.flatBase))
  if (far2D > 0) for (const a of data.atoms) a.flatBase.multiplyScalar(far3D / far2D)

  // Fit the whole molecule on screen
  let size = 0
  for (const a of data.atoms) size = Math.max(size, a.base.length() + elementOf(a.element).radius)
  content.scale.setScalar(MOL.fitRadius / size)

  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })

  // Atoms: one sphere each (own material, so pointing glows only that atom)
  const atoms = data.atoms.map((a, i) => {
    const el = elementOf(a.element)
    const neighbors = data.bonds
      .filter((b) => b.a === i || b.b === i)
      .map((b) => elementOf(data.atoms[b.a === i ? b.b : b.a].element).symbol)

    const mesh = new THREE.Mesh(sphereGeo, glossyMaterial(el.color))
    mesh.scale.setScalar(el.radius)
    mesh.userData.label = `${el.name} (${el.symbol})`
    mesh.userData.details = [
      `Atomic number: ${a.element}`,
      neighbors.length ? `Bonded to: ${neighbors.join(', ')}` : 'No bonds',
    ]

    const hit = new THREE.Mesh(sphereGeo, hitMat) // invisible, easier to point at
    hit.scale.setScalar(MOL.hitScale)
    mesh.add(hit)

    content.add(mesh)
    return { mesh, base: a.base, flatBase: a.flatBase }
  })

  // Bonds: 1, 2 or 3 sticks, grouped so pointing glows the whole bond
  const bonds = []
  for (const b of data.bonds) {
    const count = Math.min(Math.max(b.order, 1), 3)
    const symA = elementOf(data.atoms[b.a].element).symbol
    const symB = elementOf(data.atoms[b.b].element).symbol
    const sign = { 1: '–', 2: '=', 3: '≡' }[count]

    const group = new THREE.Group()
    group.userData.label = `${symA}${sign}${symB} ${BOND_NAMES[count]} bond`
    group.userData.details = [`Shares ${count * 2} electrons (${count} pair${count > 1 ? 's' : ''})`]
    content.add(group)

    // Sideways direction in 3D and in 2D (in 2D it must stay in the flat drawing)
    const side3D = bondSideways(data, b, 'base', UP)
    const side2D = bondSideways(data, b, 'flatBase', TOWARDS_YOU)
    if (side3D.dot(side2D) < 0) side2D.negate() // same side, so sticks don't cross while morphing

    for (let k = 0; k < count; k++) {
      const shift = (k - (count - 1) / 2) * MOL.bondGap
      const stick = new THREE.Mesh(
        cylinderGeo,
        glossyMaterial(MOL.bondColor, { metalness: 0.3, roughness: 0.3 }) // satin metal-like rods
      )
      group.add(stick)
      bonds.push({
        mesh: stick,
        a: atoms[b.a],
        b: atoms[b.b],
        offset3D: side3D.clone().multiplyScalar(shift),
        offset2D: side2D.clone().multiplyScalar(shift),
        radius: count === 1 ? MOL.bondRadius : MOL.multiBondRadius,
      })
    }
  }

  return { content, atoms, bonds, elements: countElements(data) }
}

// Stretch and turn a stick so it goes from atom A to atom B
const dir = new THREE.Vector3()
const offset = new THREE.Vector3()
function placeStick(bond, t) {
  const pa = bond.a.mesh.position
  const pb = bond.b.mesh.position
  dir.subVectors(pb, pa)
  const length = dir.length()
  dir.divideScalar(length)

  offset.lerpVectors(bond.offset3D, bond.offset2D, t)
  bond.mesh.position.addVectors(pa, pb).multiplyScalar(0.5).add(offset) // middle of the bond
  bond.mesh.quaternion.setFromUnitVectors(UP, dir) // cylinders stand along Y; turn Y to the bond direction
  bond.mesh.scale.set(bond.radius, length, bond.radius)
}

// Free GPU memory and remove HTML labels (shared shapes are kept)
function clearGroup(group) {
  group.traverse((obj) => {
    if (obj.material) obj.material.dispose()
    if (obj.isCSS2DObject) obj.element.remove()
  })
  group.clear()
}

// Smooth start and end (0→1), so the morph eases in and out
function ease(t) {
  return t * t * (3 - 2 * t)
}

// ---------- The topic ----------

export function createMoleculesTopic() {
  const root = new THREE.Group()
  const holder = new THREE.Group() // the molecule lives here, so it can turn to face the camera in 2D
  root.add(holder)

  let index = 0
  let molecule = null
  let pull = 0
  let request = 0 // to ignore old loads if the user switches quickly
  const faceCamera = new THREE.Quaternion()

  async function show(i) {
    index = i
    const myRequest = ++request
    clearGroup(holder)
    molecule = null
    try {
      const data = await loadMolecule(MOLECULES[i])
      if (myRequest !== request) return // user already switched to another molecule
      molecule = buildMolecule(data)
      holder.add(molecule.content)
      layout()
    } catch (err) {
      console.error(err)
      const div = document.createElement('div')
      div.className = 'model-label'
      div.textContent = `Could not load ${MOLECULES[i].id}.json. Run: node scripts/download-molecules.mjs`
      holder.add(new CSS2DObject(div))
    }
  }

  // pull 0 = real 3D shape, pull 1 = flat 2D textbook drawing facing you
  function layout() {
    if (!molecule) return
    const t = ease(pull)

    for (const atom of molecule.atoms) atom.mesh.position.lerpVectors(atom.base, atom.flatBase, t)
    for (const bond of molecule.bonds) placeStick(bond, t)

    // Turn the flat drawing to face the camera, whatever way the user has spun the model:
    // undo the model's rotation (inverse quaternion), blended by t
    faceCamera.copy(root.quaternion).invert()
    holder.quaternion.slerpQuaternions(NO_ROTATION, faceCamera, t)
  }

  show(0)

  return {
    name: 'Molecules',
    root,
    radius: MOL.fitRadius * 1.2,
    pullHint: 'flatten it into its textbook 2D drawing',
    // The molecule shown (compare mode reads this). null while it is loading.
    get info() {
      if (!molecule) return null
      const m = MOLECULES[index]
      return {
        ...m,
        elements: molecule.elements.map((e) => ({ symbol: e.element.symbol, name: e.element.name, color: toCssColor(e.element.color), count: e.count })),
        atomCount: molecule.atoms.length,
        bondCount: molecule.bonds.length,
      }
    },
    get subtitle() {
      const m = MOLECULES[index]
      return `${m.name} · ${m.formula} · ${index + 1} of ${MOLECULES.length}`
    },
    // Color key on the left: which color is which element, and how many
    get legend() {
      if (!molecule) return null
      const m = MOLECULES[index]
      return {
        title: `Atoms in ${m.name}`,
        items: molecule.elements.map((e) => ({
          color: toCssColor(e.element.color),
          text: `${e.element.symbol}  ${e.element.name} × ${e.count}`,
        })),
        note: m.fact,
      }
    },
    next() {
      show((index + 1) % MOLECULES.length)
    },
    previous() {
      show((index - 1 + MOLECULES.length) % MOLECULES.length)
    },
    setPullApart(amount) {
      pull = amount
    },
    update() {
      layout()
    },
  }
}
