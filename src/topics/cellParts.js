import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { organicMaterial } from '../scene/materials.js'
import {
  seededRandom,
  signedNoise,
  smoothNormals,
  makeBlob,
  makeBean,
  makeSac,
  makeTube,
  makeInstances,
  randomInBall,
  randomDirection,
  sphereDirections,
  randomWalkCurve,
} from '../scene/shapes.js'

// The views of the Cell topic: the whole cell, then each organelle on its own, in more detail.
// Every view returns the same shape of object:
//   { group, labels, title, pullHint, legend,
//     cut: 'wedge' | 'front' | 'none',   how pull-apart cuts it (or 'none' = it moves apart instead)
//     size, maxOpen, spin,                for the cut / slow turning
//     setPull(t) }                        moves parts for views that come apart
//
// Realism comes from: uneven shapes (noise), fine bumpy surfaces (organic shader),
// see-through membranes, and many small parts (hundreds of ribosomes, filaments, proteins).

// Muted colors, close to how scientific illustrations show cell parts
export const COLORS = {
  membrane: 0xe7b9a6,
  nucleus: 0x9b87bd,
  nucleusInner: 0xb7a6d3,
  nucleolus: 0x5a467f,
  pore: 0x6a5690,
  chromatin: 0xb4678f,
  heterochromatin: 0x7e3f66,
  mito: 0xd9804c,
  cristae: 0xf0b183,
  matrix: 0x8f4628,
  atpSynthase: 0xf6e3c8,
  mtDna: 0xb8385f,
  er: 0x8eaecb,
  smoothEr: 0xa8c4b5,
  ribosome: 0x4f5368,
  golgi: 0xd8b05b,
  vesicle: 0xeed6a2,
  lysosome: 0x9c85b6,
  pump: 0x5d4b7a,
  enzyme: 0x60406f,
  debris: 0xa9765a,
  centriole: 0x5c9f96,
  pcm: 0xa9cfc3,
  cytoskeleton: 0xcbb999,
}

// ---------- Small helpers ----------

export function toCssColor(hex) {
  return '#' + hex.toString(16).padStart(6, '0')
}

// Give a part a name + facts (shown when pointing at it)
export function tag(obj, name, details) {
  obj.userData.label = name
  obj.userData.details = details
  return obj
}

// Handwritten note attached to a part. inside = only shown once the view is cut/pulled open
export function addLabel(labels, parent, text, position, inside = true) {
  const div = document.createElement('div')
  div.className = 'model-label'
  div.textContent = text
  const label = new CSS2DObject(div)
  label.position.copy(position)
  parent.add(label)
  labels.push({ label, inside })
}

// Material options for parts that get cut open: both sides visible + the shared knife planes
export function cutOptions(planes) {
  return planes ? { side: THREE.DoubleSide, clippingPlanes: planes, clipIntersection: true } : { side: THREE.DoubleSide }
}

export function legendFrom(entries, note) {
  return {
    items: entries.map(([color, text]) => ({ color: toCssColor(color), text })),
    note,
  }
}

// A ribosome: a large and a small subunit stuck together
export function ribosomeGeometry(size) {
  const big = new THREE.SphereGeometry(size, 10, 8)
  const small = new THREE.SphereGeometry(size * 0.72, 10, 8)
  small.translate(size * 0.35, size * 0.75, 0)
  big.deleteAttribute('uv')
  small.deleteAttribute('uv')
  return mergeGeometries([big, small])
}

// A protein: a few balls clumped together
export function proteinGeometry(size, seed) {
  const random = seededRandom(seed)
  const parts = []
  for (let i = 0; i < 4; i++) {
    const g = new THREE.SphereGeometry(size * (0.6 + random() * 0.5), 8, 6)
    g.deleteAttribute('uv')
    const p = randomInBall(random, size * 0.8)
    g.translate(p.x, p.y, p.z)
    parts.push(g)
  }
  return mergeGeometries(parts)
}

// Many thin wandering threads merged into one shape (chromatin, cytoskeleton)
export function threads(random, count, { start, steps, stepLength, limit, squashY = 1, radius }) {
  const parts = []
  for (let i = 0; i < count; i++) {
    const curve = randomWalkCurve(random, { start: start(), steps, stepLength, limit, squashY })
    const g = new THREE.TubeGeometry(curve, steps * 10, radius, 5, false)
    g.deleteAttribute('uv')
    parts.push(g)
  }
  return mergeGeometries(parts)
}

// A curved patch of membrane around a center (ER sheets wrapped around the nucleus)
function wavyShell(r, phiStart, phiLength, thetaStart, thetaLength, seed) {
  const radiusAt = (d) => r * (1 + 0.05 * signedNoise(d, 2.4, seed))
  const geo = new THREE.SphereGeometry(1, 72, 36, phiStart, phiLength, thetaStart, thetaLength)
  const pos = geo.attributes.position
  const d = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize()
    pos.setXYZ(i, ...d.multiplyScalar(radiusAt(d.clone())).toArray())
  }
  geo.deleteAttribute('uv')
  return { geometry: smoothNormals(geo), radiusAt }
}

// A point on a sphere (same angle system as THREE.SphereGeometry)
function sphereDir(phi, theta) {
  return new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta))
}

