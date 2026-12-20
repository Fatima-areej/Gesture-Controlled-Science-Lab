import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { organicMaterial } from '../scene/materials.js'
import {
  seededRandom,
  signedNoise,
  makeBlob,
  makeBean,
  makeBoxy,
  makeSac,
  makeInstances,
  randomInBall,
  randomDirection,
} from '../scene/shapes.js'
import { COLORS, tag, addLabel, cutOptions, legendFrom, ribosomeGeometry, FACTS } from './cellParts.js'
import { createViewTopic } from './cell.js'

// The Plant cell topic: the whole plant cell, then a chloroplast and the cell wall up close.
// Same view system as the animal Cell (see cellParts.js for the shape of a view).

const PLANT = {
  wall: 0xa9c47f,
  membrane: 0xe7b9a6,
  vacuole: 0x9fc6d9,
  chloroplast: 0x5c9a48,
  thylakoid: 0x3c7f37,
  lamella: 0x76b35f,
  starch: 0xf1ead2,
  plastoglobule: 0xe5c24a,
  cpDna: 0xb8385f,
  plasmodesma: 0x7a6a9a,
  lamellaPectin: 0xb99b5f,
  wallMatrix: 0xd8c99c,
  cellulose: 0xf3efe0,
}

const UP = new THREE.Vector3(0, 1, 0)

const PLANT_FACTS = {
  wall: ['Stiff layer outside the membrane', 'Made of cellulose fibres', 'Keeps the cell box-shaped and strong'],
  vacuole: ['Big bag of water (cell sap)', 'Can fill 80% of the cell', 'Pushes on the wall so the plant stays firm'],
  chloroplast: ['Makes food from sunlight (photosynthesis)', 'Green because of chlorophyll', 'Has its own DNA, like mitochondria'],
  plasmodesma: ['Tiny channel through the wall', 'Connects to the next cell, so they can share materials'],
}

