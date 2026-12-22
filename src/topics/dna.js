import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { organicMaterial } from '../scene/materials.js'
import { A11Y } from '../ui/a11y.js'

// The 4 DNA bases. A pairs with T (2 hydrogen bonds), G pairs with C (3 hydrogen bonds).
const BASES = {
  A: { name: 'Adenine', color: 0xef476f, partner: 'T', bonds: 2, kind: 'purine (two rings)' },
  T: { name: 'Thymine', color: 0xffd166, partner: 'A', bonds: 2, kind: 'pyrimidine (one ring)' },
  G: { name: 'Guanine', color: 0x06d6a0, partner: 'C', bonds: 3, kind: 'purine (two rings)' },
  C: { name: 'Cytosine', color: 0x118ab2, partner: 'G', bonds: 3, kind: 'pyrimidine (one ring)' },
  // RNA only: uracil takes the place of thymine
  U: { name: 'Uracil', color: 0xb084f5, partner: 'A', bonds: 2, kind: 'pyrimidine (one ring)' },
}

const DNA = {
  sequence: 'ATGCGTACCTAGGCTA', // strand 1, top to bottom. Strand 2 is its partner (A↔T, G↔C)
  radius: 0.9,                // helix radius
  rise: 0.24,                 // height between two base pairs
  pairsPerTurn: 10,           // real DNA: about 10 base pairs per full turn
  tubeRadius: 0.07,           // smooth backbone tube
  phosphateSize: 0.085,       // phosphate bumps on the backbone
  slabThickness: 0.07,        // bases are flat plates (like the real flat base rings)
  slabWidth: 0.2,
  gap: 0.16,                  // space in the middle of each pair, where the hydrogen bonds are
  hBondRadius: 0.012,
  separation: 0.75,           // unzipped: each strand moves this far outwards
  zipperWidth: 3,             // how many pairs are "half open" at the same time while unzipping
  spinSpeed: 0.3,             // slow turning when closed (radians per second)
  strandColors: [0x3d6f99, 0xe07a3f], // strand 1 blue, strand 2 orange
}

// Textured surface: fine bumps + slightly patchy color + a soft satin shine (not smooth plastic)
function dnaMaterial(color, extra = {}) {
  return organicMaterial(color, {
    bump: 0.006,
    detail: 22,
    mottle: 0.12,
    roughness: 0.4,
    clearcoat: 0.6,
    clearcoatRoughness: 0.25,
    sheen: 0.3,
    ...extra,
  })
}

const UP = new THREE.Vector3(0, 1, 0)
const sphereGeo = new THREE.SphereGeometry(1, 24, 18)
const cylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 10)
const slabGeo = new RoundedBoxGeometry(1, 1, 1, 3, 0.3) // a box with soft rounded edges

function toCssColor(hex) {
  return '#' + hex.toString(16).padStart(6, '0')
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v))
}

// Smooth start and end (0→1)
function ease(t) {
  return t * t * (3 - 2 * t)
}

// Stretch and turn a thin rod so it goes from point A to point B
const dir = new THREE.Vector3()
function placeRod(mesh, from, to, radius) {
  dir.subVectors(to, from)
  const length = dir.length()
  dir.divideScalar(length)
  mesh.position.addVectors(from, to).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(UP, dir) // cylinders stand along Y; turn Y to the rod direction
  mesh.scale.set(radius, length, radius)
}

// ---------- Building the double helix ----------