export const FACTS = {
  membrane: ['Thin flexible layer around the cell', 'Made of a double layer of fat molecules', 'Controls what goes in and out'],
  nucleus: ['Control center of the cell', 'Holds the DNA', 'Wrapped in a double membrane with pores'],
  nucleolus: ['Dark spot inside the nucleus', 'Makes ribosomes'],
  mito: ['Powerhouse of the cell', 'Turns glucose + oxygen into energy (ATP)', 'Has its own small DNA'],
  er: ['Endoplasmic reticulum: folded membranes', 'Covered in ribosomes ("rough")', 'Makes and moves proteins'],
  smoothEr: ['Tubes without ribosomes', 'Makes fats and removes poisons'],
  ribosome: ['Tiny protein factory', 'Two parts: a large and a small subunit', 'Reads instructions copied from DNA'],
  golgi: ['Stack of flat curved sacs', 'Packs proteins and ships them out', "Like the cell's post office"],
  vesicle: ['Small bubble of membrane', 'Carries materials around the cell'],
  lysosome: ['Bag of digestive enzymes', 'Breaks down waste and old cell parts'],
  centriole: ['Two short tubes at right angles', 'Help the cell divide'],
  cytoskeleton: ['Network of protein threads', 'Gives the cell its shape', 'Tracks that carry things around the cell'],
}

