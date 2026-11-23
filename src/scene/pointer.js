import * as THREE from 'three'
import { setGlow } from './effects.js'

export const POINTER_SETTINGS = {
  margin: 0.15,   // ignore the outer 15% of the camera view, so small hand moves reach the whole screen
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

// Point with the index finger → cursor on screen → ray into the 3D scene → hovered part
export class Pointer {
  constructor(camera, cursorEl, labelEl) {
    this.camera = camera
    this.cursorEl = cursorEl
    this.labelEl = labelEl
    this.raycaster = new THREE.Raycaster()
    this.ndc = new THREE.Vector2() // cursor in "normalized device coordinates" (-1 to +1)
    this.pos = null                // smoothed cursor position (0 to 1)
    this.hovered = null            // the part under the cursor
  }

  // enabled = false while grabbing/zooming/pulling, so pointing doesn't interfere
  update(hands, target, enabled) {
    const hand = enabled ? hands.find((h) => h.gesture === 'point') : null
    if (!hand) {
      this.hide()
      return
    }

    // 1. Index fingertip → screen position (mirrored, with active area)
    const s = POINTER_SETTINGS
    const tip = hand.points[8]
    const x = mapToScreen(1 - tip.x, s.margin)
    const y = mapToScreen(tip.y, s.margin)
    if (!this.pos) {
      this.pos = { x, y }
    } else {
      const k = 1 - s.smoothing
      this.pos.x += (x - this.pos.x) * k
      this.pos.y += (y - this.pos.y) * k
    }

    // 2. Ray from the camera through the cursor
    this.ndc.set(this.pos.x * 2 - 1, -(this.pos.y * 2 - 1))
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const hits = this.raycaster.intersectObject(target, true)
    const hit = hits.find((h) => isShown(h.object) && !isClipped(h)) // closest hit that is actually visible
    this.setHovered(hit ? findPart(hit.object) : null)

    this.draw()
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

  // Move the cursor ring and the label on screen
  draw() {
    const px = this.pos.x * window.innerWidth
    const py = this.pos.y * window.innerHeight
    this.cursorEl.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%)`
    this.cursorEl.classList.add('visible')
    this.cursorEl.classList.toggle('on-part', this.hovered !== null)

    if (this.hovered) {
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
    this.pos = null
    this.cursorEl.classList.remove('visible', 'on-part')
    this.labelEl.classList.remove('visible')
  }
}
