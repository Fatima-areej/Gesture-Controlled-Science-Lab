import * as THREE from 'three'

// The front-page sculpture: thousands of ink dots, like a stipple drawing in the notebook,
// that morph from one science figure to the next (atom → DNA → molecule → cell → Earth → Saturn).
//
// Graphics used here (good for the report):
//  - All shapes are made by code as point clouds (no models or images)
//  - "Stippling": dots are kept more often on the lit side of each ball, so the drawing has shading
//  - The GPU moves every dot: each frame it blends between two shapes, with a per-dot delay and a
//    swirl on the way, so 9,000 dots cost one draw call
//  - The dots move away from the cursor (finger or mouse): the push is done in screen space

export const HERO_SETTINGS = {
  count: 9000,
  hold: 3.4,   // seconds each figure stays
  morph: 1.9,  // seconds to change into the next one
  dotSize: 2.5,
}

const INK = '#1d3557'
const SOFT = '#457b9d'
const RED = '#e63946'
const TEAL = '#2a9d8f'
const GOLD = '#e9a23b'

const LIGHT = new THREE.Vector3(-0.6, 0.7, 0.55).normalize()
const rand = Math.random

// Collects points (and their colours) for one figure
class Figure {
  constructor(n) {
    this.n = n
    this.pos = new Float32Array(n * 3)
    this.col = new Float32Array(n * 3)
    this.i = 0
    this.c = new THREE.Color()
    this.turn = null // optional final rotation for the whole figure
  }
  add(p, color) {
    if (this.i >= this.n) return
    if (this.turn) p.applyEuler(this.turn)
    p.toArray(this.pos, this.i * 3)
    this.c.set(color).toArray(this.col, this.i * 3)
    this.i++
  }
  share(fraction) {
    return Math.round(this.n * fraction)
  }
  // Rounding can leave a few slots: fill them with copies of random dots
  finish() {
    const made = Math.max(this.i, 1)
    for (; this.i < this.n; this.i++) {
      const j = Math.floor(rand() * made) * 3
      this.pos.copyWithin(this.i * 3, j, j + 3)
      this.col.copyWithin(this.i * 3, j, j + 3)
    }
    return this
  }
}

// ---------- Drawing tools ----------

// Dots on a ball, more of them on the lit side (stipple shading)
function ball(f, count, center, radius, color) {
  const n = new THREE.Vector3()
  for (let made = 0, guard = 0; made < count && guard < count * 30; guard++) {
    n.randomDirection()
    if (rand() > 0.15 + 0.85 * Math.max(n.dot(LIGHT), 0)) continue
    const p = n.clone().multiplyScalar(radius * (0.93 + 0.07 * rand())).add(center)
    f.add(p, typeof color === 'function' ? color(n, p) : color)
    made++
  }
}

// Dots along a straight line (a pen stroke)
function line(f, count, a, b, color, jitter = 0.012) {
  for (let k = 0; k < count; k++) {
    const p = a.clone().lerp(b, rand())
    p.x += (rand() - 0.5) * jitter
    p.y += (rand() - 0.5) * jitter
    p.z += (rand() - 0.5) * jitter
    f.add(p, color)
  }
}

// Dots along a circle (flat, then turned by `turn`)
function circle(f, count, radius, turn, color, from = 0, to = Math.PI * 2, jitter = 0.012) {
  for (let k = 0; k < count; k++) {
    const a = from + (to - from) * rand()
    const p = new THREE.Vector3(Math.cos(a) * radius, (rand() - 0.5) * jitter, Math.sin(a) * radius)
    if (turn) p.applyEuler(turn)
    f.add(p, color)
  }
}

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z)

// ---------- The six figures ----------

