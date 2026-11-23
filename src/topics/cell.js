import * as THREE from 'three'
import {
  buildWholeCell,
  buildNucleus,
  buildMitochondrion,
  buildRoughER,
  buildGolgi,
  buildLysosome,
  buildCentrioles,
} from './cellParts.js'

// A topic made of several "views" (see cellParts.js): the first one is shown, ← → switches between them.
// Used by the animal Cell and the Plant cell topics.
export function createViewTopic(name, builders, radius = 2) {
  const root = new THREE.Group()   // turned and zoomed by the user
  const holder = new THREE.Group() // turns slowly on its own when closed
  root.add(holder)
  let pull = 0
  let index = 0

  // Knife planes shared by all views (same technique as the Earth cut-away).
  // "local" = in the model's own space. "world" = moved with the user's rotation/zoom (the GPU uses these).
  const localPlanes = [new THREE.Plane(), new THREE.Plane()]
  const worldPlanes = [new THREE.Plane(), new THREE.Plane()]

  // Build every view once; only the current one is visible
  const views = builders.map((build) => {
    const view = build(worldPlanes)
    view.group.visible = false
    holder.add(view.group)
    return view
  })
  views[0].group.visible = true

  function show(i) {
    views[index].group.visible = false
    index = i
    views[index].group.visible = true
    holder.rotation.set(0, 0, 0)
  }

  function layout(dt) {
    const view = views[index]
    holder.rotation.y += dt * view.spin * (1 - pull) // spin stops while opening

    if (view.cut === 'wedge') {
      // Remove a slice facing you, up to view.maxOpen wide
      const half = (pull * view.maxOpen) / 2
      localPlanes[0].normal.set(Math.cos(half), 0, -Math.sin(half))
      localPlanes[1].normal.set(-Math.cos(half), 0, -Math.sin(half))
      localPlanes[0].constant = 0
      localPlanes[1].constant = 0
    } else {
      // 'front': remove everything in front of a wall that moves from the front to the middle (cut in half).
      // 'none':  the wall stays far away, nothing is cut.
      const wall = view.cut === 'front' ? (view.size + 0.1) * (1 - pull) : 1000
      localPlanes[0].normal.set(0, 0, -1)
      localPlanes[0].constant = wall
      localPlanes[1].copy(localPlanes[0])
    }

    root.updateMatrixWorld()
    worldPlanes.forEach((p, i) => p.copy(localPlanes[i]).applyMatrix4(root.matrixWorld))

    view.setPull(pull)
    for (const { label, inside } of view.labels) {
      label.element.style.opacity = inside ? Math.min(1, pull * 2) : 1
    }
  }

  layout(0)

  return {
    name,
    root,
    radius,
    get subtitle() {
      return `${views[index].title} · ${index + 1} of ${views.length}`
    },
    get pullHint() {
      return views[index].pullHint
    },
    get legend() {
      return views[index].legend
    },
    next() {
      show((index + 1) % views.length)
    },
    previous() {
      show((index - 1 + views.length) % views.length)
    },
    setPullApart(amount) {
      pull = amount
    },
    update(dt) {
      layout(dt)
    },
  }
}

// The animal Cell topic: the whole cell first, then each organelle on its own, in detail.
export function createCellTopic() {
  return createViewTopic('Cell', [buildWholeCell, buildNucleus, buildMitochondrion, buildRoughER, buildGolgi, buildLysosome, buildCentrioles])
}