// rna = true: one strand, ribose sugar, uracil (U) instead of thymine (T)
function buildDna(rna = false) {
  const content = new THREE.Group()
  const seq = rna ? DNA.sequence.replace(/T/g, 'U') : DNA.sequence
  const n = seq.length
  const turn = (Math.PI * 2) / DNA.pairsPerTurn // angle between two base pairs
  const baseLength = DNA.radius - DNA.gap / 2     // each base reaches from its backbone almost to the middle
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })

  // One material per base type (shared, so the shader is built only once)
  const baseMats = {}
  for (const letter of Object.keys(BASES)) baseMats[letter] = BASES[letter].color

  // Two strands. Each backbone is one group, so pointing at it lights up the whole strand.
  const strands = (rna ? [0] : [0, 1]).map((s) => {
    const group = new THREE.Group()
    group.userData.label = `Backbone of strand ${s + 1}`
    group.userData.details = [
      `Made of sugar (${rna ? 'ribose' : 'deoxyribose'}) and phosphate`,
      'Holds the bases in order, like the side of a ladder',
    ]
    content.add(group)
    const material = dnaMaterial(DNA.strandColors[s], { detail: 14 })
    return { group, material, nucleotides: [], tube: null }
  })

  // Hydrogen bonds: thin rods across the middle of each pair (2 for A–T, 3 for G–C)
  const hBondGroup = new THREE.Group()
  hBondGroup.userData.label = 'Hydrogen bonds'
  hBondGroup.userData.details = [
    'Weak bonds that hold the two strands together',
    'A–T has 2, G–C has 3, so G–C pairs hold tighter',
    'Weak on purpose: the strands can unzip to be copied',
  ]
  if (!rna) content.add(hBondGroup)
  const hBondMat = new THREE.MeshPhysicalMaterial({ color: 0x7d8ca3, roughness: 0.5 })
  const pairs = []

  for (let i = 0; i < n; i++) {
    const y = ((n - 1) / 2 - i) * DNA.rise // from the top down, centered on 0

    for (let s = 0; s < strands.length; s++) {
      const strand = strands[s]
      // Helix math: going down, each pair turns 36° more. Strand 2 is on the opposite side (+180°).
      const angle = i * turn + s * Math.PI
      const home = new THREE.Vector3(Math.cos(angle) * DNA.radius, y, Math.sin(angle) * DNA.radius)
      const inward = new THREE.Vector3(-Math.cos(angle), 0, -Math.sin(angle)) // towards the middle
      const sideways = new THREE.Vector3().crossVectors(inward, UP)              // along the helix

      const letter = s === 0 ? seq[i] : BASES[seq[i]].partner
      const base = BASES[letter]

      // Phosphate bump on the backbone
      const ball = new THREE.Mesh(sphereGeo, strand.material)
      ball.scale.setScalar(DNA.phosphateSize)
      strand.group.add(ball)

      // Base: a flat rounded plate from the backbone towards the middle.
      // Its 3 axes: length = inward, thickness = up, width = sideways
      // (each base has its own material, so pointing glows only that one)
      const slab = new THREE.Mesh(slabGeo, dnaMaterial(baseMats[letter]))
      slab.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(inward, UP, sideways))
      slab.scale.set(baseLength, DNA.slabThickness, DNA.slabWidth)
      slab.userData.label = `${base.name} (${letter})`
      slab.userData.details = [
        `Pairs with ${BASES[base.partner].name} (${base.partner})`,
        `Held by ${base.bonds} hydrogen bonds`,
        `A ${base.kind}`,
      ]
      const hit = new THREE.Mesh(sphereGeo, hitMat) // invisible, bigger: easier to point at
      hit.scale.set(0.5, 2.5, 1.2)
      slab.add(hit)
      content.add(slab)

      // Letter shown at the tip of the base once its pair is unzipped
      const div = document.createElement('div')
      div.className = 'model-label base-label'
      div.textContent = letter
      const label = new CSS2DObject(div)
      content.add(label)

      strand.nucleotides.push({
        home, inward, sideways, ball, slab, label,
        pos: new THREE.Vector3(), // current backbone position
        tip: new THREE.Vector3(), // current tip of the base
      })
    }

    // Hydrogen bond rods for this pair (RNA has no partner strand, so none)
    const count = rna ? 0 : BASES[seq[i]].bonds
    const rods = []
    for (let k = 0; k < count; k++) {
      const rod = new THREE.Mesh(cylinderGeo, hBondMat)
      hBondGroup.add(rod)
      rods.push({ mesh: rod, shift: (k - (count - 1) / 2) * 0.06 })
    }
    pairs.push(rods)
  }

  return { content, strands, pairs, baseLength }
}

// Smooth tube through the backbone points of one strand (rebuilt only when the shape changes)
function rebuildTube(strand) {
  const points = strand.nucleotides.map((nuc) => nuc.pos.clone())
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal')
  const geometry = new THREE.TubeGeometry(curve, points.length * 8, DNA.tubeRadius, 12, false)
  if (strand.tube) {
    strand.tube.geometry.dispose()
    strand.tube.geometry = geometry
  } else {
    strand.tube = new THREE.Mesh(geometry, strand.material)
    strand.group.add(strand.tube)
  }
}