function atom(f) {
  // Nucleus: protons (red) and neutrons (blue) packed together
  const nucleons = 16
  for (let k = 0; k < nucleons; k++) {
    const c = new THREE.Vector3().randomDirection().multiplyScalar(0.3 * Math.cbrt(rand()))
    ball(f, f.share(0.26 / nucleons), c, 0.14, k % 2 ? RED : SOFT)
  }
  // Three electron orbits and their electrons
  const orbits = [new THREE.Euler(1.25, 0, 0), new THREE.Euler(1.25, 0, 2.1), new THREE.Euler(1.25, 0, -2.1)]
  orbits.forEach((turn, k) => {
    circle(f, f.share(0.15), 1.45, turn, INK)
    for (const a of [k * 1.3, k * 1.3 + Math.PI]) {
      const c = V(Math.cos(a) * 1.45, 0, Math.sin(a) * 1.45).applyEuler(turn)
      ball(f, f.share(0.045), c, 0.085, TEAL)
    }
  })
  return f.finish()
}

function dna(f) {
  f.turn = new THREE.Euler(0, 0, 0.32)
  const height = 3.5
  const radius = 0.62
  const turns = 2.1
  // Two backbones
  for (const [shift, color] of [[0, INK], [Math.PI, SOFT]]) {
    for (let k = 0; k < f.share(0.26); k++) {
      const t = rand()
      const a = t * turns * Math.PI * 2 + shift
      f.add(V(Math.cos(a) * radius, (t - 0.5) * height, Math.sin(a) * radius).addScalar((rand() - 0.5) * 0.03), color)
    }
  }
  // Base pairs: rungs, each half its own colour (A-T red/gold, G-C teal/blue)
  const rungs = 22
  const pairs = [[RED, GOLD], [GOLD, RED], [TEAL, SOFT], [SOFT, TEAL]]
  for (let k = 0; k < rungs; k++) {
    const t = (k + 0.5) / rungs
    const a = t * turns * Math.PI * 2
    const y = (t - 0.5) * height
    const left = V(Math.cos(a) * radius, y, Math.sin(a) * radius)
    const right = V(-left.x, y, -left.z)
    const mid = left.clone().lerp(right, 0.5)
    const [c1, c2] = pairs[k % 4]
    line(f, f.share(0.24 / rungs), left.clone().lerp(right, 0.08), mid, c1, 0.03)
    line(f, f.share(0.24 / rungs), mid, left.clone().lerp(right, 0.92), c2, 0.03)
  }
  return f.finish()
}

function molecule(f) {
  // Caffeine-like ball-and-stick: a six-ring joined to a five-ring, with side groups
  f.turn = new THREE.Euler(-0.35, 0.25, 0)
  const s = 0.62
  const deg = (d) => (d * Math.PI) / 180
  const hexC = V(-0.5, 0)
  const hex = [0, 1, 2, 3, 4, 5].map((k) => V(hexC.x + s * Math.cos(deg(30 + 60 * k)), hexC.y + s * Math.sin(deg(30 + 60 * k))))
  const apothem = s / (2 * Math.tan(deg(36)))
  const pentC = V(hexC.x + s * Math.cos(deg(30)) + apothem, 0)
  const pr = s / (2 * Math.sin(deg(36)))
  const pent = [72, 0, -72].map((d) => V(pentC.x + pr * Math.cos(deg(d)), pentC.y + pr * Math.sin(deg(d))))
  const out = (p, d, len = s) => V(p.x + len * Math.cos(deg(d)), p.y + len * Math.sin(deg(d)))

  const atoms = [
    [hex[0], INK], [hex[1], INK], [hex[2], SOFT], [hex[3], INK], [hex[4], SOFT], [hex[5], INK],
    [pent[0], SOFT], [pent[1], INK], [pent[2], SOFT],
  ]
  const sides = [
    [hex[1], out(hex[1], 90), RED, true],      // C=O
    [hex[3], out(hex[3], 210), RED, true],     // C=O
    [hex[2], out(hex[2], 150), INK, false],    // methyl
    [hex[4], out(hex[4], 270), INK, false],    // methyl
    [pent[0], out(pent[0], 72), INK, false],   // methyl
  ]
  for (const [, end, color] of sides) atoms.push([end, color])

  const bonds = []
  for (let k = 0; k < 6; k++) bonds.push([hex[k], hex[(k + 1) % 6], false])
  bonds.push([hex[0], pent[0], false], [pent[0], pent[1], true], [pent[1], pent[2], false], [pent[2], hex[5], false])
  for (const [from, to, , double] of sides) bonds.push([from, to, double])

  // Center the drawing and make it a little bigger
  const shift = V(-0.1, 0)
  const scale = 1.25
  const place = (p) => p.clone().add(shift).multiplyScalar(scale)

  for (const [p, color] of atoms) ball(f, f.share(0.6 / atoms.length), place(p), color === RED ? 0.2 : 0.22, color)
  const perBond = f.share(0.4 / (bonds.length + 3))
  for (const [a, b, double] of bonds) {
    const A = place(a)
    const B = place(b)
    if (!double) {
      line(f, perBond, A, B, SOFT, 0.025)
    } else {
      const side = V(-(B.y - A.y), B.x - A.x).normalize().multiplyScalar(0.06)
      line(f, perBond, A.clone().add(side), B.clone().add(side), SOFT, 0.02)
      line(f, perBond, A.clone().sub(side), B.clone().sub(side), SOFT, 0.02)
    }
  }
  return f.finish()
}

