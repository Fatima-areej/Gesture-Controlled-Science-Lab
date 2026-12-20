import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { makeGlowSprite } from '../scene/effects.js'

const EARTH = {
  radius: 2,
  maxOpen: Math.PI / 2,  // fully pulled apart = a 90° slice removed
  spinSpeed: 0.15,       // surface turning speed (radians/second), stops when opened
  texture: '/textures/earth.jpg',
}

// from / to = radius as a fraction of Earth's radius (real values, except the crust).
// labelAngle = where the name sits in the gap. details = shown when you point at it.
const LAYERS = [
  {
    name: 'Inner core', type: 0, from: 0, to: 0.19, labelAngle: 0,
    details: [
      'Depth: 5,150 – 6,371 km (the center)',
      'State: solid metal (huge pressure keeps it solid)',
      'Made of: iron and nickel',
      "Temperature: about 5,400 °C, as hot as the Sun's surface",
    ],
  },
  {
    name: 'Outer core', type: 1, from: 0.19, to: 0.55, labelAngle: 0.5,
    details: [
      'Depth: 2,890 – 5,150 km',
      'State: liquid metal',
      'Made of: iron and nickel',
      'Temperature: about 4,000 – 5,500 °C',
      "Its flowing metal creates Earth's magnetic field",
    ],
  },
  {
    name: 'Mantle', type: 2, from: 0.55, to: 0.92, labelAngle: 0.85,
    details: [
      "Depth: about 35 – 2,890 km (84% of Earth's volume)",
      'State: solid rock that flows very slowly (a few cm per year)',
      'Made of: rock rich in iron and magnesium',
      'Temperature: about 1,000 – 3,700 °C',
      'Its slow flow moves the tectonic plates',
    ],
  },
  {
    name: 'Crust', type: 3, from: 0.92, to: 1, labelAngle: 1.15,
    details: [
      'Depth: 0 – about 35 km (5 km under oceans, up to 70 km under mountains)',
      'State: solid rock',
      'Made of: granite (continents) and basalt (ocean floor)',
      'Drawn about 15× thicker here so you can see it',
    ],
  },
]

// Other rocky worlds, drawn the same way (used by compare mode: "Earth vs Mars").
// type = how a layer is painted: 0 solid core, 1 liquid core, 2 mantle, 3 crust.
// twin = which of Earth's layers it matches (compare mode lights up the twin).
// sizeRatio = real size compared with Earth (for true-size comparisons).
export const BODIES = {
  earth: { title: 'Earth', texture: EARTH.texture, sizeRatio: 1, layers: LAYERS,
    surface: ["Earth's surface", ['71% is covered by ocean', 'Pull apart with two open hands to look inside']] },
  mars: {
    title: 'Mars', texture: '/textures/planets/mars.jpg', sizeRatio: 0.532,
    surface: ["Mars's surface", ['Red because of rusty iron dust', 'Cold desert with the biggest volcano in the solar system']],
    layers: [
      { name: 'Core (all liquid)', twin: 'Outer core', type: 1, from: 0, to: 0.54, labelAngle: 0.3, details: [
        'Radius: about 1,830 km, more than half of Mars',
        'State: liquid metal. No solid inner core has been found',
        'Made of: iron and nickel, with a lot of sulfur',
        'It no longer makes a magnetic field around the whole planet',
      ] },
      { name: 'Mantle', type: 2, from: 0.54, to: 0.95, labelAngle: 0.85, details: [
        'Depth: about 50 – 1,560 km',
        'State: solid rock that hardly moves any more',
        'Mars is small, so it cooled down faster than Earth',
      ] },
      { name: 'Crust', type: 3, from: 0.95, to: 1, labelAngle: 1.15, details: [
        "Depth: 0 – about 50 km (thicker than Earth's)",
        'One single piece: Mars has no moving plates',
        'Drawn thicker here so you can see it',
      ] },
    ],
  },
  moon: {
    title: 'The Moon', texture: '/textures/planets/moon.jpg', sizeRatio: 0.273,
    surface: ["The Moon's surface", ['Grey dust and craters from billions of years of impacts', 'The dark patches are old lava plains']],
    layers: [
      { name: 'Inner core', type: 0, from: 0, to: 0.14, labelAngle: 0, details: [
        'Radius: about 240 km', 'State: solid iron', 'Tiny: about 1% of the Moon',
      ] },
      { name: 'Outer core', type: 1, from: 0.14, to: 0.2, labelAngle: 0.5, details: [
        'About 240 – 330 km from the center', 'State: liquid iron',
      ] },
      { name: 'Mantle', type: 2, from: 0.2, to: 0.95, labelAngle: 0.85, details: [
        'Depth: about 40 – 1,400 km', 'Solid rock: the Moon is almost all mantle',
      ] },
      { name: 'Crust', type: 3, from: 0.95, to: 1, labelAngle: 1.15, details: [
        'Depth: 0 – about 40 km', 'The bright highlands are its oldest rock', 'Drawn thicker here so you can see it',
      ] },
    ],
  },
}

