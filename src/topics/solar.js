import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { makeGlowSprite } from '../scene/effects.js'

// The solar system. ← → flies from the overview to the Sun, then each planet (and our Moon) in order.
// Pull apart = speed up time.
//
// Graphics used here (good for the report):
//  - Scene graph: the Moon's orbit sits inside Earth's, which moves around the Sun
//  - Own lighting shader: the Sun is the only light, so every planet has a day and a night side.
//    Earth's night side shows city lights; thin atmospheres glow at the edges.
//  - Saturn casts its shadow on its rings (a ray-sphere test for every pixel of the rings)
//  - Asteroid belt: 1,400 rocks drawn in ONE draw call (instancing)
//  - "Flights" between bodies: smooth zoom and pan that keeps the destination on screen
//
// Sizes and distances are NOT to scale (real distances would make the planets invisible dots).
// Planet pictures: Solar System Scope (solarsystemscope.com), CC BY 4.0.

const SOLAR = {
  tilt: 0.42,         // the system is seen from a little above its flat plane (radians)
  yearSeconds: 40,    // at normal speed one Earth year takes 40 seconds
  maxSpeedUp: 60,     // fully pulled apart = time runs 60× faster
  focusSize: 1.05,    // a focused body (with its moons/rings) fills this much of the view
  sunSide: 0.5,       // when focused, the planet is turned so the Sun shines from the left-front
  stars: 2600,
  asteroids: 1400,
}

const TEX = '/textures/planets/'

