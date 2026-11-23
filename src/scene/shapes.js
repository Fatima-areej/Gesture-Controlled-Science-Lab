import * as THREE from 'three'

// Helpers to make natural, uneven shapes (cells are never perfect spheres or capsules).
// Everything is made in code from "noise": smooth random hills and valleys.

// ---------- Noise ----------

// A random number 0..1 for each whole-number grid point (always the same for the same point)
function hash(x, y, z) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return h - Math.floor(h)
}

// Value noise: random values on a grid, smoothly blended in between → soft hills, 0..1
export function noise3(x, y, z) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fx = x - ix
  const fy = y - iy
  const fz = z - iz
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const w = fz * fz * (3 - 2 * fz)
  const lerp = (a, b, t) => a + (b - a) * t
  const x00 = lerp(hash(ix, iy, iz), hash(ix + 1, iy, iz), u)
  const x10 = lerp(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), u)
  const x01 = lerp(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), u)
  const x11 = lerp(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), u)
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w)
}

// fBm: big hills + smaller hills + even smaller ones → natural looking, 0..1
export function fbm3(x, y, z, octaves = 4) {
  let sum = 0
  let amp = 0.5
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x, y, z)
    norm += amp
    x = x * 2.03 + 17.1
    y = y * 2.03 + 3.7
    z = z * 2.03 + 9.3
    amp *= 0.5
  }
  return sum / norm
}

// Noise around 0 (−1..1 roughly) for a direction or point
export function signedNoise(v, freq, seed) {
  return (fbm3(v.x * freq + seed, v.y * freq + seed * 1.7, v.z * freq - seed) - 0.5) * 2
}