function cell(f) {
  f.turn = new THREE.Euler(0.15, -0.5, 0)
  // Wobbly membrane, cut open at the front so you can see inside
  const R = 1.55
  const n = new THREE.Vector3()
  for (let made = 0; made < f.share(0.36); ) {
    n.randomDirection()
    if (n.z > 0.45) continue
    if (rand() > 0.25 + 0.75 * Math.max(n.dot(LIGHT), 0)) continue
    const r = R * (1 + 0.06 * Math.sin(3 * n.x + 1) * Math.cos(2 * n.y) + 0.04 * Math.sin(5 * n.z))
    f.add(n.clone().multiplyScalar(r), TEAL)
    made++
  }
  // The cut edge, drawn firmly
  const rimR = R * Math.sqrt(1 - 0.45 * 0.45)
  for (let k = 0; k < f.share(0.06); k++) {
    const a = rand() * Math.PI * 2
    f.add(V(Math.cos(a) * rimR, Math.sin(a) * rimR, R * 0.45).addScalar((rand() - 0.5) * 0.02), '#21867a')
  }
  // Nucleus and nucleolus
  const nucleus = V(-0.2, 0.15, -0.1)
  ball(f, f.share(0.2), nucleus, 0.52, SOFT)
  ball(f, f.share(0.05), nucleus.clone().add(V(0.12, 0.05, 0.25)), 0.17, RED)
  // Mitochondria: stretched balls
  const spots = [V(0.75, 0.55, 0.1), V(0.7, -0.6, -0.2), V(-0.85, -0.65, 0.2), V(0.2, -0.95, 0.3), V(-0.95, 0.6, -0.3)]
  for (const c of spots) {
    const turn = new THREE.Euler(rand() * 3, rand() * 3, rand() * 3)
    for (let k = 0; k < f.share(0.04); k++) {
      const p = new THREE.Vector3().randomDirection().multiply(V(0.3, 0.12, 0.12)).applyEuler(turn).add(c)
      f.add(p, GOLD)
    }
  }
  // ER: loose arcs around the nucleus
  for (let k = 0; k < 4; k++) {
    circle(f, f.share(0.025), 0.72 + k * 0.08, new THREE.Euler(0.2 * k, 0, 0.3 * k), INK, 0.6 + k, 2.4 + k, 0.03)
  }
  return f.finish()
}