// ---------- The bodies, in the order the arrow keys visit them ----------
// dist = orbit size, radius = drawn size (scene units). period = Earth years per orbit.
// tilt = real axial tilt in degrees. spin = turning speed for the animation (not real).
// focus = how big the view is when flying to it. color = colour in the legend (and before the picture loads).
// short = one-line description for the overview list.
// (compare mode uses the same facts for planet vs planet)
export const BODIES = [
  {
    id: 'sun', name: 'The Sun', kind: 'our star', radius: 0.3, focus: 0.36, spin: 0.04, color: '#ffb347',
    facts: [
      'Diameter: 1.39 million km (109 Earths across)',
      'Surface: about 5,500 °C, core: about 15 million °C',
      'Holds 99.8% of all the mass in the solar system',
      'Its light takes about 8 minutes to reach Earth',
    ],
    fun: 'About 1.3 million Earths would fit inside the Sun.',
  },
  {
    id: 'mercury', short: 'closest to the Sun', name: 'Mercury', kind: 'smallest planet, closest to the Sun', texture: 'mercury.jpg',
    dist: 0.62, radius: 0.03, focus: 0.034, period: 0.241, tilt: 0.03, spin: 0.05, start: 0.4, color: '#9c9690',
    facts: [
      'Diameter: 4,879 km (0.38 × Earth)',
      'Distance from the Sun: 58 million km',
      'Year: 88 Earth days',
      'Day (sunrise to sunrise): 176 Earth days',
      'Temperature: −180 °C to 430 °C',
      'Moons: none',
    ],
    fun: 'With no air to hold heat, its nights are colder than a freezer and its days hotter than an oven.',
  },
  {
    id: 'venus', short: 'the hottest', name: 'Venus', kind: 'the hottest planet', texture: 'venus.jpg',
    dist: 0.84, radius: 0.046, focus: 0.052, period: 0.615, tilt: 177.4, spin: 0.03, start: 2.2, color: '#e3c58f',
    atmosphere: ['#f5deb0', 0.45],
    facts: [
      'Diameter: 12,104 km (0.95 × Earth)',
      'Distance from the Sun: 108 million km',
      'Year: 225 Earth days',
      'Spins backwards: one turn takes 243 Earth days',
      'Temperature: about 465 °C, day and night',
      'Moons: none',
    ],
    fun: 'Thick clouds of carbon dioxide trap the heat, so Venus is even hotter than Mercury.',
  },
  {
    id: 'earth', short: 'our home', name: 'Earth', kind: 'our home', texture: '../earth.jpg',
    dist: 1.08, radius: 0.048, focus: 0.13, period: 1, tilt: 23.4, spin: 0.35, start: 4.1, color: '#4f86c6',
    atmosphere: ['#6fb2ff', 0.6], night: 'earth_night.jpg', clouds: 'earth_clouds.jpg', halo: '#5aa7ff',
    facts: [
      'Diameter: 12,742 km',
      'Distance from the Sun: 150 million km',
      'Year: 365.25 days',
      'Day: 24 hours',
      'Tilt: 23.4°, which gives us the seasons',
      'Moons: 1',
    ],
    fun: 'The only planet known to have life and liquid water on its surface. Press 2 or say "Earth" to look inside it.',
  },
  {
    id: 'moon', name: 'The Moon', kind: "Earth's moon", parent: 'earth', texture: 'moon.jpg',
    dist: 0.1, radius: 0.014, focus: 0.022, moonPeriod: 6, start: 1, color: '#b8b5ae', tidalLock: true,
    facts: [
      'Diameter: 3,474 km (0.27 × Earth)',
      'Distance from Earth: 384,400 km',
      'Goes round Earth every 27.3 days',
      "Gravity: 1/6 of Earth's",
    ],
    fun: 'It turns exactly once for each trip around Earth, so we always see the same side.',
  },
  {
    id: 'mars', short: 'the red planet', name: 'Mars', kind: 'the red planet', texture: 'mars.jpg',
    dist: 1.32, radius: 0.036, focus: 0.042, period: 1.881, tilt: 25.2, spin: 0.34, start: 1.2, color: '#c1573a',
    atmosphere: ['#e8a07a', 0.25],
    facts: [
      'Diameter: 6,779 km (0.53 × Earth)',
      'Distance from the Sun: 228 million km',
      'Year: 687 Earth days',
      'Day: 24 h 37 min',
      'Average temperature: about −63 °C',
      'Moons: 2 (Phobos and Deimos)',
    ],
    fun: 'Its red colour is rust: iron in the soil. The tallest volcano in the solar system, Olympus Mons, is here.',
  },
  {
    id: 'jupiter', short: 'the largest', name: 'Jupiter', kind: 'the largest planet, a gas giant', texture: 'jupiter.jpg',
    dist: 1.78, radius: 0.12, focus: 0.31, period: 11.86, tilt: 3.1, spin: 0.8, start: 3.0, color: '#d5a26c',
    atmosphere: ['#f0d9b0', 0.2],
    facts: [
      'Diameter: 139,820 km (11 × Earth)',
      'Distance from the Sun: 778 million km',
      'Year: 11.9 Earth years',
      'Day: 9 h 56 min (the fastest spin)',
      'Moons: more than 90 known',
      'Made mostly of hydrogen and helium',
    ],
    fun: 'The Great Red Spot is a storm wider than Earth that has lasted for hundreds of years. Galileo found the four big moons in 1610.',
  },
  {
    id: 'saturn', short: 'has big rings', name: 'Saturn', kind: 'the ringed planet', texture: 'saturn.jpg',
    dist: 2.12, radius: 0.1, focus: 0.24, period: 29.46, tilt: 26.7, spin: 0.75, start: 5.2, color: '#e6cf91',
    atmosphere: ['#f2e3b8', 0.2], rings: [0.12, 0.228],
    facts: [
      'Diameter: 116,460 km (9 × Earth)',
      'Distance from the Sun: 1.4 billion km',
      'Year: 29.4 Earth years',
      'Day: 10 h 34 min',
      'Moons: more than 140 known',
      'Rings: ice and rock, mostly less than 1 km thick',
    ],
    fun: 'Saturn is less dense than water: in a big enough bathtub, it would float.',
  },
  {
    id: 'uranus', short: 'rolls on its side', name: 'Uranus', kind: 'the tilted ice giant', texture: 'uranus.jpg',
    dist: 2.42, radius: 0.068, focus: 0.078, period: 84.0, tilt: 97.8, spin: 0.5, start: 0.9, color: '#8fd3dc',
    atmosphere: ['#9fe8ef', 0.45],
    facts: [
      'Diameter: 50,724 km (4 × Earth)',
      'Distance from the Sun: 2.9 billion km',
      'Year: 84 Earth years',
      'Day: 17 h 14 min',
      'Tilt: 98°, so it rolls around the Sun on its side',
      'Moons: about 28 known',
    ],
    fun: 'Because of its tilt, each pole gets about 42 years of sunlight, then 42 years of darkness.',
  },
  {
    id: 'neptune', short: 'the windiest', name: 'Neptune', kind: 'the windiest planet', texture: 'neptune.jpg',
    dist: 2.68, radius: 0.066, focus: 0.076, period: 164.8, tilt: 28.3, spin: 0.5, start: 2.6, color: '#4b6fd8',
    atmosphere: ['#6d8fff', 0.45],
    facts: [
      'Diameter: 49,244 km (3.9 × Earth)',
      'Distance from the Sun: 4.5 billion km',
      'Year: 165 Earth years',
      'Day: 16 h 6 min',
      'Winds up to about 2,000 km/h',
      'Moons: 16 known',
    ],
    fun: 'It was found in 1846 using mathematics: its pull on Uranus showed astronomers where to look.',
  },
]