// ---------- The topic ----------

export function createDnaTopic(kind = 'dna') {
  const rna = kind === 'rna'
  const root = new THREE.Group()
  const holder = new THREE.Group() // turns slowly on its own; root is turned by the user
  root.add(holder)

  const dna = buildDna(rna)
  holder.add(dna.content)
  const n = DNA.sequence.length
  const letters = rna ? ['A', 'U', 'G', 'C'] : ['A', 'T', 'G', 'C']
  let pull = 0
  let tubePull = -1 // the pull amount the tubes were last built for

  // Count each base in both strands, for the sticky note
  const counts = { A: 0, T: 0, G: 0, C: 0, U: 0 }
  for (const letter of DNA.sequence) {
    if (rna) counts[letter === 'T' ? 'U' : letter]++
    else {
      counts[letter]++
      counts[BASES[letter].partner]++
    }
  }

  const tmpA = new THREE.Vector3()
  const tmpB = new THREE.Vector3()
  const letterPos = new THREE.Vector3() // (colour-blind safe letters: front or back of the helix?)
  const centerPos = new THREE.Vector3()

  // pull 0 = closed helix, pull 1 = fully unzipped
  function layout(dt) {
    holder.rotation.y += dt * DNA.spinSpeed * (1 - pull) // spin stops while unzipping

    const z = DNA.zipperWidth
    for (let i = 0; i < n; i++) {
      // Zipper: the top pair opens first, then the next one, and so on down the helix
      const t = ease(clamp01((pull * (n + z) - i) / z))

      for (const strand of dna.strands) {
        const nuc = strand.nucleotides[i]
        nuc.pos.copy(nuc.home).addScaledVector(nuc.inward, -DNA.separation * t) // move outwards
        nuc.tip.copy(nuc.pos).addScaledVector(nuc.inward, dna.baseLength)
        nuc.ball.position.copy(nuc.pos)
        nuc.slab.position.copy(nuc.pos).addScaledVector(nuc.inward, dna.baseLength / 2)
        if (A11Y.alwaysLetters) {
          // Colour-blind safe setting: every base always shows its letter, on its own half of the rung.
          // Letters on the far side of the helix are faded, so the ones in front stay easy to read.
          nuc.label.position.copy(nuc.slab.position)
          const behind = nuc.slab.getWorldPosition(letterPos).z < holder.getWorldPosition(centerPos).z - 0.05
          nuc.label.element.style.opacity = behind ? 0.3 : 1
        } else {
          nuc.label.position.copy(nuc.tip).addScaledVector(nuc.inward, 0.15)
          nuc.label.element.style.opacity = t > 0.6 ? 1 : 0
        }
      }

      // Hydrogen bonds connect the two tips; they break (disappear) as soon as the pair starts opening
      if (rna) continue
      const a = dna.strands[0].nucleotides[i]
      const b = dna.strands[1].nucleotides[i]
      for (const rod of dna.pairs[i]) {
        rod.mesh.visible = t < 0.15
        if (!rod.mesh.visible) continue
        tmpA.copy(a.tip).addScaledVector(a.sideways, rod.shift)
        tmpB.copy(b.tip).addScaledVector(a.sideways, rod.shift)
        placeRod(rod.mesh, tmpA, tmpB, DNA.hBondRadius)
      }
    }

    // Rebuilding the tubes costs a bit, so only do it when the shape really changed
    if (Math.abs(pull - tubePull) > 0.0005) {
      for (const strand of dna.strands) rebuildTube(strand)
      tubePull = pull
    }
  }

  layout(0)

  return {
    name: rna ? 'RNA' : 'DNA',
    root,
    radius: 2,
    subtitle: rna ? `Single strand · ${n} bases` : `Double helix · ${n} base pairs`,
    pullHint: 'unzip it into two strands',
    counts,
    legend: {
      title: rna ? 'RNA bases' : 'DNA bases',
      items: letters.map((letter) => ({
        color: toCssColor(BASES[letter].color),
        text: `${letter}  ${BASES[letter].name} × ${counts[letter]}`,
      })),
      note: 'A pairs with T (2 hydrogen bonds), G with C (3). That is how DNA copies itself.',
    },
    setPullApart(amount) {
      pull = amount
    },
    update(dt) {
      layout(dt)
    },
  }
}
