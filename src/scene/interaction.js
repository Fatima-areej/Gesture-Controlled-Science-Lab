import * as THREE from 'three'

const AXIS_X = new THREE.Vector3(1, 0, 0)
const AXIS_Y = new THREE.Vector3(0, 1, 0)
const AXIS_Z = new THREE.Vector3(0, 0, 1)

export const INTERACTION_SETTINGS = {
  rotateSpeed: 4,          // how much the model turns when the hand moves (bigger = faster)
  twistSpeed: 1.0,         // 1 = model rolls exactly as much as the wrist
  twistDeadZone: 0.01,     // ignore tiny wrist turns (radians), so moving doesn't cause rolling
  maxSpin: 0.3,            // safety limit per frame, stops crazy jumps
  inertia: 0.92,           // after release, spin slows down by this each frame (0 = stops at once)
  minZoom: 0.3,            // smallest size (30%)
  maxZoom: 3,              // biggest size (300%)
  zoomSmoothing: 0.3,      // how fast the size follows the hands (1 = instantly)
  pullClosedDistance: 0.3, // hands this close (or closer) = fully closed
  pullOpenDistance: 0.8,   // hands this far apart (or more) = fully open
  pullGraceFrames: 8,      // frames a hand may be "not open" before pull-apart ends
  pullCatchUp: 3,          // soft takeover: how fast it switches from "continue" to "direct" as hands move
  pullSmoothing: 0.2,      // how fast the pull-apart follows the hands
  highlightGrow: 1.08,     // model grows 8% while held, as feedback
}

// Keeps an angle between -π and +π (so going from 179° to -179° counts as 2°, not 358°)
function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

// Reads where the hand is and how it is turned, in the user's (mirrored) view.
// Uses the middle knuckle (point 9): it stays steady while the fingers pinch.
function readHand(points, aspect) {
  const wrist = points[0]
  const knuckle = points[9]
  const x = (1 - knuckle.x) * aspect // mirror x so "right" means the user's right
  const y = knuckle.y
  const angle = Math.atan2(-(knuckle.y - wrist.y), -(knuckle.x - wrist.x) * aspect)
  return { x, y, angle }
}

// Distance between two hands on the camera image
function handDistance(a, b, aspect) {
  const p = a.points[9]
  const q = b.points[9]
  return Math.hypot((p.x - q.x) * aspect, p.y - q.y)
}

// Hand distance → pull amount: close = 0 (closed), wide = 1 (open)
function directPull(distance) {
  const s = INTERACTION_SETTINGS
  return clamp((distance - s.pullClosedDistance) / (s.pullOpenDistance - s.pullClosedDistance), 0, 1)
}

// Turns gestures into actions on a 3D object.
// mode: 'idle', 'grab' (one hand spins), 'zoom' (two pinches), 'pull' (two open palms)
export class Interaction {
  constructor(target) {
    this.mode = 'idle'
    this.grabSide = null
    this.last = null
    this.spin = { x: 0, y: 0, z: 0 }
    this.zoom = 1
    this.targetZoom = 1
    this.zoomStart = null
    this.pull = 0           // 0 = closed, 1 = fully pulled apart (topics read this)
    this.targetPull = 0
    this.pullOffset = 0     // soft takeover: difference between "where the model is" and "where the hands say"
    this.lastPullDistance = 0
    this.pullPaused = false // true while a hand is not clearly open (model is frozen)
    this.lostFrames = 0     // frames the pull has been missing an open hand
    this.highlighted = false // true while held: the model grows a little as feedback
    this.target = target
  }

  // Call on every new camera frame
  update(hands, aspect) {
    const s = INTERACTION_SETTINGS
    const pinching = hands.filter((h) => h.gesture === 'pinch')
    const open = hands.filter((h) => h.gesture === 'open')

    // 1. Two hands pinching → zoom
    if (pinching.length >= 2) {
      const distance = handDistance(pinching[0], pinching[1], aspect)
      if (this.mode !== 'zoom') this.startZoom(distance)
      this.zoomTo(distance)
    } else if (this.mode === 'zoom') {
      this.stop()
    }

    // 2. Two open palms → pull apart.
    // STRICT: it only moves while BOTH hands are clearly open (fingers straight).
    // If a hand is not clearly open, the model freezes. Pinch or fist ends it.
    if (this.mode === 'pull') {
      const ended = hands.some((h) => h.gesture === 'pinch' || h.gesture === 'fist')
      if (open.length >= 2) {
        const distance = handDistance(open[0], open[1], aspect)
        if (this.pullPaused) {
          // Coming back after a freeze: continue from where the model is (no jump)
          this.pullOffset = this.targetPull - directPull(distance)
          this.lastPullDistance = distance
          this.pullPaused = false
        }
        this.lostFrames = 0
        this.pullTo(distance)
      } else if (ended || ++this.lostFrames > s.pullGraceFrames) {
        this.stop()
      } else {
        this.pullPaused = true // freeze: don't open or close
      }
    } else if (open.length >= 2 && (this.mode === 'idle' || this.mode === 'grab')) {
      this.startPull(handDistance(open[0], open[1], aspect))
    }

    // 3. One hand holding → spin while it keeps pinching
    if (this.mode === 'grab') {
      const hand = hands.find((h) => h.side === this.grabSide)
      if (hand && hand.gesture === 'pinch') {
        this.drag(readHand(hand.points, aspect))
      } else {
        this.stop()
      }
    }

    // 4. Nothing happening → start a grab, or let the spin slow down
    if (this.mode === 'idle') {
      if (pinching.length === 1) {
        this.grab(pinching[0].side, readHand(pinching[0].points, aspect))
      } else {
        this.spin.x *= s.inertia
        this.spin.y *= s.inertia
        this.spin.z *= s.inertia
        this.applySpin()
      }
    }

    this.updateSmoothValues()
  }

