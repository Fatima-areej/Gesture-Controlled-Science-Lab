// "Sticky" targets for the hand pointer (an HCI technique called semantic pointing).
//
// Over something that can be chosen (a button, an answer, a part of the model) the pointer moves
// SLOWER than the hand, so it settles on the target instead of sliding past it. Away from targets
// it moves exactly like the hand. The smoothing is not touched, so the pointer does not lag more:
// only the size of each step changes.
//
//  - Small targets are stickier than big ones (a big menu card is easy to hit anyway, and a strong
//    brake there would make crossing the menu slow).
//  - A still hand = a still pointer: the gap between pointer and finger only closes while the hand
//    moves (never by itself, which could slide the pointer off what you are aiming at).
//  - The pointer is never further than maxLagPx from where the finger points.
//  - If the hand is lost for a moment (a blink of the tracker), the pointer comes back where it was.

export const STICKY_SETTINGS = {
  minGain: 0.4,        // speed over the smallest targets (0.4 = the pointer moves 40% as far as the hand)
  fullSpeedSize: 260,  // px: targets this big (or bigger) are not sticky at all
  partGain: 0.7,       // speed over a part of the 3D model (only a part that is not moving: a sticky
                       // pointer could not keep up with an orbiting electron)
  stillPartSpeed: 60,  // px per second: a part moving slower than this counts as still
  catchUpPx: 60,       // away from targets, a hand step of this many px closes half the gap to the finger
  maxLagPx: 70,        // the pointer is never further than this from where the finger points
  resumeMs: 250,       // hand lost for less than this (a blink of the tracker): the pointer keeps its place
}

const PICKABLE = '[data-pick], [data-hand]'

// Speed factor (0..1) at screen position pos (0..1). overPart = the pointer is on a 3D part.
export function stickyGain(pos, overPart = false) {
  const s = STICKY_SETTINGS
  let gain = overPart ? s.partGain : 1
  const under = document.elementFromPoint(pos.x * window.innerWidth, pos.y * window.innerHeight)
  const target = under && under.closest(PICKABLE)
  if (target && !target.disabled) {
    const r = target.getBoundingClientRect()
    const size = Math.min(r.width, r.height)
    gain = Math.min(gain, s.minGain + (1 - s.minGain) * Math.min(1, size / s.fullSpeedSize))
  }
  return gain
}

function clampToScreen(p) {
  p.x = Math.min(1, Math.max(0, p.x))
  p.y = Math.min(1, Math.max(0, p.y))
}

// Turns the smoothed fingertip into the pointer shown on screen
export class StickyPointer {
  constructor() {
    this.pos = null    // shown pointer (0..1), null = no pointer
    this.finger = null // the fingertip last frame
    this.kept = null   // { dx, dy, t }: the gap when the hand was lost
  }

  // finger = smoothed fingertip { x, y } (0..1), or null when the hand is not pointing.
  // overPart = the pointer is on a 3D part. Returns the shown pointer (or null).
  update(finger, overPart = false) {
    const s = STICKY_SETTINGS
    const now = performance.now()
    if (!finger) {
      if (this.pos) this.kept = { dx: this.pos.x - this.finger.x, dy: this.pos.y - this.finger.y, t: now }
      this.pos = null
      this.finger = null
      return null
    }
    if (!this.pos) {
      const kept = this.kept && now - this.kept.t < s.resumeMs ? this.kept : { dx: 0, dy: 0 }
      this.pos = { x: finger.x + kept.dx, y: finger.y + kept.dy }
      clampToScreen(this.pos)
      this.finger = { ...finger }
      return this.pos
    }

    const W = window.innerWidth
    const H = window.innerHeight
    const gain = stickyGain(this.pos, overPart)
    const mx = finger.x - this.finger.x
    const my = finger.y - this.finger.y
    this.pos.x += mx * gain
    this.pos.y += my * gain
    if (gain >= 1) {
      // off targets: close the gap, in proportion to how much the hand moved
      const k = Math.min(0.5, (0.5 * Math.hypot(mx * W, my * H)) / s.catchUpPx)
      this.pos.x += (finger.x - this.pos.x) * k
      this.pos.y += (finger.y - this.pos.y) * k
    }
    // never too far from the finger
    const dx = (this.pos.x - finger.x) * W
    const dy = (this.pos.y - finger.y) * H
    const gap = Math.hypot(dx, dy)
    if (gap > s.maxLagPx) {
      this.pos.x = finger.x + (dx * s.maxLagPx) / gap / W
      this.pos.y = finger.y + (dy * s.maxLagPx) / gap / H
    }
    clampToScreen(this.pos)
    this.finger = { ...finger }
    return this.pos
  }
}