// =====================================================================
// 1. WHOLE PLANT CELL
// =====================================================================
export function buildWholePlantCell(planes) {
  const group = new THREE.Group()
  const labels = []
  const random = seededRandom(71)
  const mat = (color, extra) => organicMaterial(color, { ...cutOptions(planes), ...extra })
  const half = new THREE.Vector3(1.5, 1.0, 1.0) // the cell is box-shaped

  // Cell wall (outside) and cell membrane (just inside it): both see-through, denser at the edges
  const wall = tag(
    new THREE.Mesh(
      makeBoxy(half.x, half.y, half.z, { amount: 0.02, freq: 1.5, seed: 2 }),
      mat(PLANT.wall, { transparent: true, opacity: 0.16, rim: 0.85, depthWrite: false, roughness: 0.6, bump: 0.01, detail: 9 })
    ),
    'Cell wall',
    PLANT_FACTS.wall
  )
  group.add(wall)
  addLabel(labels, group, 'Cell wall', new THREE.Vector3(-1.2, 1.15, 0.5), false)

  const membrane = tag(
    new THREE.Mesh(
      makeBoxy(half.x - 0.07, half.y - 0.07, half.z - 0.07, { amount: 0.015, freq: 1.5, seed: 3 }),
      mat(PLANT.membrane, { transparent: true, opacity: 0.06, rim: 0.5, depthWrite: false, roughness: 0.3, bump: 0.006 })
    ),
    'Cell membrane',
    FACTS.membrane
  )
  group.add(membrane)
  addLabel(labels, group, 'Cell membrane', new THREE.Vector3(1.1, -1.05, 0.5))

  // Central vacuole: a huge water bag filling the middle
  const vacuole = tag(
    new THREE.Mesh(
      makeBlob(1, { amount: 0.05, freq: 1.2, seed: 4 }).geometry,
      mat(PLANT.vacuole, { transparent: true, opacity: 0.22, rim: 0.7, depthWrite: false, roughness: 0.15, bump: 0.004, detail: 4 })
    ),
    'Central vacuole',
    PLANT_FACTS.vacuole
  )
  vacuole.scale.set(1.05, 0.66, 0.66)
  vacuole.position.x = 0.12
  group.add(vacuole)
  addLabel(labels, group, 'Central vacuole', new THREE.Vector3(0.3, 0.1, 0.2))

  // Nucleus: pushed to the side by the vacuole
  const nucleusPos = new THREE.Vector3(-1.12, 0.15, 0.2)
  const nucleus = tag(new THREE.Mesh(makeBlob(0.3, { amount: 0.06, seed: 5, detail: 48 }).geometry, mat(COLORS.nucleus, { bump: 0.01 })), 'Nucleus', FACTS.nucleus)
  nucleus.position.copy(nucleusPos)
  group.add(nucleus)
  const nucleolus = tag(new THREE.Mesh(makeBlob(0.11, { amount: 0.14, seed: 6, detail: 24 }).geometry, mat(COLORS.nucleolus, { bump: 0.02, detail: 14 })), 'Nucleolus', FACTS.nucleolus)
  nucleolus.position.copy(nucleusPos).add(new THREE.Vector3(0.05, 0.04, 0.03))
  group.add(nucleolus)
  addLabel(labels, group, 'Nucleus', nucleusPos.clone().add(new THREE.Vector3(0, 0.42, 0)))

  // A random spot in the thin layer of cytoplasm between the vacuole and the wall.
  // Returns the point and the direction of the nearest wall.
  function cytoplasmSpot(inset) {
    const d = randomDirection(random)
    const inner = half.clone().subScalar(inset)
    const k = Math.max(Math.abs(d.x) / inner.x, Math.abs(d.y) / inner.y, Math.abs(d.z) / inner.z)
    const p = d.divideScalar(k)
    const ax = Math.abs(p.x) / inner.x
    const ay = Math.abs(p.y) / inner.y
    const normal = ax >= ay && ax >= Math.abs(p.z) / inner.z
      ? new THREE.Vector3(Math.sign(p.x), 0, 0)
      : ay >= Math.abs(p.z) / inner.z
        ? new THREE.Vector3(0, Math.sign(p.y), 0)
        : new THREE.Vector3(0, 0, Math.sign(p.z))
    return { p, normal }
  }

  // Chloroplasts: green lens shapes lying flat against the wall
  const chloroGeo = makeBlob(1, { amount: 0.06, freq: 1.5, seed: 8, detail: 40 }).geometry
  const chloroMat = mat(PLANT.chloroplast, { bump: 0.02, detail: 5, mottle: 0.35 })
  const placed = []
  while (placed.length < 18) {
    const { p, normal } = cytoplasmSpot(0.2)
    if (p.distanceTo(nucleusPos) < 0.5 || placed.some((q) => q.distanceTo(p) < 0.42)) continue
    placed.push(p)
    const chloro = tag(new THREE.Mesh(chloroGeo, chloroMat), 'Chloroplast', PLANT_FACTS.chloroplast)
    chloro.position.copy(p)
    chloro.quaternion.setFromUnitVectors(UP, normal) // flat side against the wall
    chloro.rotateY(random() * Math.PI)
    chloro.scale.set(0.26, 0.09, 0.15)
    group.add(chloro)
    if (placed.length === 3) addLabel(labels, group, 'Chloroplast', p.clone().add(new THREE.Vector3(0, 0.25, 0)), false)
  }

  // Mitochondria
  const mitoMat = mat(COLORS.mito, { bump: 0.008, detail: 12 })
  for (let i = 0; i < 6; i++) {
    const { p } = cytoplasmSpot(0.22)
    const mito = tag(new THREE.Mesh(makeBean(0.07, 0.18, { bend: 0.12, seed: i + 30, detail: 20 }), mitoMat), 'Mitochondrion', FACTS.mito)
    mito.position.copy(p)
    mito.rotation.set(random() * 3, random() * 3, random() * 3)
    group.add(mito)
  }

  // Rough ER sheets and a small Golgi stack next to the nucleus
  const er = tag(new THREE.Group(), 'Rough ER', FACTS.er)
  for (let k = 0; k < 2; k++) {
    const sac = makeSac({ rx: 0.35, rz: 0.22, thickness: 0.02, wave: 0.03, outline: 0.15, seed: k + 50 })
    const sheet = new THREE.Mesh(sac.geometry, mat(COLORS.er, { bump: 0.006 }))
    sheet.position.copy(nucleusPos).add(new THREE.Vector3(0.05, -0.42 - k * 0.08, -0.05))
    er.add(sheet)
  }
  group.add(er)
  const golgi = tag(new THREE.Group(), 'Golgi apparatus', FACTS.golgi)
  for (let k = 0; k < 4; k++) {
    const sac = makeSac({ rx: 0.2 - k * 0.015, rz: 0.14, thickness: 0.012, rim: 1.5, bowl: 0.06, outline: 0.12, seed: k + 60 })
    const dish = new THREE.Mesh(sac.geometry, mat(COLORS.golgi, { bump: 0.004 }))
    dish.position.y = k * 0.04
    golgi.add(dish)
  }
  golgi.position.copy(nucleusPos).add(new THREE.Vector3(0.1, 0.0, -0.55))
  golgi.rotation.z = 0.5
  group.add(golgi)

  // Ribosomes in the cytoplasm
  const ribosomes = []
  for (let i = 0; i < 160; i++) {
    const { p } = cytoplasmSpot(0.12 + random() * 0.18)
    ribosomes.push({ position: p, rotation: new THREE.Euler(random() * 6, random() * 6, 0) })
  }
  group.add(tag(makeInstances(ribosomeGeometry(0.018), mat(COLORS.ribosome, { bump: 0, mottle: 0.05 }), ribosomes), 'Ribosome', FACTS.ribosome))

  // Plasmodesmata: tiny channels through the wall
  const channelGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.16, 12, 1, true)
  const channels = []
  for (let i = 0; i < 14; i++) {
    const { p, normal } = cytoplasmSpot(0.035)
    channels.push({ position: p, lookAt: p.clone().add(normal), rotation: null })
  }
  channelGeo.rotateX(Math.PI / 2) // along Z, so lookAt points it through the wall
  group.add(tag(makeInstances(channelGeo, mat(PLANT.plasmodesma, { bump: 0 }), channels), 'Plasmodesma', PLANT_FACTS.plasmodesma))

  return {
    group,
    labels,
    title: 'Plant cell',
    pullHint: 'cut the cell open to see the organelles',
    cut: 'wedge',
    maxOpen: (Math.PI * 2) / 3,
    size: 1.5,
    spin: 0.2,
    legend: {
      title: 'Parts of a plant cell',
      ...legendFrom(
        [
          [PLANT.wall, 'Cell wall (plants only)'], [PLANT.chloroplast, 'Chloroplast (plants only)'], [PLANT.vacuole, 'Central vacuole (plants only)'],
          [COLORS.membrane, 'Cell membrane'], [COLORS.nucleus, 'Nucleus'], [COLORS.mito, 'Mitochondrion'],
          [COLORS.er, 'Rough ER'], [COLORS.golgi, 'Golgi apparatus'], [PLANT.plasmodesma, 'Plasmodesmata'],
        ],
        'Compare with the animal cell (press 5). Press → for the chloroplast and the cell wall.'
      ),
    },
    setPull() {},
  }
}