// =====================================================================
// 1. WHOLE CELL
// =====================================================================
export function buildWholeCell(planes) {
  const group = new THREE.Group()
  const labels = []
  const random = seededRandom(7)
  const R = 2
  const squash = 0.82 // a bit flatter top to bottom
  const mat = (color, extra) => organicMaterial(color, { ...cutOptions(planes), ...extra })

  // Membrane: clear in the middle, denser at the edges (like a thin film), cut open by the knife planes
  const membrane = tag(
    new THREE.Mesh(
      makeBlob(R, { amount: 0.05, freq: 1.1, seed: 3 }).geometry,
      mat(COLORS.membrane, { transparent: true, opacity: 0.1, rim: 0.75, depthWrite: false, roughness: 0.3, bump: 0.008, detail: 5 })
    ),
    'Cell membrane',
    FACTS.membrane
  )
  membrane.scale.set(1, squash, 1)
  group.add(membrane)
  addLabel(labels, group, 'Cell membrane', new THREE.Vector3(-1.3, 1.4, 0.4), false)

  // Nucleus with pores, and the nucleolus inside
  const nucleusBlob = makeBlob(0.62, { amount: 0.06, freq: 1.6, seed: 5, detail: 64 })
  const nucleus = tag(new THREE.Mesh(nucleusBlob.geometry, mat(COLORS.nucleus, { bump: 0.01 })), 'Nucleus', FACTS.nucleus)
  group.add(nucleus)
  const pores = makeInstances(
    new THREE.TorusGeometry(0.03, 0.011, 6, 12),
    mat(COLORS.pore),
    sphereDirections(60).map((d) => ({ position: d.clone().multiplyScalar(nucleusBlob.radiusAt(d)), lookAt: d.clone().multiplyScalar(2) }))
  )
  tag(pores, 'Nuclear pore', ['Gates in the nuclear envelope'])
  group.add(pores)
  addLabel(labels, group, 'Nucleus', new THREE.Vector3(0, 0.78, 0))
  const nucleolus = tag(
    new THREE.Mesh(makeBlob(0.22, { amount: 0.14, freq: 2.5, seed: 9, detail: 48 }).geometry, mat(COLORS.nucleolus, { bump: 0.02, detail: 14 })),
    'Nucleolus',
    FACTS.nucleolus
  )
  nucleolus.position.set(0.12, 0.05, 0.05)
  group.add(nucleolus)

  // Rough ER: wavy curved sheets wrapped around the back of the nucleus, dotted with ribosomes
  const er = tag(new THREE.Group(), 'Rough ER', FACTS.er)
  group.add(er)
  const erMat = mat(COLORS.er, { bump: 0.01 })
  const ribosomeMat = mat(COLORS.ribosome, { bump: 0, mottle: 0.05 })
  const riboGeo = ribosomeGeometry(0.022)
  const erPhi = [Math.PI + 0.3, 2.4]
  const erTheta = [0.6, 1.9]
  const erRibosomes = []
  ;[0.8, 0.92, 1.04].forEach((r, k) => {
    const shell = wavyShell(r, erPhi[0], erPhi[1], erTheta[0], erTheta[1], k + 2)
    er.add(new THREE.Mesh(shell.geometry, erMat))
    for (let i = 0; i < 60; i++) {
      const d = sphereDir(erPhi[0] + random() * erPhi[1], erTheta[0] + random() * erTheta[1])
      const side = random() > 0.5 ? 1 : -1
      erRibosomes.push({ position: d.clone().multiplyScalar(shell.radiusAt(d) + side * 0.025), rotation: new THREE.Euler(random() * 6, random() * 6, 0) })
    }
  })
  er.add(makeInstances(riboGeo, ribosomeMat, erRibosomes))
  addLabel(labels, group, 'Rough ER', new THREE.Vector3(-0.75, 0.2, -0.85))

  // Smooth ER: a tangle of tubes next to the rough ER
  const smoothEr = tag(
    new THREE.Mesh(
      threads(random, 7, {
        start: () => new THREE.Vector3(-1.05, -0.35, -0.5).add(randomInBall(random, 0.2)),
        steps: 6,
        stepLength: 0.16,
        limit: 1.5,
        radius: 0.028,
      }),
      mat(COLORS.smoothEr, { bump: 0.006 })
    ),
    'Smooth ER',
    FACTS.smoothEr
  )
  group.add(smoothEr)
  addLabel(labels, group, 'Smooth ER', new THREE.Vector3(-1.2, -0.65, -0.4))

  // Free ribosomes floating in the cytoplasm
  const free = []
  while (free.length < 220) {
    const p = randomInBall(random, 1.75)
    p.y *= squash
    if (p.length() < 0.75) continue // not inside the nucleus
    free.push({ position: p, rotation: new THREE.Euler(random() * 6, random() * 6, 0) })
  }
  group.add(tag(makeInstances(riboGeo, ribosomeMat, free), 'Ribosome', FACTS.ribosome))

  // Cytoskeleton: thin protein threads all through the cell
  const cytoskeleton = tag(
    new THREE.Mesh(
      threads(random, 34, {
        start: () => {
          const p = randomInBall(random, 1.6)
          p.y *= squash
          return p.length() < 0.75 ? p.setLength(0.85) : p
        },
        steps: 7,
        stepLength: 0.45,
        limit: 1.75,
        squashY: squash,
        radius: 0.007,
      }),
      mat(COLORS.cytoskeleton, { bump: 0, mottle: 0.05 })
    ),
    'Cytoskeleton',
    FACTS.cytoskeleton
  )
  group.add(cytoskeleton)

  // Mitochondria: curved beans, each a little different
  const mitoMat = mat(COLORS.mito, { bump: 0.008, detail: 12 })
  const spots = [
    [-1.2, 0.5, 0.4], [-0.9, -0.7, 0.6], [0.4, -1.0, 0.7], [0.9, 0.8, 0.5],
    [-0.3, 1.0, -0.8], [0.2, -0.9, -1.0], [-1.3, -0.2, -0.6], [1.35, -0.55, 0.35],
  ]
  spots.forEach(([x, y, z], i) => {
    const mito = tag(
      new THREE.Mesh(makeBean(0.11, 0.3 + random() * 0.12, { bend: 0.12, seed: i * 3 + 1, detail: 24 }), mitoMat),
      'Mitochondrion',
      FACTS.mito
    )
    mito.position.set(x, y * squash, z)
    mito.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI)
    group.add(mito)
    if (i === 3) addLabel(labels, group, 'Mitochondrion', new THREE.Vector3(x, y * squash + 0.3, z))
  })

  // Golgi: a stack of small curved sacs, plus vesicles budding off
  const golgi = tag(new THREE.Group(), 'Golgi apparatus', FACTS.golgi)
  const golgiMat = mat(COLORS.golgi, { bump: 0.006 })
  for (let k = 0; k < 5; k++) {
    const sac = makeSac({ rx: 0.42 - k * 0.03, rz: 0.3 - k * 0.02, thickness: 0.018, rim: 1.5, bowl: 0.12, wave: 0.01, outline: 0.12, seed: k + 1 })
    const dish = new THREE.Mesh(sac.geometry, golgiMat)
    dish.position.y = k * 0.065
    golgi.add(dish)
  }
  golgi.position.set(1.15, 0.15, -0.35)
  golgi.rotation.z = -Math.PI / 2
  group.add(golgi)
  addLabel(labels, group, 'Golgi', new THREE.Vector3(1.25, 0.55, -0.35))

  const vesicleGeo = makeBlob(1, { amount: 0.08, freq: 2, seed: 4, detail: 16 }).geometry
  const vesicles = []
  for (let i = 0; i < 16; i++) {
    const p = new THREE.Vector3(1.45, 0.15, -0.35).add(randomInBall(random, 0.45))
    vesicles.push({ position: p, scale: 0.035 + random() * 0.035 })
  }
  group.add(tag(makeInstances(vesicleGeo, mat(COLORS.vesicle, { bump: 0 }), vesicles), 'Vesicle', FACTS.vesicle))

  // Lysosomes: small dark lumpy bags
  const lysoMat = mat(COLORS.lysosome, { bump: 0.012, detail: 20 })
  ;[[0.7, -0.4, 1.1], [-0.6, 0.35, 1.0], [1.2, -0.35, -0.2], [-0.2, -1.1, 0.2]].forEach(([x, y, z], i) => {
    const lyso = tag(new THREE.Mesh(makeBlob(0.11 + i * 0.01, { amount: 0.1, freq: 2, seed: 20 + i, detail: 24 }).geometry, lysoMat), 'Lysosome', FACTS.lysosome)
    lyso.position.set(x, y * squash, z)
    group.add(lyso)
  })
  addLabel(labels, group, 'Lysosome', new THREE.Vector3(-0.6, 0.55, 1.0))

  // Centrioles: two small barrels at right angles
  const centrioles = tag(new THREE.Group(), 'Centrioles', FACTS.centriole)
  const barrelGeo = makeTube(0.045, 0.2, { ridges: 9, ridgeAmount: 0.35, segments: 36 })
  const barrelMat = mat(COLORS.centriole, { bump: 0 })
  const barrelA = new THREE.Mesh(barrelGeo, barrelMat)
  const barrelB = new THREE.Mesh(barrelGeo, barrelMat)
  barrelB.rotation.x = Math.PI / 2
  barrelB.position.x = 0.12
  centrioles.add(barrelA, barrelB)
  centrioles.position.set(0.55, 0.5, 0.55)
  group.add(centrioles)
  addLabel(labels, group, 'Centrioles', new THREE.Vector3(0.6, 0.75, 0.6))

  return {
    group,
    labels,
    title: 'Animal cell',
    pullHint: 'cut the cell open to see the organelles',
    cut: 'wedge',
    maxOpen: (Math.PI * 2) / 3,
    size: R,
    spin: 0.2,
    legend: {
      title: 'Parts of an animal cell',
      ...legendFrom(
        [
          [COLORS.membrane, 'Cell membrane'], [COLORS.nucleus, 'Nucleus'], [COLORS.mito, 'Mitochondrion'],
          [COLORS.er, 'Rough ER'], [COLORS.smoothEr, 'Smooth ER'], [COLORS.ribosome, 'Ribosome'],
          [COLORS.golgi, 'Golgi + vesicles'], [COLORS.lysosome, 'Lysosome'], [COLORS.centriole, 'Centrioles'],
          [COLORS.cytoskeleton, 'Cytoskeleton'],
        ],
        'Press â†’ to look at each organelle on its own, in detail.'
      ),
    },
    setPull() {},
  }
}