// Jupiter's four big moons (not separate stops, they show when you visit Jupiter)
const GALILEAN = [
  { name: 'Io', dist: 0.165, radius: 0.012, moonPeriod: 3, start: 0.3, tint: '#e8cf6a',
    details: ["Jupiter's moon, about the size of our Moon", 'The most volcanic place in the solar system'] },
  { name: 'Europa', dist: 0.2, radius: 0.011, moonPeriod: 4.5, start: 2.1, tint: '#efe6d6',
    details: ["Jupiter's moon, a bit smaller than our Moon", 'An ocean of liquid water may lie under its ice'] },
  { name: 'Ganymede', dist: 0.245, radius: 0.016, moonPeriod: 7, start: 4.0, tint: '#b3a593',
    details: ['The largest moon in the solar system', 'Bigger than the planet Mercury'] },
  { name: 'Callisto', dist: 0.29, radius: 0.015, moonPeriod: 11, start: 5.4, tint: '#8a7d6e',
    details: ["Jupiter's moon", 'One of the most cratered surfaces known'] },
]

const BELT = {
  inner: 1.44, outer: 1.6, period: 4.6,
  details: [
    'Millions of rocks between Mars and Jupiter',
    'Leftovers from when the planets formed',
    'All of them together weigh less than our Moon',
  ],
}

// ---------- Shaders ----------

// Shared by planets and moons: position and normal in world space, for lighting from the Sun
const BODY_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPosW = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

// Planet surface, lit only by the Sun
const BODY_FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform bool hasMap;
  uniform vec3 color;        // tint (white for textured planets)
  uniform vec3 sunPos;       // world position of the Sun
  uniform float glow;        // 1 while pointed at
  uniform vec3 atmoColor;
  uniform float atmoStrength;
  uniform sampler2D nightMap;
  uniform bool hasNight;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 L = normalize(sunPos - vPosW);
    vec3 V = normalize(cameraPosition - vPosW);
    float ndl = dot(N, L);

    // Day side: normal diffuse light, with a soft edge (the "terminator") instead of a hard line
    float day = smoothstep(-0.06, 0.2, ndl) * (0.25 + 0.75 * max(ndl, 0.0));
    vec3 base = color;
    if (hasMap) base *= texture2D(map, vUv).rgb;
    vec3 col = base * (0.035 + day * 1.2);

    // Night side: city lights (Earth only), fading in where the Sun has set
    if (hasNight) {
      float night = 1.0 - smoothstep(-0.18, 0.05, ndl);
      col += texture2D(nightMap, vUv).rgb * vec3(1.0, 0.82, 0.55) * night * 1.4;
    }

    // Atmosphere: a thin glowing edge on the sunlit side
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6);
    col += atmoColor * atmoStrength * rim * smoothstep(-0.25, 0.5, ndl);

    col += glow * (0.18 * base + 0.05); // brighter while pointed at
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// Earth's clouds: white where the cloud picture is bright, lit by the Sun
const CLOUD_FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 sunPos;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    float cloud = texture2D(map, vUv).r;
    float ndl = dot(normalize(vNormalW), normalize(sunPos - vPosW));
    float light = 0.03 + smoothstep(-0.05, 0.25, ndl) * 1.1;
    gl_FragColor = vec4(vec3(light), cloud * 0.85);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// Glow around a planet (drawn on the inside of a slightly bigger sphere, added on top)
const HALO_FRAGMENT = /* glsl */ `
  uniform vec3 haloColor;
  uniform vec3 sunPos;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    float edge = pow(max(0.0, 0.72 + dot(N, V)), 3.0); // strongest just outside the planet's edge
    float lit = smoothstep(-0.4, 0.4, dot(-N, normalize(sunPos - vPosW)));
    gl_FragColor = vec4(haloColor * edge * lit * 1.4, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// The Sun: its picture, gently "boiling" with moving noise, darker at the edges (limb darkening)
const SUN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vObj;
  varying vec3 vNormalV;
  void main() {
    vUv = uv;
    vObj = position;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const SUN_FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform bool hasMap;
  uniform float time;
  uniform float glow;
  varying vec2 vUv;
  varying vec3 vObj;
  varying vec3 vNormalV;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.07 + 11.3;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 p = normalize(vObj) * 6.0;
    float n = fbm(p + vec3(0.0, time * 0.08, time * 0.05));
    float n2 = fbm(p * 2.3 - vec3(time * 0.06));
    vec2 uv = vUv + (vec2(n, n2) - 0.5) * 0.012;  // the picture slowly moves and swirls
    vec3 surface = hasMap ? texture2D(map, uv).rgb : vec3(1.0, 0.7, 0.3);
    float limb = pow(max(vNormalV.z, 0.0), 0.5);    // edges are cooler and darker
    vec3 col = surface * (0.75 + 0.7 * n) * mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.92, 0.72), limb);
    col *= 2.2;                                     // brighter than white (tone mapping keeps it nice)
    col += glow * 0.35;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// Saturn's rings: colour and see-through from the ring picture, lit from both sides,
// and dark where Saturn blocks the sunlight (its shadow)
const RING_VERTEX = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vPosW;
  varying vec3 vNormalW;
  void main() {
    vLocal = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPosW = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`
