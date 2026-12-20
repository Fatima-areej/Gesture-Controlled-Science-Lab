import * as THREE from 'three'
import { setGlow } from './effects.js'
import { StickyPointer, STICKY_SETTINGS } from '../input/sticky.js'

export const POINTER_SETTINGS = {
  margin: 0.1,    // ignore the outer 10% of the camera view, so hand moves reach the whole screen
                  // (was 15%: the pointer moved too fast to be steady; 10% = about 13% slower)
  smoothing: 0.5, // extra smoothing for the cursor (0 = raw, higher = smoother but slower)
}

// Stretch the middle part of the camera view (margin → 1-margin) to fill 0 → 1
function mapToScreen(v, margin) {
  return Math.min(1, Math.max(0, (v - margin) / (1 - 2 * margin)))
}

// The ray may hit a small piece. Walk up to the nearest object that has a label.
function findPart(obj) {
  while (obj) {
    if (obj.userData.label) return obj
    obj = obj.parent
  }
  return null
}

// The raycaster also hits hidden objects, so check the object and all its parents are shown
function isShown(obj) {
  while (obj) {
    if (!obj.visible) return false
    obj = obj.parent
  }
  return true
}

// True if the ray hit a part of a mesh that clipping planes have hidden
function isClipped(hit) {
  const mat = hit.object.material
  const planes = mat && mat.clippingPlanes
  if (!planes || planes.length === 0) return false
  return mat.clipIntersection
    ? planes.every((p) => p.distanceToPoint(hit.point) < 0)
    : planes.some((p) => p.distanceToPoint(hit.point) < 0)
}

// Point with the index finger (or hover with the mouse) → ray into the 3D scene → hovered part.
// The finger wins when both are used. The mouse uses the normal arrow, so the ring is only for the finger.
export class Pointer {
  constructor(camera, cursorEl, labelEl) {
    this.camera = camera
    this.cursorEl = cursorEl
    this.labelEl = labelEl
    this.raycaster = new THREE.Raycaster()
    this.ndc = new THREE.Vector2() // cursor in "normalized device coordinates" (-1 to +1)
    this.handPos = null            // where the pointer is shown (0 to 1), null = not pointing.
                                   // = the smoothed fingertip, slowed down over things that can be chosen
    this.fingerPos = null          // the smoothed fingertip itself
    this.sticky = new StickyPointer()
    this.partSpeed = Infinity      // how fast the hovered part moves on screen (px per second)
    this.partSeen = null           // { part, x, y, t }: where it was last frame
    this.partWorld = new THREE.Vector3()
    this.mousePos = null           // mouse position on screen (0 to 1), null = no mouse hover
    this.hovered = null            // the part under the cursor
    this.lastPart = null           // the last part pointed at, and when (for voice: "what is THIS?")
    this.lastPartTime = 0
    this.labelsHidden = false      // true during a quiz: the part glows, but its name card stays hidden
  }

  // The part under the finger now, or the one pointed at in the last `ms` milliseconds.
  // Speech is recognized a moment after it is said, so the hand may already be down.
  recentPart(ms) {
    if (this.hovered) return this.hovered
    const part = this.lastPart
    if (part && performance.now() - this.lastPartTime < ms && isShown(part)) return part
    return null
  }

  // Call on every new camera frame: moves the finger cursor.
  // enabled = false while grabbing/zooming/pulling, so pointing doesn't interfere
  updateHand(hands, enabled) {
    const hand = enabled ? hands.find((h) => h.gesture === 'point') : null
    if (!hand) {
      this.fingerPos = null
      this.handPos = this.sticky.update(null)
      return
    }

    // Index fingertip → screen position (mirrored, with active area), smoothed
    const s = POINTER_SETTINGS
    const tip = hand.points[8]
    const x = mapToScreen(1 - tip.x, s.margin)
    const y = mapToScreen(tip.y, s.margin)
    if (!this.fingerPos) {
      this.fingerPos = { x, y }
    } else {
      const k = 1 - s.smoothing
      this.fingerPos.x += (x - this.fingerPos.x) * k
      this.fingerPos.y += (y - this.fingerPos.y) * k
    }
    // Sticky targets: the pointer settles on buttons, answers and parts (see sticky.js)
    const stillPart = !!this.hovered && this.partSpeed < STICKY_SETTINGS.stillPartSpeed
    this.handPos = this.sticky.update(this.fingerPos, stillPart)
  }

