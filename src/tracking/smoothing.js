// Smooths shaky hand points.
// Each new position is mixed with the previous smoothed position
// (exponential moving average = weighted average of the last few frames).
export class LandmarkSmoother {
  constructor(strength = 0.5) {
    this.strength = strength // 0 = no smoothing, 0.9 = very smooth but laggy
    this.last = null
  }

  smooth(points) {
    if (!this.last) {
      this.last = points.map((p) => ({ x: p.x, y: p.y, z: p.z }))
      return this.last
    }
    const k = 1 - this.strength
    this.last = points.map((p, i) => {
      const old = this.last[i]
      return {
        x: old.x + (p.x - old.x) * k,
        y: old.y + (p.y - old.y) * k,
        z: old.z + (p.z - old.z) * k,
      }
    })
    return this.last
  }
}

// A gesture only "counts" after it has been seen for a few frames in a row.
// This stops small twitches from triggering actions.
export class GestureStabilizer {
  constructor(framesNeeded = 4) {
    this.framesNeeded = framesNeeded
    this.stable = 'none'    // the gesture we report
    this.candidate = 'none' // the gesture we are currently seeing
    this.count = 0
  }

  update(rawGesture) {
    if (rawGesture === this.candidate) {
      this.count++
    } else {
      this.candidate = rawGesture
      this.count = 1
    }
    if (this.count >= this.framesNeeded) {
      this.stable = this.candidate
    }
    return this.stable
  }
}