// =====================================================================
// 2. NUCLEUS: double envelope with pores, chromatin threads and the nucleolus inside
// =====================================================================
export function buildNucleus(planes) {
  const group = new THREE.Group()
  const labels = []
  const random = seededRandom(11)
  const R = 1.4
  const mat = (color, extra) => organicMaterial(color, { ...cutOptions(planes), ...extra })

  // Double membrane: outer and inner layer with a thin space between (you see both where it is cut)
  const blob = makeBlob(R, { amount: 0.04, freq: 1.3, seed: 2 })
  const envelope = tag(new THREE.Group(), 'Nuclear envelope', ['Double membrane around the nucleus', 'Keeps the DNA separate from the rest of the cell'])
  const outer = new THREE.Mesh(blob.geometry, mat(COLORS.nucleus, { bump: 0.012, detail: 5 }))
  const inner = new THREE.Mesh(blob.geometry, mat(COLORS.nucleusInner, { bump: 0.008, detail: 5 }))
  inner.scale.setScalar((R - 0.06) / R)
  envelope.add(outer, inner)
  group.add(envelope)
  addLabel(labels, group, 'Nuclear envelope (2 layers)', new THREE.Vector3(0.9, 1.25, 0.3), false)

  // Nuclear pores: a ring with 8 knobs around a central plug, sitting in the envelope
  const ring = new THREE.TorusGeometry(0.07, 0.024, 8, 24)
  ring.deleteAttribute('uv')
  const poreParts = [ring]
  for (let k = 0; k < 8; k++) {
    const knob = new THREE.SphereGeometry(0.022, 8, 6)
    knob.deleteAttribute('uv')
    const a = (k / 8) * Math.PI * 2
    knob.translate(Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0.022)
    poreParts.push(knob)
  }
  const plug = new THREE.SphereGeometry(0.028, 10, 8)
  plug.deleteAttribute('uv')
  poreParts.push(plug)
  const pores = makeInstances(
    mergeGeometries(poreParts),
    mat(COLORS.pore, { bump: 0, mottle: 0.05 }),
    sphereDirections(110).map((d) => ({ position: d.clone().multiplyScalar(blob.radiusAt(d)), lookAt: d.clone().multiplyScalar(4) }))
  )
  tag(pores, 'Nuclear pore', ['Gates in the envelope: 8 parts in a ring', 'Let messages (RNA) and ribosome parts in and out'])
  group.add(pores)
  addLabel(labels, group, 'Nuclear pore', new THREE.Vector3(-1.2, 0.95, 0.4), false)

  // Ribosomes stuck on the outside (the outer layer is joined to the rough ER)
  const outside = []
  for (let i = 0; i < 260; i++) {
    const d = randomDirection(random)
    outside.push({ position: d.clone().multiplyScalar(blob.radiusAt(d) + 0.03), rotation: new THREE.Euler(random() * 6, random() * 6, 0) })
  }
  group.add(tag(makeInstances(ribosomeGeometry(0.03), mat(COLORS.ribosome, { bump: 0, mottle: 0.05 }), outside), 'Ribosome', FACTS.ribosome))

  // Nucleolus: dense lumpy ball
  const nucleolus = tag(
    new THREE.Mesh(makeBlob(0.45, { amount: 0.15, freq: 2.2, seed: 8, detail: 72 }).geometry, mat(COLORS.nucleolus, { bump: 0.025, detail: 9 })),
    'Nucleolus',
    FACTS.nucleolus
  )
  nucleolus.position.set(0.3, 0.15, -0.15)
  group.add(nucleolus)
  addLabel(labels, group, 'Nucleolus', new THREE.Vector3(0.3, 0.7, -0.15))

  // Chromatin: long thin tangled threads (loose DNA, "euchromatin")
  const chromatin = tag(
    new THREE.Mesh(
      threads(random, 26, { start: () => randomInBall(random, 1.0), steps: 12, stepLength: 0.28, limit: 1.2, radius: 0.016 }),
      mat(COLORS.chromatin, { bump: 0.004, detail: 30 })
    ),
    'Chromatin (DNA)',
    ['DNA wrapped around proteins', 'Folds up into chromosomes when the cell divides']
  )
  group.add(chromatin)
  addLabel(labels, group, 'Chromatin (DNA)', new THREE.Vector3(-0.5, -0.4, 0.4))

  // Heterochromatin: tightly packed DNA in clumps along the inner wall
  const clumps = []
  const clumpGeo = makeBlob(1, { amount: 0.2, freq: 2, seed: 3, detail: 12 }).geometry
  for (const center of sphereDirections(14)) {
    for (let i = 0; i < 18; i++) {
      const d = center.clone().add(randomInBall(random, 0.28)).normalize()
      clumps.push({ position: d.multiplyScalar(R - 0.14 - random() * 0.08), scale: 0.04 + random() * 0.04, rotation: new THREE.Euler(random() * 6, random() * 6, 0) })
    }
  }
  group.add(
    tag(makeInstances(clumpGeo, mat(COLORS.heterochromatin, { bump: 0 }), clumps), 'Heterochromatin', [
      'Tightly packed DNA, along the edge',
      'These genes are switched off',
    ])
  )
  addLabel(labels, group, 'Heterochromatin', new THREE.Vector3(-0.9, 0.45, 0.6))

  return {
    group,
    labels,
    title: 'Nucleus',
    pullHint: 'cut the nucleus open to see the DNA inside',
    cut: 'wedge',
    maxOpen: Math.PI * 0.6,
    size: R,
    spin: 0.15,
    legend: {
      title: 'Inside the nucleus',
      ...legendFrom(
        [
          [COLORS.nucleus, 'Nuclear envelope'], [COLORS.pore, 'Nuclear pore'], [COLORS.nucleolus, 'Nucleolus'],
          [COLORS.chromatin, 'Chromatin (loose DNA)'], [COLORS.heterochromatin, 'Heterochromatin (packed DNA)'], [COLORS.ribosome, 'Ribosomes'],
        ],
        'Each human cell nucleus holds about 2 meters of DNA, folded up tightly.'
      ),
    },
    setPull() {},
  }
}

