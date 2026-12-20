// Hand "mouse" for the front page and the menu: point to move the cursor, pinch to click.
// Anything with a data-hand attribute (buttons, topic cards) reacts to it.
//
// The cursor stays where it was while the fingers pinch: closing thumb and index moves the
// fingertip a little, and a click should land where the user was pointing.
// Buttons and cards are "sticky": the cursor slows down over them (see sticky.js).
import { StickyPointer } from './sticky.js'

export const HAND_CURSOR_SETTINGS = {
  margin: 0.1,       // same active area as the 3D pointer
  smoothing: 0.5,
  pinchWindow: 700,  // ms: a pinch counts as a click if the hand was pointing this recently
}

function mapToScreen(v, margin) {
  return Math.min(1, Math.max(0, (v - margin) / (1 - 2 * margin)))
}

export class HandCursor {
  constructor(cursorEl) {
    this.el = cursorEl
    this.pos = null           // 0..1 screen position shown, null = no cursor
    this.finger = null        // the smoothed fingertip (pos = this, slowed down over buttons)
    this.sticky = new StickyPointer()
    this.side = null          // which hand is pointing
    this.lastPoint = 0
    this.previous = {}        // last gesture per hand (to spot the start of a pinch)
    this.hovered = null
  }

  // Call on every new camera frame (front page and menu only)
  update(hands) {
    const s = HAND_CURSOR_SETTINGS
    const now = performance.now()
    const pointing = hands.find((h) => h.gesture === 'point')
    if (pointing) {
      const tip = pointing.points[8]
      const x = mapToScreen(1 - tip.x, s.margin)
      const y = mapToScreen(tip.y, s.margin)
      if (!this.finger) {
        this.finger = { x, y }
      } else {
        const k = 1 - s.smoothing
        this.finger.x += (x - this.finger.x) * k
        this.finger.y += (y - this.finger.y) * k
      }
      this.pos = this.sticky.update(this.finger)
      this.side = pointing.side
      this.lastPoint = now
    } else if (now - this.lastPoint > s.pinchWindow) {
      this.pos = null
      this.finger = null
      this.sticky.update(null)
    }

    for (const h of hands) {
      const started = h.gesture === 'pinch' && this.previous[h.side] !== 'pinch'
      if (started && h.side === this.side && now - this.lastPoint < s.pinchWindow) this.click()
      this.previous[h.side] = h.gesture
    }
    this.draw()
  }

  draw() {
    if (!this.pos) {
      this.setHovered(null)
      this.el.classList.remove('visible', 'ui-hover', 'on-part')
      return
    }
    const px = this.pos.x * window.innerWidth
    const py = this.pos.y * window.innerHeight
    this.el.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%)`
    this.el.classList.add('visible')
    const under = document.elementFromPoint(px, py)
    this.setHovered(under ? under.closest('[data-hand]') : null)
    this.el.classList.toggle('ui-hover', !!this.hovered)
  }

  setHovered(el) {
    if (el === this.hovered) return
    if (this.hovered) this.hovered.classList.remove('hand-hover')
    this.hovered = el
    if (el) el.classList.add('hand-hover')
  }

  click() {
    if (!this.hovered) return
    this.el.classList.add('clicking')
    setTimeout(() => this.el.classList.remove('clicking'), 260)
    this.hovered.click()
  }

  // Cursor position for effects (-1..1), or null
  get ndc() {
    return this.pos ? { x: this.pos.x * 2 - 1, y: 1 - this.pos.y * 2 } : null
  }

  // Hand the cursor back to the 3D pointer (when a topic opens)
  release() {
    this.pos = null
    this.finger = null
    this.sticky = new StickyPointer()
    this.draw()
  }
}