  // ---------- One hand: grab and spin ----------

  grab(side, now) {
    this.mode = 'grab'
    this.grabSide = side
    this.last = now
    this.spin = { x: 0, y: 0, z: 0 }
    this.highlighted = true
  }

  drag(now) {
    const s = INTERACTION_SETTINGS
    const dx = now.x - this.last.x
    const dy = now.y - this.last.y

    let dAngle = wrapAngle(now.angle - this.last.angle)
    const twisted = Math.abs(dAngle) >= s.twistDeadZone
    if (!twisted) dAngle = 0

    const target = {
      x: clamp(dy * s.rotateSpeed, -s.maxSpin, s.maxSpin),
      y: clamp(dx * s.rotateSpeed, -s.maxSpin, s.maxSpin),
      z: clamp(dAngle * s.twistSpeed, -s.maxSpin, s.maxSpin),
    }
    this.spin.x = (this.spin.x + target.x) / 2
    this.spin.y = (this.spin.y + target.y) / 2
    this.spin.z = (this.spin.z + target.z) / 2
    this.applySpin()

    this.last = { x: now.x, y: now.y, angle: twisted ? now.angle : this.last.angle }
  }

  // ---------- Two pinches: zoom ----------

  startZoom(distance) {
    this.mode = 'zoom'
    this.grabSide = null
    this.spin = { x: 0, y: 0, z: 0 }
    this.zoomStart = { distance: Math.max(distance, 0.01), zoom: this.targetZoom }
    this.highlighted = true
  }

  zoomTo(distance) {
    const s = INTERACTION_SETTINGS
    const ratio = distance / this.zoomStart.distance // hands twice as far → model twice as big
    this.targetZoom = clamp(this.zoomStart.zoom * ratio, s.minZoom, s.maxZoom)
  }

  // ---------- Two open palms: pull apart ----------

  startPull(distance) {
    this.mode = 'pull'
    this.grabSide = null
    this.spin = { x: 0, y: 0, z: 0 }
    this.lostFrames = 0
    this.highlighted = true
    this.pullPaused = false
    // Soft takeover: start from where the model IS, not where the hands say → no jump
    this.pullOffset = this.targetPull - directPull(distance)
    this.lastPullDistance = distance
  }

  pullTo(distance) {
    const s = INTERACTION_SETTINGS
    // The more the hands move, the more the offset fades away,
    // so control smoothly becomes "hands close = closed, hands wide = open"
    const moved = Math.abs(distance - this.lastPullDistance)
    this.lastPullDistance = distance
    this.pullOffset *= Math.max(0, 1 - moved * s.pullCatchUp)

    this.targetPull = clamp(directPull(distance) + this.pullOffset, 0, 1)
  }

  // ---------- Shared ----------

  stop() {
    this.mode = 'idle'
    this.grabSide = null
    this.last = null
    this.zoomStart = null
    this.lostFrames = 0
    this.pullPaused = false
    this.highlighted = false
  }

  // Back to the starting view (used when switching topics, and later by voice "reset")
  reset() {
    this.stop()
    this.spin = { x: 0, y: 0, z: 0 }
    this.targetZoom = 1
    this.targetPull = 0
    this.pullOffset = 0
    this.target.quaternion.identity()
  }

  // Switch to a different model (when changing topics)
  setTarget(obj) {
    this.target = obj
    this.reset()
    this.zoom = 1 // jump straight to normal, no animation from the old topic
    this.pull = 0
  }

  applySpin() {
    this.target.rotateOnWorldAxis(AXIS_X, this.spin.x)
    this.target.rotateOnWorldAxis(AXIS_Y, this.spin.y)
    this.target.rotateOnWorldAxis(AXIS_Z, this.spin.z)
  }

  // Zoom and pull move smoothly towards their targets instead of jumping
  updateSmoothValues() {
    const s = INTERACTION_SETTINGS
    this.zoom += (this.targetZoom - this.zoom) * s.zoomSmoothing
    this.pull += (this.targetPull - this.pull) * s.pullSmoothing
    const grow = this.highlighted ? s.highlightGrow : 1
    this.target.scale.setScalar(this.zoom * grow)
  }

}