// ---------- Shader: the "living" inside of the Earth (runs on the GPU for every pixel) ----------

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy; // position on the flat cut wall
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  uniform float time;
  uniform float glow;
  uniform float layer;       // 0 inner core, 1 outer core, 2 mantle, 3 crust
  uniform float innerR;      // where this layer starts (fraction of the radius)
  uniform float outerR;      // ...and where it ends
  uniform float earthRadius;
  varying vec2 vPos;

  // Random-looking number for a grid point
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  // Smooth noise: blends the random values of the 4 nearest grid points
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  // Fractal noise: big shapes + smaller details + tiny details (looks natural, like rock or fluid)
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p *= 2.0;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vPos / earthRadius;
    float r = length(p);       // 0 at the center, 1 at the surface
    float a = atan(p.y, p.x);  // angle around the center
    vec3 col;

    if (layer < 0.5) {
      // INNER CORE: white-hot, gently shimmering
      float n = fbm(p * 10.0 + time * 0.3);
      col = mix(vec3(1.0, 0.98, 0.88), vec3(1.0, 0.78, 0.35), r / outerR);
      col *= 0.9 + 0.25 * n + 0.05 * sin(time * 2.0);
    } else if (layer < 1.5) {
      // OUTER CORE: swirling liquid metal (noise inside noise = "domain warping")
      vec2 q = vec2(a * 2.0 + time * 0.12, r * 9.0);
      float n = fbm(q + 1.5 * fbm(q * 1.7 - time * 0.08));
      float depth = (r - innerR) / (outerR - innerR);
      col = mix(vec3(0.8, 0.28, 0.04), vec3(1.0, 0.78, 0.25), n);
      col *= 1.15 - 0.35 * depth; // brighter (hotter) towards the center
    } else if (layer < 2.5) {
      // MANTLE: dark rock with hot plumes slowly rising from the bottom
      float depth = (r - innerR) / (outerR - innerR);
      float plumes = fbm(vec2(a * 4.0, r * 3.0 - time * 0.05));
      float rock = fbm(p * 14.0);
      float heat = clamp((1.0 - depth) * 0.75 + (plumes - 0.5) * 0.9, 0.0, 1.0);
      col = mix(vec3(0.3, 0.08, 0.05), vec3(0.95, 0.35, 0.08), heat);
      col *= 0.8 + 0.35 * rock;
    } else {
      // CRUST: grainy brown-grey rock
      float n = fbm(p * 45.0);
      col = mix(vec3(0.33, 0.26, 0.2), vec3(0.62, 0.52, 0.4), n);
    }

    // Thin darker line where this layer starts, so the boundaries are clear
    if (innerR > 0.0) col *= 0.7 + 0.3 * smoothstep(0.0, 0.012, r - innerR);

    col += glow * 0.18; // brighter while pointed at
    gl_FragColor = vec4(col, 1.0);
  }