// =====================================================================
// 2. CHLOROPLAST: cut in half to show the grana (stacks of thylakoids)
// =====================================================================
function buildChloroplast(planes) {
  const group = new THREE.Group()
  const labels = []
  const random = seededRandom(81)
  const mat = (color, extra) => organicMaterial(color, { ...cutOptions(planes), ...extra })
  const size = new THREE.Vector3(1.6, 0.62, 0.95) // half sizes of the lens shape

  // Double envelope
  const lens = makeBlob(1, { amount: 0.04, freq: 1.3, seed: 12 }).geometry
  const envelope = tag(new THREE.Group(), 'Envelope (2 membranes)', ['Outer and inner membrane around the chloroplast', 'Control what goes in and out'])
  const outer = new THREE.Mesh(lens, mat(PLANT.chloroplast, { bump: 0.012, detail: 5, mottle: 0.2 }))
  outer.scale.copy(size)
  const inner = new THREE.Mesh(lens, mat(new THREE.Color(PLANT.chloroplast).offsetHSL(0, -0.05, 0.08), { bump: 0.008, detail: 5 }))
  inner.scale.copy(size).subScalar(0.06)
  envelope.add(outer, inner)
  group.add(envelope)
  addLabel(labels, group, 'Envelope (2 membranes)', new THREE.Vector3(-0.6, 0.75, 0.3), false)

  // Grana: stacks of flat thylakoid discs, like stacks of coins
  const discGeo = new THREE.SphereGeometry(1, 28, 10)
  discGeo.scale(0.17, 0.02, 0.17)
  discGeo.deleteAttribute('uv')
  const discMat = mat(PLANT.thylakoid, { bump: 0.004, detail: 25, mottle: 0.2 })
  const grana = []
  const xs = [-1.05, -0.55, -0.05, 0.45, 0.95]
  for (const [row, z] of [[0, -0.3], [1, 0.3]]) {
    xs.forEach((x0) => {
      const x = x0 + row * 0.18 + (random() - 0.5) * 0.08
      const room = 0.5 * Math.sqrt(Math.max(0, 1 - Math.pow(x / 1.5, 2))) // half height available here
      const count = Math.max(3, Math.floor((room * 1.6) / 0.044))
      const y0 = (random() - 0.5) * 0.08
      const discs = []
      for (let k = 0; k < count; k++) {
        discs.push({ position: new THREE.Vector3((random() - 0.5) * 0.02, y0 + (k - (count - 1) / 2) * 0.044, (random() - 0.5) * 0.02), scale: 0.92 + random() * 0.16 })
      }
      const granum = tag(makeInstances(discGeo, discMat, discs), 'Granum (stack of thylakoids)', [
        'A stack of thylakoid discs, like a pile of coins',
        'Chlorophyll in the discs catches sunlight',
        'Light energy splits water here and releases oxygen',
      ])
      granum.position.set(x, 0, z + (random() - 0.5) * 0.08)
      group.add(granum)
      grana.push({ granum, y0, count })
    })
  }
  addLabel(labels, group, 'Granum', new THREE.Vector3(-0.05, 0.4, 0.3))
  addLabel(labels, group, 'Thylakoid', new THREE.Vector3(0.62, -0.3, 0.45))

  // Stroma lamellae: thin flat sheets joining neighbouring grana
  const lamellae = tag(new THREE.Group(), 'Stroma lamella', ['Thin sheet that joins the grana together', 'All thylakoids make one connected network'])
  const lamellaMat = mat(PLANT.lamella, { bump: 0.004 })
  const link = (a, b) => {
    const pa = a.granum.position
    const pb = b.granum.position
    const length = pa.distanceTo(pb)
    for (let k = 0; k < 2; k++) {
      const sac = makeSac({ rx: length / 2, rz: 0.06, thickness: 0.01, wave: 0.008, outline: 0.05, seed: random() * 100, detail: 40 })
      const sheet = new THREE.Mesh(sac.geometry, lamellaMat)
      sheet.position.addVectors(pa, pb).multiplyScalar(0.5)
      sheet.position.y = (a.y0 + b.y0) / 2 + (k === 0 ? -0.06 : 0.07)
      sheet.rotation.y = -Math.atan2(pb.z - pa.z, pb.x - pa.x)
      sheet.rotation.z = (random() - 0.5) * 0.2
      lamellae.add(sheet)
    }
  }
  for (let i = 0; i < 4; i++) {
    link(grana[i], grana[i + 1])
    link(grana[i + 5], grana[i + 6])
    link(grana[i], grana[i + 5])
  }
  group.add(lamellae)
  addLabel(labels, group, 'Stroma lamella', new THREE.Vector3(-0.8, -0.12, 0.05))

  // Starch grains: stored sugar
  const starch = tag(new THREE.Group(), 'Starch grain', ['Stored sugar made by photosynthesis', 'Turns blue-black with iodine (school lab test!)'])
  const starchGeo = makeBlob(1, { amount: 0.08, seed: 14, detail: 32 }).geometry
  for (const [x, y, z] of [[-0.3, -0.25, 0.05], [0.7, 0.2, -0.05], [1.2, -0.08, 0.1]]) {
    const grain = new THREE.Mesh(starchGeo, mat(PLANT.starch, { bump: 0.006, mottle: 0.06 }))
    grain.position.set(x, y, z)
    grain.scale.set(0.15, 0.09, 0.11)
    grain.rotation.y = random() * 3
    starch.add(grain)
  }
  group.add(starch)
  addLabel(labels, group, 'Starch grain', new THREE.Vector3(-0.3, -0.42, 0.1))

  // Plastoglobuli (small fat drops), ribosomes and DNA in the stroma (the fluid inside)
  const drops = []
  for (let i = 0; i < 14; i++) {
    const p = randomInBall(random, 1).multiply(new THREE.Vector3(1.25, 0.4, 0.65))
    drops.push({ position: p, scale: 0.6 + random() * 0.6 })
  }
  group.add(
    tag(makeInstances(makeBlob(0.04, { amount: 0.05, seed: 2, detail: 16 }).geometry, mat(PLANT.plastoglobule, { bump: 0 }), drops), 'Plastoglobule', [
      'Small drop of fat',
      'Stores pigments and helps repair the thylakoids',
    ])
  )

  const ribosomes = []
  for (let i = 0; i < 160; i++) {
    const p = randomInBall(random, 1).multiply(new THREE.Vector3(1.35, 0.45, 0.75))
    ribosomes.push({ position: p, rotation: new THREE.Euler(random() * 6, random() * 6, 0) })
  }
  group.add(tag(makeInstances(ribosomeGeometry(0.014), mat(COLORS.ribosome, { bump: 0, mottle: 0.05 }), ribosomes), 'Ribosome', ['Makes proteins for the chloroplast', 'Smaller, like bacterial ribosomes']))
  addLabel(labels, group, 'Stroma (fluid)', new THREE.Vector3(0.2, -0.38, 0.35))

  const cpDna = tag(new THREE.Group(), 'Chloroplast DNA', ['Its own small ring of DNA', 'Clue that chloroplasts were once bacteria'])
  for (const [x, y, z] of [[0.2, -0.2, -0.15], [-0.75, 0.2, 0.1]]) {
    const points = []
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2
      const r = 0.1 * (1 + 0.35 * signedNoise(new THREE.Vector3(Math.cos(a), Math.sin(a), x), 1.5, z * 10))
      points.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, (random() - 0.5) * 0.05))
    }
    const loop = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 70, 0.009, 5, true), mat(PLANT.cpDna, { bump: 0 }))
    loop.position.set(x, y, z)
    loop.rotation.set(random() * 3, random() * 3, 0)
    cpDna.add(loop)
  }
  group.add(cpDna)

  return {
    group,
    labels,
    title: 'Chloroplast',
    pullHint: 'cut it in half to see the grana inside',
    cut: 'front',
    size: size.z,
    spin: 0,
    legend: {
      title: 'Inside a chloroplast',
      ...legendFrom(
        [
          [PLANT.chloroplast, 'Envelope (2 membranes)'], [PLANT.thylakoid, 'Thylakoids → grana'], [PLANT.lamella, 'Stroma lamellae'],
          [PLANT.starch, 'Starch grains'], [PLANT.plastoglobule, 'Plastoglobuli (fat drops)'], [PLANT.cpDna, 'Chloroplast DNA'],
        ],
        'Light reactions happen in the thylakoids; sugar is built in the stroma around them.'
      ),
    },
    setPull() {},
  }
}