function earth(f) {
  f.turn = new THREE.Euler(0.3, -0.55, 0.2)
  const R = 1.55
  const cut = Math.PI / 4 // a quarter slice is missing at the front
  const inSlice = (p) => Math.abs(Math.atan2(p.x, p.z)) < cut
  // Surface: oceans and land
  const n = new THREE.Vector3()
  for (let made = 0; made < f.share(0.4); ) {
    n.randomDirection()
    if (inSlice(n)) continue
    if (rand() > 0.2 + 0.8 * Math.max(n.dot(LIGHT), 0)) continue
    const land = Math.sin(n.x * 3.1 + 1.3) * Math.cos(n.y * 2.7) + Math.sin(n.z * 3.7) * 0.6 > 0.45
    f.add(n.clone().multiplyScalar(R), land ? TEAL : SOFT)
    made++
  }
  // The two cut faces, coloured by layer
  const layer = (r) => (r < 0.28 ? '#e9c46a' : r < 0.55 ? '#f4a261' : r < 0.92 ? '#e76f51' : '#8d6e63')
  for (const side of [-1, 1]) {
    const a = side * cut
    for (let made = 0; made < f.share(0.2); ) {
      const u = rand() * R
      const v = (rand() * 2 - 1) * R
      if (u * u + v * v > R * R) continue
      f.add(V(Math.sin(a) * u, v, Math.cos(a) * u), layer(Math.hypot(u, v) / R))
      made++
    }
    // Pen lines between the layers
    for (const r of [0.28, 0.55, 0.92]) {
      for (let k = 0; k < f.share(0.02); k++) {
        const t = (rand() - 0.5) * Math.PI
        f.add(V(Math.sin(a) * Math.cos(t) * r * R, Math.sin(t) * r * R, Math.cos(a) * Math.cos(t) * r * R), INK)
      }
    }
  }
  return f.finish()
}

function saturn(f) {
  f.turn = new THREE.Euler(0.42, 0, 0.32)
  ball(f, f.share(0.42), V(0, 0, 0), 0.82, (dir, p) => (Math.sin(p.y * 15) > 0.15 ? '#c9a25f' : '#9c6b3a'))
  // Rings, with the Cassini gap
  const inner = 1.08
  const outer = 1.95
  for (let made = 0; made < f.share(0.52); ) {
    const r = Math.sqrt(rand() * (outer * outer - inner * inner) + inner * inner)
    if (r > 1.52 && r < 1.6) continue
    const a = rand() * Math.PI * 2
    const color = r < 1.3 ? '#b08d57' : r < 1.52 ? '#d6b47a' : '#8a7a62'
    f.add(V(Math.cos(a) * r, (rand() - 0.5) * 0.015, Math.sin(a) * r), color)
    made++
  }
  ball(f, f.share(0.03), V(2.35, 0.1, 0.4), 0.08, INK) // a moon (Titan)
  return f.finish()
}

const FIGURES = [
  [atom, 'fig. 1 · an atom'],
  [dna, 'fig. 2 · DNA, the double helix'],
  [molecule, 'fig. 3 · a caffeine molecule'],
  [cell, 'fig. 4 · an animal cell'],
  [earth, 'fig. 5 · inside the Earth'],
  [saturn, 'fig. 6 · Saturn'],
]

// ---------- Shaders ----------