// =====================================================================
// 3. MITOCHONDRION: cut in half lengthwise to show the folded inner membrane (cristae)
// =====================================================================
export function buildMitochondrion(planes) {
  const group = new THREE.Group()
  const labels = []
  const random = seededRandom(21)
  const R = 0.75
  const L = 1.8 // length of the straight middle part
  const mat = (color, extra) => organicMaterial(color, { ...cutOptions(planes), ...extra })

  const outer = tag(
    new THREE.Mesh(makeBean(R, L, { bend: 0.05, amount: 0.04, seed: 4 }), mat(COLORS.mito, { bump: 0.01, detail: 6 })),
    'Outer membrane',
    ['Smooth outer skin of the mitochondrion']
  )
  group.add(outer)
  addLabel(labels, group, 'Outer membrane', new THREE.Vector3(0, 0.95, 0.3), false)

  const innerMat = mat(COLORS.cristae, { bump: 0.012, detail: 10 })
  const inner = tag(new THREE.Mesh(makeBean(R - 0.08, L - 0.02, { bend: 0.05, amount: 0.04, seed: 4 }), innerMat), 'Inner membrane', [
    'Folds inwards to form the cristae',
    'Where most of the ATP (energy) is made',
  ])
  group.add(inner)
  addLabel(labels, group, 'Intermembrane space', new THREE.Vector3(-1.1, 0.7, 0.05))

  // Cristae: wavy flat folds of the inner membrane, alternately from the top and the bottom
  const cristae = tag(new THREE.Group(), 'Cristae (folded inner membrane)', [
    'Folds of the inner membrane',
    'More folds = more surface = more energy made',
  ])
  const foldGeo = makeBlob(1, { amount: 0.22, freq: 1.8, seed: 6, detail: 40 }).geometry
  const synthases = []
  const innerR = R - 0.09
  for (let k = 0; k < 10; k++) {
    const x = -1.12 + k * 0.25 + (random() - 0.5) * 0.06
    const endFade = Math.sqrt(Math.max(0.2, 1 - Math.pow(Math.max(0, Math.abs(x) - L / 2) / innerR, 2)))
    const h = (0.36 + random() * 0.1) * endFade // half height of the fold
    const depth = (0.48 + random() * 0.1) * endFade
    const fromTop = k % 2 === 0
    const fold = new THREE.Mesh(foldGeo, innerMat)
    fold.position.set(x, (fromTop ? 1 : -1) * (innerR * endFade - h * 0.95), 0)
    fold.scale.set(0.045, h, depth)
    fold.rotation.set((random() - 0.5) * 0.3, 0, (random() - 0.5) * 0.25)
    cristae.add(fold)

    // ATP synthase: tiny knobs all over each fold
    fold.updateMatrix()
    for (let i = 0; i < 40; i++) {
      // A point on one of the two flat faces of the fold (in the fold's own unit-ball space), lifted just above it
      const y = (random() * 2 - 1) * 0.85
      const z = (random() * 2 - 1) * 0.85
      if (y * y + z * z > 0.72) continue
      const side = random() > 0.5 ? 1 : -1
      const x = side * (Math.sqrt(1 - y * y - z * z) + 0.45)
      synthases.push({ position: new THREE.Vector3(x, y, z).applyMatrix4(fold.matrix) })
    }
  }
  group.add(cristae)
  addLabel(labels, group, 'Cristae', new THREE.Vector3(0.3, 0.3, 0.25))

  const knob = new THREE.SphereGeometry(0.02, 8, 6)
  knob.deleteAttribute('uv')
  group.add(
    tag(makeInstances(knob, mat(COLORS.atpSynthase, { bump: 0, mottle: 0 }), synthases), 'ATP synthase', [
      'Tiny machines on the cristae',
      'Spin like a water wheel to make ATP (energy)',
    ])
  )
  addLabel(labels, group, 'ATP synthase', new THREE.Vector3(-0.35, -0.5, 0.25))

  // Matrix: the fluid inside, with dense granules
  const granules = []
  for (let k = 0; k < 45; k++) {
    const p = randomInBall(random, 0.5)
    p.x *= 2.4
    granules.push({ position: p, scale: 0.6 + random() * 0.8 })
  }
  group.add(
    tag(makeInstances(makeBlob(0.03, { amount: 0.2, freq: 2, seed: 1, detail: 10 }).geometry, mat(COLORS.matrix, { bump: 0 }), granules), 'Matrix', [
      'Thick fluid inside',
      'Full of enzymes that break down food molecules',
    ])
  )
  addLabel(labels, group, 'Matrix', new THREE.Vector3(-0.6, -0.15, 0.2))

  // Mitochondrial DNA: small wiggly rings
  const mtDna = tag(new THREE.Group(), 'Mitochondrial DNA', ['Small ring-shaped DNA of its own', 'Clue that mitochondria were once bacteria'])
  const loopMat = mat(COLORS.mtDna, { bump: 0 })
  for (const [x, y, z] of [[0.75, -0.2, 0.1], [-0.35, 0.1, -0.2], [0.15, -0.3, -0.25]]) {
    const points = []
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2
      const r = 0.12 * (1 + 0.35 * signedNoise(new THREE.Vector3(Math.cos(a), Math.sin(a), x), 1.5, y * 10))
      points.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, (random() - 0.5) * 0.06))
    }
    const loop = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 80, 0.011, 5, true), loopMat)
    loop.position.set(x, y, z)
    loop.rotation.set(random() * 3, random() * 3, 0)
    mtDna.add(loop)
  }
  group.add(mtDna)
  addLabel(labels, group, 'Mitochondrial DNA', new THREE.Vector3(0.85, -0.45, 0.15))

  return {
    group,
    labels,
    title: 'Mitochondrion',
    pullHint: 'cut it in half to see the folds inside',
    cut: 'front',
    size: R,
    spin: 0,
    legend: {
      title: 'Inside a mitochondrion',
      ...legendFrom(
        [
          [COLORS.mito, 'Outer membrane'], [COLORS.cristae, 'Inner membrane + cristae'], [COLORS.atpSynthase, 'ATP synthase'],
          [COLORS.matrix, 'Matrix granules'], [COLORS.mtDna, 'Mitochondrial DNA'],
        ],
        'The folds (cristae) give a huge surface for making ATP, the energy of the cell.'
      ),
    },
    setPull() {},
  }
}