  // Mouse hover position (0 to 1), or null when the mouse leaves or starts dragging
  setMouse(pos) {
    this.mousePos = pos
  }

  // Call on every animation frame: finds the part under the finger (or mouse).
  // Done every frame, so the label also changes when the model turns under a still cursor.
  // view = { camera, rect } to look through another camera that draws only into a part of the
  // screen (compare mode: two models side by side). rect in CSS pixels. target = null: nothing to hit.
  update(target, view = null) {
    const pos = this.handPos || this.mousePos
    if (!pos) {
      this.hide()
      return
    }

    // Ray from the camera through the cursor
    let hit = null
    if (target) {
      const camera = view ? view.camera : this.camera
      if (view) {
        const r = view.rect
        this.ndc.set(((pos.x * window.innerWidth - r.left) / r.width) * 2 - 1, -(((pos.y * window.innerHeight - r.top) / r.height) * 2 - 1))
      } else {
        this.ndc.set(pos.x * 2 - 1, -(pos.y * 2 - 1))
      }
      this.raycaster.setFromCamera(this.ndc, camera)
      const hits = this.raycaster.intersectObject(target, true)
      hit = hits.find((h) => isShown(h.object) && !isClipped(h)) // closest hit that is actually visible
    }
    this.setHovered(hit ? findPart(hit.object) : null)
    this.measurePartSpeed(view ? view.camera : this.camera, view ? view.rect : null)
    if (this.hovered) {
      this.lastPart = this.hovered
      this.lastPartTime = performance.now()
    }

    this.draw(pos, !!this.handPos)
  }

  // How fast the hovered part moves on screen (an orbiting electron, a planet): moving parts are not sticky
  measurePartSpeed(camera, rect) {
    const part = this.hovered
    if (!part) {
      this.partSeen = null
      this.partSpeed = Infinity
      return
    }
    const v = part.getWorldPosition(this.partWorld).project(camera)
    const r = rect || { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
    const x = r.left + ((v.x + 1) / 2) * r.width
    const y = r.top + ((1 - v.y) / 2) * r.height
    const now = performance.now()
    const seen = this.partSeen
    if (seen && seen.part === part && now > seen.t) {
      const speed = (Math.hypot(x - seen.x, y - seen.y) / (now - seen.t)) * 1000
      this.partSpeed = this.partSpeed === Infinity ? speed : this.partSpeed * 0.7 + speed * 0.3
    } else {
      this.partSpeed = Infinity // a new part: not sticky until it is known to be still
    }
    this.partSeen = { part, x, y, t: now }
  }

  setHovered(part) {
    if (part === this.hovered) return
    if (this.hovered) setGlow(this.hovered, false)
    this.hovered = part
    if (part) {
      setGlow(part, true)
      this.fillLabel(part.userData)
    }
  }

  // Title in bold, then one line per detail
  fillLabel(data) {
    this.labelEl.innerHTML = ''
    const title = document.createElement('strong')
    title.textContent = data.label
    this.labelEl.append(title)
    for (const line of data.details || []) {
      const div = document.createElement('div')
      div.textContent = line
      this.labelEl.append(div)
    }
  }

  // Move the cursor ring (finger only) and the label on screen
  draw(pos, showRing) {
    const px = pos.x * window.innerWidth
    const py = pos.y * window.innerHeight
    this.cursorEl.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%)`
    this.cursorEl.classList.toggle('visible', showRing)
    this.cursorEl.classList.toggle('on-part', this.hovered !== null)

    if (this.hovered && !this.labelsHidden) { // labelsHidden: set by the quiz (the name would give answers away)
      // Show the label on the right of the cursor, or on the left near the right edge
      const width = this.labelEl.offsetWidth
      const lx = px + 28 + width > window.innerWidth ? px - 28 - width : px + 28
      this.labelEl.style.transform = `translate(${lx}px, ${py - 14}px)`
      this.labelEl.classList.add('visible')
    } else {
      this.labelEl.classList.remove('visible')
    }
  }

  hide() {
    this.setHovered(null)
    this.cursorEl.classList.remove('visible', 'on-part')
    this.labelEl.classList.remove('visible')
  }
}
