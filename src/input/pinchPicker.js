// Choosing things with a pinch (used by the quiz and by compare mode).
//
// Point at something (a button, or a part of the model) and pinch. While the fingers close, the
// fingertip slides (about 70 px in a real recording), so what counts is what was under the pointer
// just BEFORE the fingers started closing. It is marked as soon as they start closing, and a thin
// red ring around the pointer fills up as they close, so you see what will be chosen.

export const PICK_SETTINGS = {
  closingGap: 0.45,   // thumb-index gap (in hand sizes) below which the fingers count as closing.
                      // (In the recording, plain pointing was above this 90% of the time.)
  lookBackMs: 1500,   // how far back the start of the closing is looked for (real closings: 0.7-1.5 s)
  gapNoise: 0.03,     // the gap may wobble this much while still counting as "closing"
  pinchAfterPointMs: 800, // a pinch counts if the same hand was pointing this recently
  repeatMs: 600,      // after choosing, another pinch is ignored this long (a flickering pinch)
  graceMs: 350,       // ...or what it was on this long before, if it was on nothing (moving parts)
  pinchLevel: 0.25,   // thumb-index gap where a pinch starts (detector's pinchDistance): ring is full
}

export class PinchPicker {
  constructor() {
    this.history = []     // recent { t, target, gap } while pointing (target = element, part or null)
    this.lastPoint = {}   // per hand side: when it was last pointing
    this.lastGesture = {} // per hand side: its gesture last camera frame
    this.choseAt = 0
    this.hoverEl = null
    this.lockEl = null
    // Thin red ring around the hand pointer: fills while the fingers close into a pinch
    this.ringEl = document.createElement('div')
    this.ringEl.className = 'pinch-ring'
    document.body.append(this.ringEl)
    this.ringPos = null
    this.ringDone = false
  }

  // Forget what was pointed at (the screen changed)
  clear() {
    this.history = []
  }

  // Forget everything and hide the marks
  reset() {
    this.clear()
    this.markTargets(null, null)
    if (!this.ringDone) this.showRing(null)
  }

  // Call on every camera frame. pos = the hand pointer (0..1) or null.
  // targetAt(pos) = what can be chosen under pos (an element with data-pick, a part, or null).
  // canChoose = false: nothing is chosen (the pinch is used for something else).
  // Returns what a pinch chose this frame, or null.
  onHands(hands, pos, targetAt, canChoose = true) {
    const now = performance.now()
    const s = PICK_SETTINGS
    const pointing = hands.find((h) => h.gesture === 'point')
    let target = null
    if (pos && pointing) {
      this.ringPos = pos
      target = targetAt(pos)
      this.history.push({ t: now, target, gap: pointing.measures.gap2D })
    }
    for (const h of hands) if (h.gesture === 'point') this.lastPoint[h.side] = now
    while (this.history.length && now - this.history[0].t > s.lookBackMs) this.history.shift()

    // What a pinch would choose now: what was pointed at before the fingers started closing
    const last = this.history[this.history.length - 1]
    const closing = pointing && last && last.gap < s.closingGap
    const locked = closing ? this.targetBeforeClosing() : null
    this.markTargets(target, locked)
    // the ring fills as the gap shrinks from "closing" to "pinch" (only when something would be chosen)
    if (closing && locked && canChoose) {
      this.showRing(Math.min(1, Math.max(0.05, (s.closingGap - last.gap) / (s.closingGap - s.pinchLevel))))
    } else if (!this.ringDone) {
      this.showRing(null)
    }

    // A pinch starts: choose
    let result = null
    for (const h of hands) {
      const started = h.gesture === 'pinch' && this.lastGesture[h.side] !== 'pinch'
      if (started && canChoose && now - (this.lastPoint[h.side] || -1e9) < s.pinchAfterPointMs && now - this.choseAt > s.repeatMs) {
        const chosen = this.targetBeforeClosing()
        this.history = []
        this.markTargets(null, null)
        if (chosen instanceof Element ? chosen.isConnected && !chosen.disabled : chosen) {
          this.choseAt = now
          this.flashRing()
          result = chosen
        }
      }
    }
    for (const h of hands) this.lastGesture[h.side] = h.gesture
    for (const side of Object.keys(this.lastGesture)) if (!hands.some((h) => h.side === side)) delete this.lastGesture[side]
    return result
  }

  // The target under the pointer when the fingers STARTED closing: walking back from now, the gap
  // keeps getting wider until the moment the closing began. (In the recording, closing took
  // 0.7-1.5 s, and the fingertip slid up to ~150 px in that time.)
  // A moving part (an orbiting electron, a planet) may have just slipped from under the pointer:
  // then the latest thing it was on, within graceMs before that moment, counts.
  // If the thumb was resting close the whole time: the target pointed at most.
  targetBeforeClosing() {
    const s = PICK_SETTINGS
    const h = this.history
    if (!h.length) return null
    const newest = h[h.length - 1]
    let i = h.length - 1
    while (i > 0 && h[i - 1].gap > h[i].gap - s.gapNoise && newest.t - h[i - 1].t <= s.lookBackMs) i--
    // the closing began at the LAST moment the gap was still at its widest (not at the start of
    // a steady stretch before it, when the pointer may still have been on its way)
    const widest = Math.max(...h.slice(i).map((e) => e.gap))
    const onset = h.slice(i).filter((e) => e.gap >= widest - s.gapNoise).pop()
    if (onset.gap >= s.closingGap) {
      const near = h.filter((e) => e.t <= onset.t && onset.t - e.t <= s.graceMs && e.target).pop()
      return near ? near.target : null
    }
    const counts = new Map()
    for (const e of h) if (e.target && newest.t - e.t <= 500) counts.set(e.target, (counts.get(e.target) || 0) + 1)
    let best = null
    for (const [target, n] of counts) if (!best || n > counts.get(best)) best = target
    return best
  }

  // hover = element under the pointer, locked = the element a pinch would choose now
  markTargets(hover, locked) {
    const hoverEl = hover instanceof Element ? hover : null
    const lockEl = locked instanceof Element ? locked : null
    if (hoverEl !== this.hoverEl) {
      if (this.hoverEl) this.hoverEl.classList.remove('hand-hover')
      if (hoverEl) hoverEl.classList.add('hand-hover')
      this.hoverEl = hoverEl
    }
    if (lockEl !== this.lockEl) {
      if (this.lockEl) this.lockEl.classList.remove('hand-lock')
      if (lockEl) lockEl.classList.add('hand-lock')
      this.lockEl = lockEl
    }
  }

  // p = 0..1 how full the ring is, null = hidden
  showRing(p) {
    const ring = this.ringEl
    if (p === null) {
      ring.classList.remove('visible', 'done')
      return
    }
    if (this.ringPos) {
      ring.style.transform = `translate(${this.ringPos.x * window.innerWidth}px, ${this.ringPos.y * window.innerHeight}px) translate(-50%, -50%)`
    }
    ring.style.setProperty('--p', p.toFixed(3))
    ring.classList.add('visible')
  }

  // The pinch chose: the ring is full for a moment, then fades
  flashRing() {
    this.showRing(1)
    this.ringEl.classList.add('done')
    this.ringDone = true
    clearTimeout(this.ringTimer)
    this.ringTimer = setTimeout(() => {
      this.ringDone = false
      this.showRing(null)
    }, 450)
  }
}