// =====================================================================
// 4. ROUGH ER: stacked flat sacs covered with ribosomes; pull spreads them apart
// =====================================================================
export function buildRoughER() {
  const group = new THREE.Group()
  const labels = []
  const random = seededRandom(31)
  const sheets = []
  const riboGeo = ribosomeGeometry(0.032)
  const riboMat = organicMaterial(COLORS.ribosome, { bump: 0, mottle: 0.05 })

  for (let k = 0; k < 3; k++) {
    const sac = makeSac({ rx: 1.45, rz: 0.95, thickness: 0.07, rim: 0.4, wave: 0.12, waveFreq: 1.2, outline: 0.14, seed: k * 5 + 1 })
    const color = new THREE.Color(COLORS.er).offsetHSL(0, 0, (k - 1) * 0.03)
    const sheet = tag(new THREE.Mesh(sac.geometry, organicMaterial(color, { side: THREE.DoubleSide, bump: 0.01, detail: 6 })), 'ER membrane sheet', [
      'A flat sac made of membrane',
      'The space inside is called the lumen',
      'New proteins are folded in there',
    ])
    sheet.rotation.x = 0.45 // tilted towards you

    // Ribosomes stuck on both sides
    const dots = []
    while (dots.length < 340) {
      const u = random() * 2 - 1
      const v = random() * 2 - 1
      if (u * u + v * v > 0.92) continue
      const side = random() > 0.5 ? 1 : -1
      const p = sac.pointOn(u, v, side)
      p.y += side * 0.03
      dots.push({ position: p, rotation: new THREE.Euler(random() * 6, random() * 6, 0) })
    }
    sheet.add(tag(makeInstances(riboGeo, riboMat, dots), 'Ribosome', FACTS.ribosome))
    group.add(sheet)
    sheets.push(sheet)
  }
  addLabel(labels, group, 'ER membrane', new THREE.Vector3(1.3, 0.75, 0), false)
  addLabel(labels, group, 'Ribosomes', new THREE.Vector3(-1.2, 0.65, 0.35), false)
  addLabel(labels, group, 'Lumen (inside space)', new THREE.Vector3(0.2, 0.05, 0.6))

  return {
    group,
    labels,
    title: 'Rough ER',
    pullHint: 'spread the sheets apart',
    cut: 'none',
    size: 1.6,
    spin: 0,
    legend: {
      title: 'Rough ER',
      ...legendFrom(
        [[COLORS.er, 'ER membrane sheets'], [COLORS.ribosome, 'Ribosomes']],
        'Ribosomes make proteins, which go inside the ER, get folded, then travel to the Golgi.'
      ),
    },
    setPull(t) {
      sheets.forEach((sheet, k) => (sheet.position.y = (k - 1) * (0.42 + t * 0.55)))
    },
  }
}

// =====================================================================
// 5. GOLGI: a stack of curved sacs with swollen rims and vesicles budding off; pull spreads the stack
// =====================================================================
export function buildGolgi() {
  const group = new THREE.Group()
  const labels = []
  const random = seededRandom(41)
  const dishes = []
  const vesicleGeo = makeBlob(1, { amount: 0.06, freq: 2, seed: 2, detail: 20 }).geometry
  const vesicleMat = organicMaterial(COLORS.vesicle, { bump: 0.004 })

  for (let k = 0; k < 6; k++) {
    const rx = 1.0 - k * 0.05
    const rz = rx * 0.68
    const bowl = 0.3
    const sac = makeSac({ rx, rz, thickness: 0.04, rim: 1.8, bowl, wave: 0.03, outline: 0.12, seed: k * 3 + 2 })
    const color = new THREE.Color(COLORS.golgi).offsetHSL(-0.01 * k, 0, (k - 2.5) * 0.015)
    const dish = tag(new THREE.Mesh(sac.geometry, organicMaterial(color, { side: THREE.DoubleSide, bump: 0.01, detail: 6 })), 'Cisterna (Golgi sac)', [
      'One flat curved sac of the Golgi stack',
      'Proteins move through the stack, sac by sac',
    ])

    // Vesicles budding off the rim
    const buds = []
    for (let v = 0; v < 4; v++) {
      const a = random() * Math.PI * 2
      buds.push({
        position: new THREE.Vector3(Math.cos(a) * (rx + 0.07), -bowl + 0.01, Math.sin(a) * (rz + 0.07)),
        scale: 0.06 + random() * 0.03,
      })
    }
    dish.add(tag(makeInstances(vesicleGeo, vesicleMat, buds), 'Vesicle', FACTS.vesicle))
    group.add(dish)
    dishes.push(dish)
  }

  // Free vesicles leaving the trans face (top)
  const leaving = []
  for (let v = 0; v < 22; v++) {
    const p = randomInBall(random, 1).multiply(new THREE.Vector3(1.1, 0.35, 0.8))
    p.y += 0.35
    leaving.push({ position: p, scale: 0.05 + random() * 0.04 })
  }
  dishes[5].add(tag(makeInstances(vesicleGeo, vesicleMat, leaving), 'Vesicle', FACTS.vesicle))

  addLabel(labels, dishes[0], 'Cis face: receives from ER', new THREE.Vector3(-1.05, -0.35, 0.3), false)
  addLabel(labels, dishes[5], 'Trans face: ships out', new THREE.Vector3(0.9, 0.3, -0.3), false)
  addLabel(labels, dishes[3], 'Vesicles', new THREE.Vector3(1.15, -0.2, 0.3), false)
  group.rotation.x = 0.55 // tilt so you can see into the dishes

  return {
    group,
    labels,
    title: 'Golgi apparatus',
    pullHint: 'spread the stack apart',
    cut: 'none',
    size: 1.5,
    spin: 0,
    legend: {
      title: 'Golgi apparatus',
      ...legendFrom([[COLORS.golgi, 'Cisternae (flat sacs)'], [COLORS.vesicle, 'Vesicles']], 'Proteins enter on one side, get packed, and leave in vesicles on the other side.'),
    },
    setPull(t) {
      const spacing = 0.14 + t * 0.35
      dishes.forEach((dish, k) => (dish.position.y = (k - 2.5) * spacing))
    },
  }
}