const VERTEX = /* glsl */ `
  attribute vec3 posB;
  attribute vec3 colorA;
  attribute vec3 colorB;
  attribute float seed;
  attribute float size;
  uniform float uMorph;     // 0 = shape A, 1 = shape B
  uniform float uTime;
  uniform float uSway;      // gentle turn of the figure (radians)
  uniform float uBWorld;    // 1 = shape B is already in world space (the card outlines)
  uniform vec3 uOffset;     // where the figure stands
  uniform float uScale;
  uniform vec2 uCursor;     // cursor in screen space (-1..1)
  uniform float uCursorOn;
  uniform float uAspect;
  uniform float uDot;
  uniform float uPixelRatio;
  uniform float uOpacity;
  uniform float uSwirl;     // how far dots wander on the way
  varying vec3 vColor;
  varying float vAlpha;

  vec3 turnY(vec3 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  }

  void main() {
    // Each dot starts its trip a little later than others (seed), with a smooth start and end
    float t = clamp(uMorph * 1.4 - seed * 0.4, 0.0, 1.0);
    t = t * t * (3.0 - 2.0 * t);

    vec3 a = turnY(position, uSway) * uScale + uOffset;
    vec3 b = uBWorld > 0.5 ? posB : turnY(posB, uSway) * uScale + uOffset;
    vec3 p = mix(a, b, t);

    // Swirl on the way, strongest half-way
    float trip = sin(3.14159 * t);
    p += trip * uSwirl * vec3(sin(seed * 41.0 + uTime * 1.3), cos(seed * 29.0 + uTime * 1.1), sin(seed * 17.0 - uTime));
    // Tiny drift, so the drawing feels alive
    p += 0.01 * vec3(sin(uTime * 1.7 + seed * 50.0), cos(uTime * 1.3 + seed * 70.0), sin(uTime * 1.1 + seed * 90.0));

    vec4 view = modelViewMatrix * vec4(p, 1.0);
    vec4 clip = projectionMatrix * view;

    // Push away from the cursor, on the screen
    vec2 screen = clip.xy / clip.w;
    vec2 d = (screen - uCursor) * vec2(uAspect, 1.0);
    float dist = length(d);
    float push = uCursorOn * 0.13 * exp(-dist * dist / 0.018);
    if (dist > 0.0001) screen += (d / dist) * push * vec2(1.0 / uAspect, 1.0);
    clip.xy = screen * clip.w;
    gl_Position = clip;

    gl_PointSize = size * uDot * uPixelRatio * (5.0 / -view.z);
    vColor = mix(colorA, colorB, t);
    vAlpha = uOpacity * (0.6 + 0.4 * fract(seed * 7.31));
  }
`

const FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.3, d)); // round, soft-edged dot
    #include <colorspace_fragment>
  }