const RING_FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform bool hasMap;
  uniform float inner;
  uniform float outer;
  uniform vec3 sunPos;
  uniform vec3 planetPos;     // Saturn's center (world)
  uniform float planetRadius; // Saturn's radius (world)
  uniform float glow;
  varying vec3 vLocal;
  varying vec3 vPosW;
  varying vec3 vNormalW;

  void main() {
    float t = (length(vLocal.xy) - inner) / (outer - inner); // 0 at the inner edge, 1 at the outer edge
    vec4 ring = hasMap ? texture2D(map, vec2(t, 0.5)) : vec4(0.85, 0.78, 0.6, 0.6);
    vec3 L = normalize(sunPos - vPosW);
    float light = 0.25 + 0.75 * abs(dot(normalize(vNormalW), L));

    // Shadow: does the ray from this point to the Sun pass through Saturn?
    vec3 oc = vPosW - planetPos;
    float b = dot(oc, L);
    float c = dot(oc, oc) - planetRadius * planetRadius;
    float h = b * b - c;
    if (h > 0.0 && -b - sqrt(h) > 0.0) light *= 0.12;

    vec3 col = ring.rgb * light * 1.1 + glow * 0.12;
    gl_FragColor = vec4(col, ring.a * 0.95);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// Asteroids: one shape, drawn 1,400 times with different position/size/turn (instanceMatrix).
// Flat faces come from screen-space derivatives, so the rocks look faceted.
const ROCK_VERTEX = /* glsl */ `
  attribute float shade;
  varying vec3 vPosW;
  varying float vShade;
  void main() {
    vShade = shade;
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vPosW = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`
const ROCK_FRAGMENT = /* glsl */ `
  uniform vec3 sunPos;
  varying vec3 vPosW;
  varying float vShade;
  void main() {
    vec3 N = normalize(cross(dFdx(vPosW), dFdy(vPosW)));
    float light = 0.06 + max(dot(N, normalize(sunPos - vPosW)), 0.0);
    vec3 col = mix(vec3(0.42, 0.38, 0.34), vec3(0.62, 0.55, 0.46), vShade) * light;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// ---------- Building ----------

const loader = new THREE.TextureLoader()

// Load a picture into a shader uniform; until it arrives the plain colour is shown
function loadInto(uniforms, key, file, onLoad) {
  loader.load(
    TEX + file,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      uniforms[key].value = tex
      if (onLoad) onLoad()
    },
    undefined,
    () => console.warn(`Texture ${file} not found, using a plain colour`)
  )
}

function noHit(obj) {
  obj.raycast = () => {} // the pointer looks straight through it
  return obj
}

function nameLabel(text, offset) {
  const div = document.createElement('div')
  div.className = 'model-label space-label'
  div.textContent = text
  const label = new CSS2DObject(div)
  label.position.set(0, offset, 0)
  return label
}

// A planet or moon. Returns the pieces the animation needs.
//   anchor: moves along the orbit (no rotation, so the axis tilt stays fixed in space = seasons)
//   body:   what the pointer finds (has the label and facts)
//   sphere: the surface, which spins
function buildBody(data, sunPos, time) {
  const anchor = new THREE.Group()
  const body = new THREE.Group()
  body.userData.label = data.name
  body.userData.details = data.details || data.facts.slice(0, 4)
  anchor.add(body)

  const tilt = new THREE.Group()
  tilt.rotation.z = THREE.MathUtils.degToRad(data.tilt || 0)
  body.add(tilt)

  const [atmoColor, atmoStrength] = data.atmosphere || ['#000000', 0]
  const uniforms = {
    map: { value: null },
    hasMap: { value: false },
    color: { value: new THREE.Color(data.tint || data.color) },
    sunPos,
    glow: { value: 0 },
    atmoColor: { value: new THREE.Color(atmoColor) },
    atmoStrength: { value: atmoStrength },
    nightMap: { value: null },
    hasNight: { value: false },
  }
  const file = data.texture || (data.tint ? 'moon.jpg' : null) // small moons reuse the Moon's craters
  if (file) {
    loadInto(uniforms, 'map', file, () => {
      uniforms.hasMap.value = true
      if (!data.tint) uniforms.color.value.set(0xffffff)
    })
  }
  if (data.night) loadInto(uniforms, 'nightMap', data.night, () => (uniforms.hasNight.value = true))

  const detail = data.radius > 0.04 ? [64, 48] : [40, 28]
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(data.radius, ...detail),
    new THREE.ShaderMaterial({ vertexShader: BODY_VERTEX, fragmentShader: BODY_FRAGMENT, uniforms })
  )
  tilt.add(sphere)

  // Earth's clouds turn a little faster than the ground
  let clouds = null
  if (data.clouds) {
    const cloudUniforms = { map: { value: null }, sunPos }
    clouds = noHit(new THREE.Mesh(
      new THREE.SphereGeometry(data.radius * 1.012, 64, 48),
      new THREE.ShaderMaterial({
        vertexShader: BODY_VERTEX, fragmentShader: CLOUD_FRAGMENT, uniforms: cloudUniforms,
        transparent: true, depthWrite: false,
      })
    ))
    clouds.visible = false
    loadInto(cloudUniforms, 'map', data.clouds, () => (clouds.visible = true))
    tilt.add(clouds)
  }

  if (data.halo) {
    body.add(noHit(new THREE.Mesh(
      new THREE.SphereGeometry(data.radius * 1.09, 48, 32),
      new THREE.ShaderMaterial({
        vertexShader: BODY_VERTEX, fragmentShader: HALO_FRAGMENT,
        uniforms: { haloColor: { value: new THREE.Color(data.halo) }, sunPos },
        side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      })
    )))
  }

  // Invisible, bigger ball around small bodies: easy to point at (a bigger target is faster to hit)
  const isMoon = data.parent || data.tint
  const hit = new THREE.Mesh(
    new THREE.SphereGeometry(Math.max(data.radius * (isMoon ? 1.8 : 1.35), isMoon ? 0.028 : 0.09), 16, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  )
  body.add(hit)

  return { data, anchor, body, sphere, clouds, uniforms, angle: data.start || 0 }
}

function buildSun(sunPos, time) {
  const data = BODIES[0]
  const anchor = new THREE.Group()
  const body = new THREE.Group()
  body.userData.label = data.name
  body.userData.details = data.facts
  anchor.add(body)

  const uniforms = { map: { value: null }, hasMap: { value: false }, time, glow: { value: 0 } }
  loadInto(uniforms, 'map', 'sun.jpg', () => (uniforms.hasMap.value = true))
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(data.radius, 64, 48),
    new THREE.ShaderMaterial({ vertexShader: SUN_VERTEX, fragmentShader: SUN_FRAGMENT, uniforms })
  )
  body.add(sphere)

  // Soft light around the Sun: a bright inner glow and a wide faint one
  const inner = makeGlowSprite(0xffc070, 0.9)
  inner.scale.setScalar(data.radius * 3.4)
  const outer = makeGlowSprite(0xff8a30, 0.35)
  outer.scale.setScalar(data.radius * 8)
  anchor.add(inner, outer)

  return { data, anchor, body, sphere, uniforms, angle: 0, glows: [inner, outer] }
}

function buildRings(planet, sunPos) {
  const [inner, outer] = planet.data.rings
  const uniforms = {
    map: { value: null },
    hasMap: { value: false },
    inner: { value: inner },
    outer: { value: outer },
    sunPos,
    planetPos: { value: new THREE.Vector3() },
    planetRadius: { value: planet.data.radius },
    glow: { value: 0 },
  }
  loadInto(uniforms, 'map', 'saturn_ring.png', () => (uniforms.hasMap.value = true))
  const rings = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 160, 1),
    new THREE.ShaderMaterial({
      vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT, uniforms,
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
    })
  )
  rings.rotation.x = -Math.PI / 2 // flat around the equator
  rings.userData.label = "Saturn's rings"
  rings.userData.details = [
    'Billions of pieces of ice and rock',
    'About 280,000 km across, but mostly less than 1 km thick',
    'See the shadow Saturn casts on them',
  ]
  planet.sphere.parent.add(rings) // in the tilted group: rings tilt with Saturn but don't spin
  return uniforms
}

function orbitLine(radius, opacity) {
  const points = []
  for (let i = 0; i <= 256; i++) {
    const a = (i / 256) * Math.PI * 2
    points.push(new THREE.Vector3(Math.cos(a) * radius, 0, -Math.sin(a) * radius))
  }
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: 0x9db4e0, transparent: true, opacity, depthWrite: false })
  )
  return noHit(line)
}

// Stars all around, more of them along a band (the Milky Way). Two sizes for depth.
function buildStars() {
  const group = new THREE.Group()
  for (const [count, size, opacity] of [[SOLAR.stars, 1.4, 0.75], [Math.round(SOLAR.stars / 8), 2.6, 0.95]]) {
    const positions = []
    const colors = []
    const color = new THREE.Color()
    for (let i = 0; i < count; i++) {
      let v
      if (Math.random() < 0.35) {
        // in the band: random direction squeezed towards a tilted circle
        const a = Math.random() * Math.PI * 2
        const off = (Math.random() + Math.random() + Math.random() - 1.5) * 0.18
        v = new THREE.Vector3(Math.cos(a), off, Math.sin(a)).normalize()
        v.applyAxisAngle(new THREE.Vector3(1, 0, 0.4).normalize(), 1.0)
      } else {
        v = new THREE.Vector3().randomDirection()
      }
      positions.push(...v.multiplyScalar(30).toArray())
      const warm = Math.random()
      color.setRGB(0.85 + 0.15 * warm, 0.88 + 0.08 * Math.random(), 1.0 - 0.2 * warm)
      colors.push(color.r, color.g, color.b)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    group.add(noHit(new THREE.Points(geometry, new THREE.PointsMaterial({
      size, sizeAttenuation: false, vertexColors: true, transparent: true, opacity, depthWrite: false,
    }))))
  }
  return group
}

function buildBelt(sunPos) {
  const geometry = new THREE.IcosahedronGeometry(1, 0)
  const shades = new Float32Array(SOLAR.asteroids)
  const rocks = new THREE.InstancedMesh(
    geometry,
    new THREE.ShaderMaterial({ vertexShader: ROCK_VERTEX, fragmentShader: ROCK_FRAGMENT, uniforms: { sunPos } }),
    SOLAR.asteroids
  )
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const e = new THREE.Euler()
  for (let i = 0; i < SOLAR.asteroids; i++) {
    const a = Math.random() * Math.PI * 2
    const r = BELT.inner + (BELT.outer - BELT.inner) * (Math.random() + Math.random()) / 2 // thicker in the middle
    p.set(Math.cos(a) * r, (Math.random() - 0.5) * 0.04, -Math.sin(a) * r)
    const size = 0.0022 + Math.random() ** 3 * 0.005
    s.set(size * (0.7 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.5), size)
    q.setFromEuler(e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6))
    rocks.setMatrixAt(i, m.compose(p, q, s))
    shades[i] = Math.random()
  }
  geometry.setAttribute('shade', new THREE.InstancedBufferAttribute(shades, 1))
  noHit(rocks)

  // Invisible flat ring over the belt, so pointing anywhere in it shows what it is
  const hit = new THREE.Mesh(
    new THREE.RingGeometry(BELT.inner, BELT.outer, 96, 1),
    new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
  )
  hit.rotation.x = -Math.PI / 2
  hit.userData.label = 'Asteroid belt'
  hit.userData.details = BELT.details

  const belt = new THREE.Group()
  belt.add(rocks, hit)
  return belt
}

// ---------- Camera flights ----------

const easeInOut = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)
const shortestTurn = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export function createSolarTopic() {
  const root = new THREE.Group()  // turned and zoomed by the user
  const tilted = new THREE.Group() // seen from a little above
  tilted.rotation.x = SOLAR.tilt
  const holder = new THREE.Group() // moves and scales to "fly" to a body
  const system = new THREE.Group() // the Sun at the center, everything in its own units
  root.add(buildStars(), tilted)
  tilted.add(holder)
  holder.add(system)

  const time = { value: 0 }
  const sunPos = { value: new THREE.Vector3() } // shared by every lit material
  let pull = 0
  let years = 0      // simulated Earth years since the start
  let moonClock = 0  // moons use their own (slower-growing) clock, or they would blur
  let index = 0      // 0 = overview, then BODIES[index - 1]

  // Sun and planets
  const sun = buildSun(sunPos, time)
  system.add(sun.anchor)
  const bodies = [sun]
  const byId = { sun }
  const orbits = {}
  for (const data of BODIES.slice(1)) {
    const b = buildBody(data, sunPos, time)
    bodies.push(b)
    byId[data.id] = b
    if (data.parent) {
      const parent = byId[data.parent]
      parent.anchor.add(b.anchor)
      parent.anchor.add(orbitLine(data.dist, 0.14))
      b.parent = parent
    } else {
      system.add(b.anchor)
      orbits[data.id] = orbitLine(data.dist, 0.2)
      system.add(orbits[data.id])
    }
    b.label = nameLabel(data.name.replace('The ', ''), data.radius + 0.045)
    b.anchor.add(b.label)
  }

  // Jupiter's moons
  const jupiter = byId.jupiter
  const galilean = GALILEAN.map((data) => {
    const moon = buildBody(data, sunPos, time)
    moon.parent = jupiter
    moon.label = nameLabel(data.name, data.radius + 0.03)
    moon.anchor.add(moon.label)
    jupiter.anchor.add(moon.anchor, orbitLine(data.dist, 0.1))
    return moon
  })
  const moons = [byId.moon, ...galilean]

  // The camera, picked up when the Sun is first drawn (to hide bodies that pass right in front of it)
  let camera = null
  sun.sphere.onBeforeRender = (renderer, scene, cam) => (camera = cam)
  const worldPos = new THREE.Vector3()

  const ringUniforms = buildRings(byId.saturn, sunPos)
  const belt = buildBelt(sunPos)
  system.add(belt)

  // ----- Where is everything? (in the system's own space) -----
  const tmp = new THREE.Vector3()
  const Y_AXIS = new THREE.Vector3(0, 1, 0)

  function positionOf(b, out) {
    out.set(0, 0, 0)
    for (let obj = b.anchor; obj && obj !== system; obj = obj.parent) out.add(obj.position)
    return out
  }

  // The view for each stop: c = point in the middle, s = scale, yaw = turn of the system
  const view = { c: new THREE.Vector3(), s: 1, yaw: 0 }
  const target = { c: new THREE.Vector3(), s: 1, yaw: 0 }
  let flight = null

  function targetView() {
    if (index === 0) {
      target.c.set(0, 0, 0)
      target.s = 1
      target.yaw = 0
      return target
    }
    const b = bodies[index - 1]
    positionOf(b, target.c)
    target.s = SOLAR.focusSize / b.data.focus
    // Turn the system so the Sun lights the body from the left-front (we see its day side).
    // A moon uses its planet's position around the Sun.
    const planet = b.parent || b
    target.yaw = planet === sun ? view.yaw : SOLAR.sunSide - planet.angle
    return target
  }

  function startFlight() {
    flight = { from: { c: view.c.clone(), s: view.s, yaw: view.yaw }, t: 0 }
    const to = targetView()
    const zoomChange = Math.abs(Math.log(to.s / view.s))
    flight.duration = 1.3 + 0.25 * Math.min(4, zoomChange + (to.c.distanceTo(view.c) > 0.3 ? 1 : 0))
  }

  // Smooth flight: zoom in "log" steps (each step feels the same), pull back in the middle
  // when two zoomed-in bodies are far apart (so you see where you are going),
  // and pan in a way that keeps the destination (or, zooming out, the start) on screen.
  function updateView(dt) {
    const to = targetView()
    if (!flight) {
      view.c.copy(to.c)
      view.s = to.s
      view.yaw = to.yaw
      return
    }
    flight.t += dt
    const u = easeInOut(Math.min(1, flight.t / flight.duration))
    const from = flight.from
    const logFrom = Math.log(from.s)
    const logTo = Math.log(to.s)
    const both = 1.6 / Math.max(from.c.distanceTo(to.c), 1e-6) // scale at which both ends fit on screen
    const pullBack = Math.max(0, Math.min(logFrom, logTo) - Math.log(both))
    view.s = Math.exp(logFrom + (logTo - logFrom) * u - pullBack * 4 * u * (1 - u))

    let w = u
    if (pullBack === 0 && Math.abs(logTo - logFrom) > 0.05) {
      w = (1 / view.s - 1 / from.s) / (1 / to.s - 1 / from.s)
    }
    view.c.lerpVectors(from.c, to.c, THREE.MathUtils.clamp(w, 0, 1))
    view.yaw = from.yaw + shortestTurn(to.yaw - from.yaw) * u
    if (flight.t >= flight.duration) flight = null
  }

  function applyView() {
    holder.rotation.y = view.yaw
    holder.scale.setScalar(view.s)
    tmp.copy(view.c).applyAxisAngle(Y_AXIS, view.yaw).multiplyScalar(-view.s)
    holder.position.copy(tmp)
  }

  // ----- Every frame -----
  function animate(dt) {
    time.value += dt
    const speed = Math.pow(SOLAR.maxSpeedUp, pull)
    years += (dt * speed) / SOLAR.yearSeconds
    moonClock += dt * Math.sqrt(speed)
    const spinSpeed = Math.pow(speed, 0.35)

    // Planets around the Sun (real ratios between their years)
    for (const b of bodies) {
      const d = b.data
      if (d.period) {
        b.angle = d.start + (years / d.period) * Math.PI * 2
        b.anchor.position.set(Math.cos(b.angle) * d.dist, 0, -Math.sin(b.angle) * d.dist)
      }
      b.sphere.rotation.y += dt * (d.spin || 0) * spinSpeed
    }
    if (byId.earth.clouds) byId.earth.clouds.rotation.y += dt * 0.02 * spinSpeed

    // Moons around their planets. Ours always shows Earth the same face.
    for (const m of moons) {
      const d = m.data
      m.angle = d.start + (moonClock / d.moonPeriod) * Math.PI * 2
      m.anchor.position.set(Math.cos(m.angle) * d.dist, 0, -Math.sin(m.angle) * d.dist)
      if (d.tidalLock) m.sphere.rotation.y = m.angle + Math.PI
      else m.sphere.rotation.y += dt * 0.1
    }
    belt.rotation.y = (years / BELT.period) * Math.PI * 2

    // Sun: glows breathe a little
    sun.glows[1].material.opacity = 0.32 + 0.05 * Math.sin(time.value * 0.8)

    updateView(dt)
    applyView()

    // World positions for the lighting (after moving everything)
    root.updateMatrixWorld(true)
    sun.anchor.getWorldPosition(sunPos.value)
    byId.saturn.sphere.getWorldPosition(ringUniforms.planetPos.value)
    ringUniforms.planetRadius.value = byId.saturn.data.radius * byId.saturn.sphere.getWorldScale(tmp).x

    const current = index > 0 ? bodies[index - 1] : null
    const currentPlanet = current && (current.parent || current)

    // Names: planets only in the overview, moons only while visiting their planet
    const zoomed = THREE.MathUtils.clamp(Math.log(view.s) / Math.log(3), 0, 1)
    for (const b of [...bodies.slice(1), ...galilean]) {
      const opacity = b.parent ? (b.parent === currentPlanet ? zoomed : 0) : 1 - zoomed
      b.label.element.style.opacity = opacity
      b.label.element.style.visibility = opacity < 0.03 ? 'hidden' : ''
    }

    // The orbit of the body you are visiting is drawn stronger
    for (const [id, line] of Object.entries(orbits)) {
      line.material.opacity = currentPlanet && currentPlanet.data.id === id ? 0.55 : 0.2
    }

    // A planet that passes right in front of the camera would fill the view as a blur: hide it
    if (camera) {
      for (const b of bodies.slice(1)) {
        if (b.parent) continue // moons go with their planet
        b.anchor.getWorldPosition(worldPos)
        b.anchor.visible = b === currentPlanet || worldPos.distanceTo(camera.position) > 1.6
      }
    }
  }

  function show(i) {
    index = (i + BODIES.length + 1) % (BODIES.length + 1)
    startFlight()
  }

  animate(0)

  return {
    name: 'Solar system',
    root,
    radius: 2.7,
    theme: 'space', // dark page while this topic is open
    pullHint: 'speed up time: watch the years fly by',
    get subtitle() {
      const total = BODIES.length + 1
      if (index === 0) return `Overview · the Sun and 8 planets · 1 of ${total}`
      const d = BODIES[index - 1]
      return `${d.name} · ${d.kind} · ${index + 1} of ${total}`
    },
    get legend() {
      const speed = Math.pow(SOLAR.maxSpeedUp, pull)
      const seconds = SOLAR.yearSeconds / speed
      const yearText = seconds >= 10 ? Math.round(seconds) : seconds.toFixed(1)
      if (index === 0) {
        return {
          title: 'Planets from the Sun',
          items: BODIES.filter((d) => d.period).map((d) => ({ color: d.color, text: `${d.name} · ${d.short}` })),
          note: `1 Earth year = ${yearText} s here. Sizes and distances are not to scale.`,
        }
      }
      const d = BODIES[index - 1]
      return { title: d.name, items: d.facts.map((text) => ({ text })), note: d.fun }
    },
    next() {
      show(index + 1)
    },
    previous() {
      show(index - 1)
    },
    setPullApart(amount) {
      pull = amount
    },
    update(dt) {
      animate(dt)
    },
  }
}