// =====================================================================
// 6. LYSOSOME: cut in half to show enzymes digesting an old part
// =====================================================================
export function buildLysosome(planes) {
  const group = new THREE.Group()
  const labels = []
  const random = seededRandom(51)
  const R = 1.3
  const mat = (color, extra) => organicMaterial(color, { ...cutOptions(planes), ...extra })

  const blob = makeBlob(R, { amount: 0.06, freq: 1.3, seed: 6 })
  const membrane = tag(new THREE.Mesh(blob.geometry, mat(COLORS.lysosome, { bump: 0.012, detail: 6 })), 'Lysosome membrane', [
    'Keeps the strong enzymes inside',
    'So they do not digest the rest of the cell',
  ])
  group.add(membrane)
  addLabel(labels, group, 'Membrane', new THREE.Vector3(0.5, 1.35, 0.3), false)

  // Proton pumps in the membrane
  const pumpGeo = new THREE.CapsuleGeometry(0.035, 0.06, 4, 8)
  pumpGeo.rotateX(Math.PI / 2) // stick out of the surface
  const pumps = sphereDirections(90).map((d) => ({ position: d.clone().multiplyScalar(blob.radiusAt(d)), lookAt: d.clone().multiplyScalar(4) }))
  group.add(
    tag(makeInstances(pumpGeo, mat(COLORS.pump, { bump: 0 }), pumps), 'Proton pump', [
      'Pumps acid into the lysosome',
      'Inside is as acidic as lemon juice (pH 4.5â€“5)',
    ])
  )
  addLabel(labels, group, 'Proton pumps', new THREE.Vector3(-1.25, 0.7, 0.3), false)

  // Digestive enzymes: lumpy proteins floating inside
  const enzymes = []
  for (let k = 0; k < 160; k++) {
    enzymes.push({ position: randomInBall(random, 1.1), rotation: new THREE.Euler(random() * 6, random() * 6, random() * 6), scale: 0.8 + random() * 0.5 })
  }
  group.add(
    tag(makeInstances(proteinGeometry(0.05, 3), mat(COLORS.enzyme, { bump: 0 }), enzymes), 'Digestive enzymes', [
      'Proteins that cut big molecules into small pieces',
      'Work best in acid',
    ])
  )
  addLabel(labels, group, 'Digestive enzymes', new THREE.Vector3(-0.55, 0.5, 0.3))

  // An old mitochondrion being broken down, wrapped in membrane layers, with loose fragments
  const debris = tag(new THREE.Group(), 'Old part being digested', ['A worn-out mitochondrion', 'Its pieces are reused by the cell'])
  const oldMito = new THREE.Mesh(makeBean(0.22, 0.5, { bend: 0.15, amount: 0.12, seed: 9, detail: 32 }), mat(COLORS.debris, { bump: 0.02, detail: 14 }))
  oldMito.rotation.set(0.4, 0.2, 0.5)
  debris.add(oldMito)
  const whorlMat = mat(COLORS.lysosome, { bump: 0.006 })
  ;[0.5, 0.6].forEach((r, k) => {
    const shell = wavyShell(r, k * 1.3, 3.6, 0.5, 2.2, 30 + k)
    const whorl = new THREE.Mesh(shell.geometry, whorlMat)
    whorl.scale.set(1.15, 0.8, 0.8)
    debris.add(whorl)
  })
  const bitGeo = makeBlob(0.07, { amount: 0.3, freq: 2, seed: 5, detail: 14 }).geometry
  const bits = []
  for (let k = 0; k < 10; k++) bits.push({ position: randomInBall(random, 0.6), rotation: new THREE.Euler(random() * 6, random() * 6, 0), scale: 0.6 + random() * 0.6 })
  debris.add(makeInstances(bitGeo, mat(COLORS.debris, { bump: 0 }), bits))
  debris.position.set(0.25, -0.2, -0.1)
  group.add(debris)
  addLabel(labels, group, 'Old part being digested', new THREE.Vector3(0.35, -0.8, 0.1))

  return {
    group,
    labels,
    title: 'Lysosome',
    pullHint: 'cut it in half to see the enzymes',
    cut: 'front',
    size: R,
    spin: 0.15,
    legend: {
      title: 'Inside a lysosome',
      ...legendFrom(
        [[COLORS.lysosome, 'Membrane'], [COLORS.pump, 'Proton pumps'], [COLORS.enzyme, 'Digestive enzymes'], [COLORS.debris, 'Old part being digested']],
        'Lysosomes are the recycling centers of the cell.'
      ),
    },
    setPull() {},
  }
}