`

// ---------- The sculpture ----------

const easeInOut = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)

export class ParticleHero {
  // onCaption(text) is called when a new figure starts to form
  constructor(onCaption = () => {}) {
    const n = HERO_SETTINGS.count
    this.onCaption = onCaption
    this.figures = FIGURES.map(([build]) => build(new Figure(n)))
    this.captions = FIGURES.map(([, caption]) => caption)
    this.current = 0
    this.timer = 0
    this.morphing = false
    this.flight = null // set when flying to the menu cards

    const seeds = new Float32Array(n)
    const sizes = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      seeds[i] = rand()
      sizes[i] = 0.7 + rand() * 0.6
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.figures[0].pos.slice(), 3))
    geometry.setAttribute('posB', new THREE.BufferAttribute(this.figures[1].pos.slice(), 3))
    geometry.setAttribute('colorA', new THREE.BufferAttribute(this.figures[0].col.slice(), 3))
    geometry.setAttribute('colorB', new THREE.BufferAttribute(this.figures[1].col.slice(), 3))
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1))
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1))
    this.geometry = geometry

    this.uniforms = {
      uMorph: { value: 0 },
      uTime: { value: 0 },
      uSway: { value: 0 },
      uBWorld: { value: 0 },
      uOffset: { value: new THREE.Vector3() },
      uScale: { value: 1 },
      uCursor: { value: new THREE.Vector2(9, 9) },
      uCursorOn: { value: 0 },
      uAspect: { value: 1 },
      uDot: { value: HERO_SETTINGS.dotSize },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uOpacity: { value: 0 },
      uSwirl: { value: 0.38 },
    }
    this.points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
      })
    )
    this.points.frustumCulled = false // the GPU moves the dots, so three.js can't know the real bounds
    this.scene = new THREE.Scene()
    this.scene.add(this.points)
    onCaption(this.captions[0])
  }

  // Where the figure stands: on the right on wide screens, in the middle on narrow ones
  layout(aspect) {
    const u = this.uniforms
    u.uAspect.value = aspect
    const wide = aspect > 1.25
    u.uOffset.value.set(wide ? Math.min(2.1, aspect * 0.95) : 0, wide ? 0.05 : 0.4, 0)
    u.uScale.value = wide ? 1 : 0.75
  }

  // ndc = cursor in screen space (-1..1), or null when there is none
  setCursor(ndc) {
    const u = this.uniforms
    if (ndc) u.uCursor.value.set(ndc.x, ndc.y)
    u.uCursorOn.value += ((ndc ? 1 : 0) - u.uCursorOn.value) * 0.15
  }

  // Load figure `index` as the "B" shape
  setNext(index) {
    const fig = this.figures[index]
    const g = this.geometry
    g.attributes.posB.array.set(fig.pos)
    g.attributes.colorB.array.set(fig.col)
    g.attributes.posB.needsUpdate = true
    g.attributes.colorB.needsUpdate = true
  }

  // The finished "B" shape becomes the new "A" shape
  settle() {
    const g = this.geometry
    g.attributes.position.array.set(g.attributes.posB.array)
    g.attributes.colorA.array.set(g.attributes.colorB.array)
    g.attributes.position.needsUpdate = true
    g.attributes.colorA.needsUpdate = true
    this.uniforms.uMorph.value = 0
  }

  // Fly every dot to the outlines of the menu cards (rects in CSS pixels), then fade out.
  // camera = the camera that will draw them. onDone is called when they are gone.
  flyToRects(rects, camera, onDone) {
    const n = HERO_SETTINGS.count
    const target = this.geometry.attributes.posB.array
    const colors = this.geometry.attributes.colorB.array
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z
    const halfW = halfH * camera.aspect
    const toWorld = (x, y) => [(x / window.innerWidth) * 2 * halfW - halfW, halfH - (y / window.innerHeight) * 2 * halfH]
    const perimeters = rects.map((r) => 2 * (r.width + r.height))
    const total = perimeters.reduce((a, b) => a + b, 0)
    const ink = new THREE.Color(INK)
    let i = 0
    rects.forEach((r, k) => {
      const count = k === rects.length - 1 ? n - i : Math.round((perimeters[k] / total) * n)
      for (let c = 0; c < count && i < n; c++, i++) {
        // a random spot on the card's border
        let d = rand() * perimeters[k]
        let x
        let y
        if (d < r.width) [x, y] = [r.left + d, r.top]
        else if ((d -= r.width) < r.height) [x, y] = [r.right, r.top + d]
        else if ((d -= r.height) < r.width) [x, y] = [r.right - d, r.bottom]
        else [x, y] = [r.left, r.bottom - (d - r.width)]
        const [wx, wy] = toWorld(x + (rand() - 0.5) * 3, y + (rand() - 0.5) * 3)
        target[i * 3] = wx
        target[i * 3 + 1] = wy
        target[i * 3 + 2] = 0
        ink.toArray(colors, i * 3)
      }
    })
    this.geometry.attributes.posB.needsUpdate = true
    this.geometry.attributes.colorB.needsUpdate = true
    this.uniforms.uBWorld.value = 1
    this.uniforms.uSwirl.value = 0.12
    this.uniforms.uMorph.value = 0
    this.flight = { t: 0, onDone }
  }

  update(dt) {
    const u = this.uniforms
    u.uTime.value += dt
    u.uSway.value = 0.55 * Math.sin(u.uTime.value * 0.35)
    u.uOpacity.value = Math.min(1, u.uOpacity.value + dt * 0.8) // fade in at the start

    if (this.flight) {
      const f = this.flight
      f.t += dt
      u.uMorph.value = easeInOut(Math.min(1, f.t / 1.5))
      if (f.t > 1.35) u.uOpacity.value = Math.max(0, 1 - (f.t - 1.35) / 0.6)
      if (f.t > 1.95 && f.onDone) {
        f.onDone()
        f.onDone = null
      }
      return
    }

    this.timer += dt
    if (!this.morphing && this.timer > HERO_SETTINGS.hold) {
      this.morphing = true
      this.timer = 0
      this.setNext((this.current + 1) % this.figures.length)
      this.onCaption(this.captions[(this.current + 1) % this.figures.length])
    }
    if (this.morphing) {
      u.uMorph.value = Math.min(1, this.timer / HERO_SETTINGS.morph)
      if (this.timer >= HERO_SETTINGS.morph) {
        this.current = (this.current + 1) % this.figures.length
        this.settle()
        this.morphing = false
        this.timer = 0
      }
    }
  }

  render(renderer, camera) {
    renderer.render(this.scene, camera)
  }
}