// =====================================================================
// 3. CELL WALL: the layers between two neighbouring cells; pull separates the layers
// =====================================================================

// Straight fibres at one angle, filling a square of half size h (each fibre is cut to fit the square)
function fibreLayer(h, angle, spacing, radius, z) {
  const u = new THREE.Vector2(Math.cos(angle), Math.sin(angle))
  const n = new THREE.Vector2(-u.y, u.x)
  const parts = []
  for (let d = -h * 1.45; d <= h * 1.45; d += spacing) {
    const c = n.clone().multiplyScalar(d)
    // Where does the line c + t·u enter and leave the square?
    let t0 = -Infinity
    let t1 = Infinity
    for (const [ci, ui] of [[c.x, u.x], [c.y, u.y]]) {
      if (Math.abs(ui) < 1e-6) {
        if (Math.abs(ci) > h) t0 = Infinity
        continue
      }
      const a = (-h - ci) / ui
      const b = (h - ci) / ui
      t0 = Math.max(t0, Math.min(a, b))
      t1 = Math.min(t1, Math.max(a, b))
    }
    if (t1 - t0 < 0.1) continue
    const g = new THREE.CylinderGeometry(radius, radius, t1 - t0, 6)
    g.deleteAttribute('uv')
    g.rotateZ(angle - Math.PI / 2) // cylinder stands along Y; turn it to the fibre direction
    const mid = c.clone().addScaledVector(u, (t0 + t1) / 2)
    g.translate(mid.x, mid.y, z)
    parts.push(g)
  }
  return parts
}