// =====================================================================
// 7. CENTRIOLES: two barrels of 9 microtubule triplets, at right angles; pull separates them
// =====================================================================
function buildBarrel(tubeGeo, tubeMat, random, extras) {
  const barrel = new THREE.Group()
  const lean = (35 * Math.PI) / 180 // triplets are tilted like the blades of a pinwheel
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2
    const radial = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
    const tangent = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a))
    const row = tangent.clone().multiplyScalar(Math.cos(lean)).addScaledVector(radial, -Math.sin(lean))
    const triplet = tag(new THREE.Group(), 'Microtubule triplet', ['3 joined hollow tubes', 'A centriole has 9 of them in a ring: the "9 Ã— 3" pattern'])
    for (let j = 0; j < 3; j++) {
      const tube = new THREE.Mesh(tubeGeo, tubeMat)
      tube.position.copy(radial).multiplyScalar(0.5).addScaledVector(row, (j - 1) * 0.12)
      tube.scale.y = 1 - j * 0.08 // the outer tubes are a bit shorter, as in real centrioles
      triplet.add(tube)
    }
    barrel.add(triplet)
  }

  // Cartwheel at one end: a hub with 9 spokes that sets up the 9-fold pattern
  const cartwheel = tag(new THREE.Group(), 'Cartwheel', ['Hub with 9 spokes at the base', 'Builds the 9-fold pattern of the centriole'])
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 18), extras.cartwheelMat)
  cartwheel.add(hub)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.4, 8), extras.cartwheelMat)
    spoke.rotation.z = Math.PI / 2
    spoke.rotation.y = -a
    spoke.position.set(Math.cos(a) * 0.27, 0, Math.sin(a) * 0.27)
    cartwheel.add(spoke)
  }
  cartwheel.position.y = -0.55
  barrel.add(cartwheel)

  // Spindle microtubules growing out of the cloud around it
  const spindles = []
  for (let i = 0; i < 7; i++) {
    const dir = randomDirection(random)
    const length = 1.4 + random() * 1.0
    const tube = new THREE.Mesh(extras.spindleGeo, tubeMat)
    tube.scale.set(1, length, 1)
    tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
    tube.position.copy(dir).multiplyScalar(0.75 + length / 2)
    spindles.push(tube)
  }
  barrel.add(tag(new THREE.Group().add(...spindles), 'Spindle microtubules', ['Grow out from the centrosome', 'Pull the chromosomes apart when the cell divides']))

  // Pericentriolar material: a soft protein cloud around the barrel
  const cloud = []
  while (cloud.length < 180) {
    const p = randomInBall(random, 1).multiply(new THREE.Vector3(1.0, 1.0, 1.0))
    if (Math.hypot(p.x, p.z) < 0.68) continue // not inside the barrel
    cloud.push({ position: p, scale: 0.5 + random() * 0.9, rotation: new THREE.Euler(random() * 6, random() * 6, 0) })
  }
  barrel.add(
    tag(makeInstances(extras.cloudGeo, extras.cloudMat, cloud), 'Pericentriolar material', [
      'Cloud of proteins around the centrioles',
      'Starts the growth of new microtubules',
    ])
  )
  return barrel
}

export function buildCentrioles() {
  const group = new THREE.Group()
  const labels = []
  const random = seededRandom(61)
  const tubeGeo = makeTube(0.055, 1.4, { ridges: 13, ridgeAmount: 0.14 })
  const tubeMat = organicMaterial(COLORS.centriole, { side: THREE.DoubleSide, bump: 0.004, detail: 30 })
  const extras = {
    cartwheelMat: organicMaterial(new THREE.Color(COLORS.centriole).offsetHSL(0, 0, -0.12), { bump: 0 }),
    spindleGeo: makeTube(0.03, 1, { ridges: 13, ridgeAmount: 0.12, segments: 26 }),
    cloudGeo: proteinGeometry(0.05, 7),
    cloudMat: organicMaterial(COLORS.pcm, { transparent: true, opacity: 0.4, depthWrite: false, bump: 0 }),
  }

  const a = tag(buildBarrel(tubeGeo, tubeMat, random, extras), 'Centriole', FACTS.centriole)
  const b = tag(buildBarrel(tubeGeo, tubeMat, random, extras), 'Centriole', FACTS.centriole)
  b.rotation.z = Math.PI / 2 // second barrel lies at a right angle to the first
  group.add(a, b)
  addLabel(labels, a, 'Centriole', new THREE.Vector3(0, 0.9, 0), false)
  addLabel(labels, b, 'Centriole', new THREE.Vector3(0, -0.9, 0), false)
  addLabel(labels, a, 'Microtubule triplet', new THREE.Vector3(-0.75, 0.3, 0.4), false)
  addLabel(labels, a, 'Cartwheel', new THREE.Vector3(0.1, -0.75, 0.2))
  addLabel(labels, b, 'Spindle microtubules', new THREE.Vector3(0.4, 1.6, 0.6), false)
  group.rotation.set(0.35, -0.5, 0) // turn a bit so both barrels show their 3D shape

  return {
    group,
    labels,
    title: 'Centrioles',
    pullHint: 'separate the two centrioles',
    cut: 'none',
    size: 1.4,
    spin: 0,
    legend: {
      title: 'Centrioles',
      ...legendFrom(
        [[COLORS.centriole, 'Microtubules (hollow tubes)'], [new THREE.Color(COLORS.centriole).offsetHSL(0, 0, -0.12).getHex(), 'Cartwheel'], [COLORS.pcm, 'Pericentriolar material']],
        'Before a cell divides, the centrioles move to opposite ends and pull the chromosomes apart.'
      ),
    },
    setPull(t) {
      a.position.x = -0.55 - t * 0.7
      b.position.x = 0.6 + t * 0.7
    },
  }
}
