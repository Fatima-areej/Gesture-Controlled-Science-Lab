// Mouse and touch controls: the same actions as the hand gestures.
//   drag           → turn the model (let go while moving = it keeps spinning)
//   scroll wheel   → zoom
//   right-drag or Shift + drag (left / right) → pull apart
//   double-click / double-tap → open or close
//   hover (mouse) or tap (touch) → label of the part underneath
// Uses pointer events, so mouse, touch and pen all go through the same code.

export const MOUSE_SETTINGS = {
  doubleClickTime: 350, // ms between two clicks/taps to count as a double-click
  clickMoveLimit: 8,    // px: a press that moves more than this is a drag, not a click
  pullDistance: 300,    // px of right-drag from fully closed to fully open
  zoomSpeed: 0.0015,    // zoom per scroll-wheel pixel
}

// element = the area that receives the mouse (the 3D view)
// interaction = Interaction, pointer = Pointer
// onInput(kind) is called when the mouse/touch does something (for logging later)
export class MouseInput {
  constructor(element, interaction, pointer, onInput = () => {}) {
    this.el = element
    this.interaction = interaction
    this.pointer = pointer
    this.onInput = onInput
    this.presses = new Map() // pointerId → { x, y, startX, startY, time } for every finger/button down
    this.drag = null         // 'rotate', 'pull' or 'pinch'
    this.lastClick = null    // { time, x, y } for double-click detection

    element.addEventListener('pointerdown', (e) => this.down(e))
    element.addEventListener('pointermove', (e) => this.move(e))
    element.addEventListener('pointerup', (e) => this.up(e))
    element.addEventListener('pointercancel', (e) => this.up(e))
    element.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') pointer.setMouse(null)
    })
    element.addEventListener('wheel', (e) => this.wheel(e), { passive: false })
    element.addEventListener('contextmenu', (e) => e.preventDefault()) // right-drag = pull apart
  }

  // Screen position as 0 to 1 (what the Pointer expects)
  toScreen(e) {
    return { x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight }
  }

  down(e) {
    this.el.setPointerCapture(e.pointerId) // keep getting moves even outside the window
    this.presses.set(e.pointerId, {
      x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, time: e.timeStamp,
    })
    this.pointer.setMouse(null) // no labels while dragging

    if (this.presses.size === 2) {
      // Second finger: switch from turning to pinch-zoom
      const [a, b] = [...this.presses.values()]
      this.pinchStart = { distance: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1), zoom: this.interaction.targetZoom }
      this.interaction.mouseEnd()
      this.drag = 'pinch'
    } else if (this.presses.size === 1) {
      if (e.button === 2 || e.shiftKey) {
        this.drag = 'pull'
        this.pullStart = this.interaction.targetPull
      } else {
        this.drag = 'rotate'
        this.interaction.mouseStart()
      }
    }
    this.setCursor()
  }

  move(e) {
    const press = this.presses.get(e.pointerId)

    // Mouse moving without a button: hover, show the label of the part underneath
    if (!press) {
      if (e.pointerType === 'mouse') this.pointer.setMouse(this.toScreen(e))
      return
    }

    const dx = e.clientX - press.x
    const dy = e.clientY - press.y
    const dt = (e.timeStamp - press.time) / 1000
    press.x = e.clientX
    press.y = e.clientY
    press.time = e.timeStamp

    if (this.drag === 'rotate') {
      // Through the interaction, so it uses the same spin and "throw" as the hand
      if (this.interaction.mode !== 'mouse') this.interaction.mouseStart() // a hand took over: take it back
      this.interaction.mouseRotate(dx / window.innerHeight, dy / window.innerHeight, dt)
      this.onInput('rotate')
    } else if (this.drag === 'pull') {
      const moved = (e.clientX - press.startX) / MOUSE_SETTINGS.pullDistance
      this.interaction.setPull(this.pullStart + moved)
      this.onInput('pull')
    } else if (this.drag === 'pinch' && this.presses.size === 2) {
      const [a, b] = [...this.presses.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      this.interaction.setZoom(this.pinchStart.zoom * (distance / this.pinchStart.distance))
      this.onInput('zoom')
    }
  }

  up(e) {
    const press = this.presses.get(e.pointerId)
    if (!press) return
    this.presses.delete(e.pointerId)

    const wasClick =
      this.presses.size === 0 &&
      Math.hypot(e.clientX - press.startX, e.clientY - press.startY) < MOUSE_SETTINGS.clickMoveLimit
    if (wasClick) this.click(e)

    if (this.presses.size === 0) {
      if (this.drag === 'rotate') this.interaction.mouseEnd()
      this.drag = null
      if (e.pointerType === 'mouse') this.pointer.setMouse(this.toScreen(e))
    } else if (this.drag === 'pinch') {
      // One finger lifted after pinching: wait until both are up (no sudden turn)
      this.drag = null
    }
    this.setCursor()
  }

  // A click (or tap). Two quick ones in the same place = open / close.
  click(e) {
    const now = e.timeStamp
    const last = this.lastClick
    const isDouble =
      last &&
      now - last.time < MOUSE_SETTINGS.doubleClickTime &&
      Math.hypot(e.clientX - last.x, e.clientY - last.y) < MOUSE_SETTINGS.clickMoveLimit * 3

    if (isDouble) {
      this.interaction.setPull(this.interaction.targetPull < 0.5 ? 1 : 0)
      this.onInput('pull')
      this.lastClick = null
      return
    }
    this.lastClick = { time: now, x: e.clientX, y: e.clientY }
    // Touch has no hover: a tap shows the label of the part under the finger
    if (e.pointerType !== 'mouse') this.pointer.setMouse(this.toScreen(e))
  }

  wheel(e) {
    e.preventDefault() // don't scroll the page
    // deltaMode 1 = lines (some mice): about 33 px each
    const pixels = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY
    this.interaction.zoomBy(Math.exp(-pixels * MOUSE_SETTINGS.zoomSpeed))
    this.onInput('zoom')
  }

  // The arrow shows what dragging will do
  setCursor() {
    const cursors = { rotate: 'grabbing', pull: 'ew-resize', pinch: 'grabbing' }
    this.el.style.cursor = cursors[this.drag] || ''
  }
}