`

// ---------- Building the model ----------

// One cut wall: a half-ring for each layer, lying flat in the cut.
// Built on the +x side, then turned into place with rotation.y.
function buildWall(time, layers) {
  const wall = new THREE.Group()
  const R = EARTH.radius

  layers.forEach((layer) => {
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      side: THREE.DoubleSide,
      uniforms: {
        time, // shared by all walls, so they animate together
        glow: { value: 0 },
        layer: { value: layer.type },
        innerR: { value: layer.from },
        outerR: { value: layer.to },
        earthRadius: { value: R },
      },
    })
    const ring = new THREE.Mesh(
      // half ring from -90° to +90° (the +x half), so the straight edge is the Earth's axis
      new THREE.RingGeometry(layer.from * R, layer.to * R, 96, 8, -Math.PI / 2, Math.PI),
      material
    )
    ring.userData.label = layer.name
    ring.userData.details = layer.details
    if (layer.twin) ring.userData.twin = layer.twin
    wall.add(ring)
  })
  return wall
}

// Layer names, floating in the MIDDLE of the open gap (so they never bunch up on a wall)
function buildLabels(layers) {
  const group = new THREE.Group()
  group.rotation.y = -Math.PI / 2 // turn the +x side to face +z = the middle of the slice
  const labels = []
  const R = EARTH.radius

  for (const layer of layers) {
    const div = document.createElement('div')
    div.className = 'model-label'
    div.textContent = layer.name
    const label = new CSS2DObject(div)
    const mid = ((layer.from + layer.to) / 2) * R
    label.position.set(Math.cos(layer.labelAngle) * mid, Math.sin(layer.labelAngle) * mid, 0)
    group.add(label)
    labels.push(label)
  }
  return { group, labels }
}

// id = 'earth' (the topic), or 'mars' / 'moon' (compare mode)
export function createEarthTopic(id = 'earth') {
  const body = BODIES[id]
  const layers = body.layers
  const root = new THREE.Group()
  const R = EARTH.radius
  const time = { value: 0 } // shader clock
  let pull = 0

  // Knife planes. "local" = in the Earth's own space. "world" = moved with the model (the GPU uses these).
  const localPlanes = [new THREE.Plane(), new THREE.Plane()]
  const worldPlanes = [new THREE.Plane(), new THREE.Plane()]

  // Earth surface: a full sphere, but the clipping planes hide the slice
  const surfaceMat = new THREE.MeshStandardMaterial({
    color: 0x2a6fdb, // plain blue until the texture loads
    roughness: 0.9,
    clippingPlanes: worldPlanes,
    clipIntersection: true, // hide only where BOTH planes agree = inside the slice
  })
  new THREE.TextureLoader().load(
    body.texture,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace
      surfaceMat.map = tex
      surfaceMat.color.set(0xffffff)
      surfaceMat.needsUpdate = true
    },
    undefined,
    () => console.warn('Earth texture not found, using plain color')
  )
  const surface = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 48), surfaceMat)
  surface.userData.label = body.surface[0]
  surface.userData.details = body.surface[1]
  surface.userData.twin = "Earth's surface"
  root.add(surface)

  // Two cut walls, one on each side of the slice
  const wallA = buildWall(time, layers)
  const wallB = buildWall(time, layers)
  root.add(wallA, wallB)

  // Layer names in the middle of the gap
  const names = buildLabels(layers)
  root.add(names.group)

  // Inner core as a real 3D glowing ball (sits in the gap when opened)
  const solid = layers[0].type === 0 // a liquid core glows orange instead of white-hot
  const coreBall = new THREE.Mesh(
    new THREE.SphereGeometry(layers[0].to * R, 48, 32),
    new THREE.MeshStandardMaterial({ color: solid ? 0xfff2c0 : 0xffa64d, emissive: solid ? 0xffa030 : 0xd2550f, emissiveIntensity: 1.2, roughness: 0.4 })
  )
  coreBall.userData.label = layers[0].name
  coreBall.userData.details = layers[0].details
  if (layers[0].twin) coreBall.userData.twin = layers[0].twin
  root.add(coreBall)

  // Heat glow around the core
  const coreGlow = makeGlowSprite(0xffa040, 0)
  coreGlow.scale.setScalar(layers[0].to * R * 4)
  root.add(coreGlow)

  function layout(dt) {
    time.value += dt
    const half = (pull * EARTH.maxOpen) / 2 // half of the slice angle

    // Plane normals point INTO the slice, so the slice is on the "clipped" side of both.
    // The slice is centered on +z (facing the camera at the start).
    localPlanes[0].normal.set(Math.cos(half), 0, -Math.sin(half))
    localPlanes[1].normal.set(-Math.cos(half), 0, -Math.sin(half))
    localPlanes[0].constant = 0
    localPlanes[1].constant = 0

    // Move the planes with the model (rotation + zoom), so the cut follows the Earth
    root.updateMatrixWorld()
    worldPlanes.forEach((p, i) => p.copy(localPlanes[i]).applyMatrix4(root.matrixWorld))

    // Turn each wall to its edge of the slice. Rotating by (angle - 90°) points +x at that angle.
    wallA.rotation.y = half - Math.PI / 2
    wallB.rotation.y = -half - Math.PI / 2

    surface.rotation.y += dt * EARTH.spinSpeed * (1 - pull)
    coreGlow.material.opacity = pull * 0.9

    for (const label of names.labels) label.element.style.opacity = Math.min(1, pull * 2)
  }

  layout(0)

  return {
    name: id === 'earth' ? "Earth's layers" : body.title,
    title: body.title,
    sizeRatio: body.sizeRatio,
    root,
    radius: R,
    pullHint: 'cut the Earth open to see its layers',
    subtitle: 'Crust · mantle · outer core · inner core',
    setPullApart(amount) {
      pull = amount
    },
    update(dt) {
      layout(dt)
    },
  }
}