function buildCellWall() {
  const group = new THREE.Group()
  const labels = []
  const h = 1.15 // half size of the square piece of wall we look at
  const holes = [[-0.55, 0.45], [0.5, 0.6], [0.1, -0.2], [-0.6, -0.65], [0.65, -0.55]] // plasmodesmata positions
  const layers = []

  // One layer: a thin uneven slab + a piece of each plasmodesma channel going through it
  function addLayer(name, details, color, thickness, z, extra, labelText) {
    const layer = tag(new THREE.Group(), name, details)
    const slab = new THREE.Mesh(
      makeBoxy(h, h, thickness / 2, { boxiness: 0.12, amount: thickness * 0.15, freq: 3, seed: z * 10 + 5 }),
      organicMaterial(color, { side: THREE.DoubleSide, bump: 0.008, detail: 8, ...extra })
    )
    layer.add(slab)

    const channelGeo = new THREE.CylinderGeometry(0.06, 0.06, thickness + 0.01, 18, 1, true)
    channelGeo.rotateX(Math.PI / 2)
    const channels = makeInstances(
      channelGeo,
      organicMaterial(PLANT.plasmodesma, { side: THREE.DoubleSide, bump: 0 }),
      holes.map(([x, y]) => ({ position: new THREE.Vector3(x, y, 0) }))
    )
    layer.add(tag(channels, 'Plasmodesma', PLANT_FACTS.plasmodesma))

    layer.position.z = z
    layer.userData.home = z
    group.add(layer)
    layers.push(layer)
    addLabel(labels, layer, labelText, new THREE.Vector3(-h - 0.1, h + 0.12, 0), true)
    return layer
  }

  const membraneFacts = ['Lies just inside the wall', 'Controls what goes in and out of the cell']
  addLayer('Cell membrane (cell 1)', membraneFacts, COLORS.membrane, 0.03, -0.19, { transparent: true, opacity: 0.55, rim: 0.9, depthWrite: false }, 'Membrane, cell 1')

  const wallFacts = ['Primary cell wall', 'Strong cellulose fibres in a jelly of other sugars', 'Fibres cross in many directions, like plywood']
  const wall1 = addLayer('Primary cell wall (cell 1)', wallFacts, PLANT.wallMatrix, 0.14, -0.1, { transparent: true, opacity: 0.4, rim: 0.85, depthWrite: false }, 'Cell wall, cell 1')
  addLayer('Middle lamella', ['Sticky layer that glues neighbouring cells together', 'Made of pectin (what makes jam set!)'], PLANT.lamellaPectin, 0.05, 0, {}, 'Middle lamella (glue)')
  const wall2 = addLayer('Primary cell wall (cell 2)', wallFacts, PLANT.wallMatrix, 0.14, 0.1, { transparent: true, opacity: 0.4, rim: 0.85, depthWrite: false }, 'Cell wall, cell 2')
  addLayer('Cell membrane (cell 2)', membraneFacts, COLORS.membrane, 0.03, 0.19, { transparent: true, opacity: 0.55, rim: 0.9, depthWrite: false }, 'Membrane, cell 2')

  // Cellulose microfibrils inside each wall: 3 criss-crossing layers
  const fibreMat = organicMaterial(PLANT.cellulose, { bump: 0, mottle: 0.05, roughness: 0.35 })
  ;[[wall1, 0], [wall2, Math.PI / 6]].forEach(([wall, turn]) => {
    const parts = [
      ...fibreLayer(h - 0.06, turn, 0.09, 0.014, -0.04),
      ...fibreLayer(h - 0.06, turn + Math.PI / 3, 0.09, 0.014, 0),
      ...fibreLayer(h - 0.06, turn + (2 * Math.PI) / 3, 0.09, 0.014, 0.04),
    ]
    wall.add(
      tag(new THREE.Mesh(mergeGeometries(parts), fibreMat), 'Cellulose microfibrils', [
        'Long chains of glucose packed into fibres',
        'Stronger than steel for their weight',
        'Paper and cotton are made of cellulose',
      ])
    )
  })
  addLabel(labels, group, 'Cellulose fibres', new THREE.Vector3(h + 0.1, 0.2, 0.2), false)
  addLabel(labels, group, 'Plasmodesmata (channels)', new THREE.Vector3(0.65, -0.85, 0.3), false)

  group.rotation.set(0.3, -0.7, 0) // turned so you see the layers from the side

  return {
    group,
    labels,
    title: 'Cell wall',
    pullHint: 'separate the layers of the wall',
    cut: 'none',
    size: 1.4,
    spin: 0,
    legend: {
      title: 'Wall between two plant cells',
      ...legendFrom(
        [
          [COLORS.membrane, 'Cell membranes'], [PLANT.wallMatrix, 'Primary walls'], [PLANT.cellulose, 'Cellulose fibres'],
          [PLANT.lamellaPectin, 'Middle lamella (pectin)'], [PLANT.plasmodesma, 'Plasmodesmata'],
        ],
        'Each cell builds its own wall; the middle lamella glues the two walls together.'
      ),
    },
    setPull(t) {
      for (const layer of layers) layer.position.z = layer.userData.home * (1 + 3.5 * t)
    },
  }
}

export function createPlantCellTopic() {
  return createViewTopic('Plant cell', [buildWholePlantCell, buildChloroplast, buildCellWall])
}