// Same numbers every time from a seed (so each model always looks the same)
export function seededRandom(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

// ---------- Geometry helpers ----------

// After moving the points of a shape, recompute smooth shading.
// Points that sit at the same place (the "seams" of a sphere) share one direction, so no lines show.
export function smoothNormals(geo) {
  geo.computeVertexNormals()
  const pos = geo.attributes.position
  const nor = geo.attributes.normal
  const sums = new Map()
  const keys = []
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`
    keys.push(key)
    const s = sums.get(key) || [0, 0, 0]
    s[0] += nor.getX(i)
    s[1] += nor.getY(i)
    s[2] += nor.getZ(i)
    sums.set(key, s)
  }
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = sums.get(keys[i])
    const len = Math.hypot(x, y, z) || 1
    nor.setXYZ(i, x / len, y / len, z / len)
  }
  nor.needsUpdate = true
  return geo
}

// Push every point of a shape outwards/inwards along its surface direction by noise
export function roughen(geo, amount, freq, seed) {
  const pos = geo.attributes.position
  const nor = geo.attributes.normal
  const p = new THREE.Vector3()
  const n = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i)
    n.fromBufferAttribute(nor, i)
    p.addScaledVector(n, amount * signedNoise(p, freq, seed))
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  return smoothNormals(geo)
}

// A lumpy ball. radiusAt(direction) tells how far the surface is in that direction,
// so other parts (pores, ribosomes, pumps) can sit exactly on it.
export function makeBlob(radius, { amount = 0.06, freq = 1.4, seed = 0, detail = 96 } = {}) {
  const radiusAt = (dir) => radius * (1 + amount * signedNoise(dir, freq, seed))
  const geo = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.66))
  const pos = geo.attributes.position
  const d = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize()
    const r = radiusAt(d)
    pos.setXYZ(i, d.x * r, d.y * r, d.z * r)
  }
  geo.deleteAttribute('uv')
  return { geometry: smoothNormals(geo), radiusAt }
}

// A rounded box with points spread evenly over it (so it can be roughened), e.g. a plant cell.
// Made from a sphere: each point is pushed towards the corners ("superellipsoid").
//   sx, sy, sz: half sizes;  boxiness: 1 = ball, smaller = more box-like (0.25 is a soft box)
export function makeBoxy(sx, sy, sz, { boxiness = 0.25, amount = 0, freq = 1.5, seed = 0, detail = 128 } = {}) {
  const geo = new THREE.SphereGeometry(1, detail, Math.round(detail / 2))
  const pos = geo.attributes.position
  const shape = (v) => Math.sign(v) * Math.pow(Math.abs(v), boxiness)
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, sx * shape(pos.getX(i)), sy * shape(pos.getY(i)), sz * shape(pos.getZ(i)))
  }
  geo.deleteAttribute('uv')
  smoothNormals(geo)
  if (amount > 0) roughen(geo, amount, freq, seed)
  return geo
}

// A bean / sausage shape lying along X (mitochondria). bend = how much it curves.
export function makeBean(radius, length, { bend = 0.08, amount = 0.05, freq = 2, seed = 0, detail = 48 } = {}) {
  const geo = new THREE.CapsuleGeometry(radius, length, 16, detail)
  const half = length / 2 + radius
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    const s = y / half // −1 at one end, +1 at the other
    pos.setX(i, pos.getX(i) + bend * half * (s * s - 0.5)) // curve like a bean
  }
  geo.deleteAttribute('uv')
  smoothNormals(geo)
  roughen(geo, amount * radius, freq / radius, seed)
  geo.rotateZ(Math.PI / 2) // lie down along X
  return geo
}

// A flattened sac (ER sheet, Golgi cisterna): like a pita bread.
//   rx, rz:    size;  thickness: half thickness in the middle
//   rim:       how much thicker the edge is (Golgi sacs have swollen rims)
//   bowl:      how much the edge droops (curved Golgi dish)
//   wave:      how wavy the whole sheet is;  outline: how uneven the edge is
// pointOn(u, v, side) gives a point on its top (side 1) or bottom (side −1) surface, for u²+v² < 1.
export function makeSac({ rx, rz, thickness, rim = 0, bowl = 0, wave = 0, waveFreq = 2, outline = 0.08, seed = 0, detail = 128 }) {
  function map(x, y, z, out) {
    const angle = Math.atan2(z, x)
    const edge = 1 + outline * signedNoise({ x: Math.cos(angle), y: seed * 0.37, z: Math.sin(angle) }, 1.3, seed)
    const X = x * rx * edge
    const Z = z * rz * edge
    const rr = Math.min(1, Math.hypot(x, z)) // 0 in the middle, 1 at the edge
    const th = thickness * (1 + rim * Math.pow(rr, 6))
    const Y = y * th - bowl * rr * rr + wave * signedNoise({ x: X, y: seed, z: Z }, waveFreq, seed)
    return out.set(X, Y, Z)
  }

  const geo = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.375))
  const pos = geo.attributes.position
  const p = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    map(pos.getX(i), pos.getY(i), pos.getZ(i), p)
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  geo.deleteAttribute('uv')
  smoothNormals(geo)

  const pointOn = (u, v, side) => map(u, side * Math.sqrt(Math.max(0, 1 - u * u - v * v)), v, new THREE.Vector3())
  return { geometry: geo, pointOn }
}

// A hollow microtubule: a tube with lengthwise ridges (its protofilaments). Lies along Y.
export function makeTube(radius, length, { ridges = 13, ridgeAmount = 0.12, segments = 52 } = {}) {
  const geo = new THREE.CylinderGeometry(radius, radius, length, segments, 1, true)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const a = Math.atan2(z, x)
    const k = 1 + ridgeAmount * Math.pow(Math.max(0, Math.cos(ridges * a)), 2)
    pos.setX(i, x * k)
    pos.setZ(i, z * k)
  }
  geo.deleteAttribute('uv')
  return smoothNormals(geo)
}

// Random point inside a ball
export function randomInBall(random, radius) {
  const v = new THREE.Vector3()
  do {
    v.set(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1)
  } while (v.lengthSq() > 1)
  return v.multiplyScalar(radius)
}

// Random direction
export function randomDirection(random) {
  return randomInBall(random, 1).normalize()
}

// Directions spread evenly over a sphere (golden angle spiral)
export function sphereDirections(count) {
  const golden = Math.PI * (3 - Math.sqrt(5))
  const dirs = []
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count
    const ring = Math.sqrt(1 - y * y)
    dirs.push(new THREE.Vector3(Math.cos(golden * i) * ring, y, Math.sin(golden * i) * ring))
  }
  return dirs
}

// Many copies of one small shape in one draw call (fast). Each item: { position, scale?, lookAt?, rotation? }
const dummy = new THREE.Object3D()
export function makeInstances(geometry, material, items) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length)
  items.forEach((item, i) => {
    dummy.position.copy(item.position)
    dummy.rotation.set(0, 0, 0)
    if (item.lookAt) dummy.lookAt(item.lookAt)
    else if (item.rotation) dummy.rotation.copy(item.rotation)
    dummy.scale.setScalar(item.scale ?? 1)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  })
  mesh.instanceMatrix.needsUpdate = true
  mesh.computeBoundingSphere()
  return mesh
}

// A wandering thread (chromatin, cytoskeleton): a random walk that stays inside a ball
export function randomWalkCurve(random, { start, steps, stepLength, limit, squashY = 1 }) {
  const points = [start.clone()]
  const p = start.clone()
  let dir = randomDirection(random)
  for (let i = 0; i < steps; i++) {
    dir.add(randomDirection(random).multiplyScalar(0.9)).normalize()
    p.addScaledVector(dir, stepLength)
    const scaled = new THREE.Vector3(p.x, p.y / squashY, p.z)
    if (scaled.length() > limit) {
      // bounced on the wall: turn back inwards
      p.multiplyScalar((limit / scaled.length()) * 0.95)
      dir.copy(p).negate().normalize()
    }
    points.push(p.clone())
  }
  return new THREE.CatmullRomCurve3(points, false, 'centripetal')
}
