import { LandmarkSmoother, GestureStabilizer } from '../tracking/smoothing.js'

// Landmark numbers (see the hand diagram)
const WRIST = 0
const THUMB = { base: 2, joint: 3, tip: 4 }
const FINGERS = [
  { name: 'index', base: 5, joint: 6, tip: 8 },
  { name: 'middle', base: 9, joint: 10, tip: 12 },
  { name: 'ring', base: 13, joint: 14, tip: 16 },
  { name: 'pinky', base: 17, joint: 18, tip: 20 },
]

// Tuning values. Distances are relative to hand size,
// so they work whether the hand is near or far from the camera.
export const GESTURE_SETTINGS = {
  straightRatio: 1.15,      // finger straight if tip is 15% farther from wrist than its middle joint
  thumbStraightRatio: 1.2,  // thumb straight if its tip is far from the pinky base
  pinchDistance: 0.25,      // 2D gap must get this small to START a pinch
  pinchRelease: 0.4,        // ...and this big to END it (stops flickering)
  pinchDepthLimit: 0.8,     // safety: if 3D says fingers are clearly far apart in depth, it's not a pinch
  fistDistance: 0.75,       // fist if every fingertip is this close to the palm center
  duplicateDistance: 0.05,  // two "hands" closer than this on screen are the same hand
  holdFrames: 4,            // frames a gesture must be held before it counts
  smoothing: 0.5,           // 0 = raw, higher = smoother but slower
}

// Distance in 3D (used with world points, in meters)
function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

// Distance on the flat camera image. x is stretched by the aspect ratio
// because screen points go 0–1 in both directions but the image is wider than tall.
function dist2D(a, b, aspect) {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y)
}

// Middle of the palm = average of wrist and the 4 knuckles
function palmCenter(p) {
  const ids = [0, 5, 9, 13, 17]
  const c = { x: 0, y: 0, z: 0 }
  for (const i of ids) {
    c.x += p[i].x
    c.y += p[i].y
    c.z += p[i].z
  }
  c.x /= ids.length
  c.y /= ids.length
  c.z /= ids.length
  return c
}

// Looks at ONE hand and decides which gesture it is.
// p = 3D world points, screen = 2D image points, wasPinching = pinching last frame?
export function detectGesture(p, screen, aspect, wasPinching = false) {
  const s = GESTURE_SETTINGS
  const handSize = dist(p[WRIST], p[9])
  const palm = palmCenter(p)

  const [index, middle, ring, pinky] = FINGERS.map(
    (f) => dist(p[f.tip], p[WRIST]) > dist(p[f.joint], p[WRIST]) * s.straightRatio
  )
  const thumb = dist(p[THUMB.tip], p[17]) > dist(p[THUMB.base], p[17]) * s.thumbStraightRatio
  const tipsNearPalm = FINGERS.every((f) => dist(p[f.tip], palm) < handSize * s.fistDistance)

  // Measurements (1.0 = one hand size)
  const measures = {
    gap3D: dist(p[THUMB.tip], p[8]) / handSize,
    gap2D: dist2D(screen[THUMB.tip], screen[8], aspect) / dist2D(screen[WRIST], screen[9], aspect),
    indexToPalm: dist(p[8], palm) / handSize,
  }

  const pinchLimit = wasPinching ? s.pinchRelease : s.pinchDistance

  let gesture = 'none'
  if (tipsNearPalm) gesture = 'fist'
  else if (measures.gap2D < pinchLimit && measures.gap3D < s.pinchDepthLimit) gesture = 'pinch'
  else if (index && middle && ring && pinky) gesture = 'open' // thumb not required: it's often bent
  else if (index && !middle && !ring && !pinky) gesture = 'point'
  else if (index && middle && !ring && !pinky) gesture = 'peace' // V sign: frees the model in a quiz

  return { gesture, measures }
}

// Turns MediaPipe results into clean hand data:
// smoothed points + stable gesture for each hand (Left / Right)
export class HandReader {
  constructor() {
    this.state = {} // memory for each hand side
  }

  // aspect = video width / height
  read(results, aspect) {
    const hands = []
    const seen = new Set()
    const accepted = [] // raw points of hands we already took this frame

    for (let i = 0; i < results.landmarks.length; i++) {
      const raw = results.landmarks[i]

      // MediaPipe sometimes finds the SAME hand twice. Skip the copy.
      const isDuplicate = accepted.some(
        (other) => dist2D(other[9], raw[9], aspect) < GESTURE_SETTINGS.duplicateDistance
      )
      if (isDuplicate) continue
      accepted.push(raw)

      // MediaPipe assumes a mirrored image. Our video is not mirrored
      // (only the CSS is), so its Left/Right labels are swapped. Fix that:
      const label = results.handedness[i][0].categoryName
      let side = label === 'Left' ? 'Right' : 'Left'
      if (seen.has(side)) side = side === 'Left' ? 'Right' : 'Left'
      seen.add(side)

      const st = this.getState(side)
      st.missing = 0
      const points = st.screenSmoother.smooth(raw)
      const world = st.worldSmoother.smooth(results.worldLandmarks[i])

      const result = detectGesture(world, points, aspect, st.lastRaw === 'pinch')
      st.lastRaw = result.gesture
      const gesture = st.stabilizer.update(result.gesture)

      hands.push({ side, points, world, gesture, measures: result.measures })
    }

    // If a hand is gone for a few frames, forget it so it starts fresh next time
    for (const side of Object.keys(this.state)) {
      if (!seen.has(side) && ++this.state[side].missing > 5) delete this.state[side]
    }

    hands.sort((a, b) => a.side.localeCompare(b.side)) // Left first
    return hands
  }

  getState(side) {
    if (!this.state[side]) {
      this.state[side] = {
        screenSmoother: new LandmarkSmoother(GESTURE_SETTINGS.smoothing),
        worldSmoother: new LandmarkSmoother(GESTURE_SETTINGS.smoothing),
        stabilizer: new GestureStabilizer(GESTURE_SETTINGS.holdFrames),
        missing: 0,
        lastRaw: 'none',
      }
    }
    return this.state[side]
  }
}
