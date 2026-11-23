import * as THREE from 'three'

// "Lab notebook" look for every 3D model:
//  1. Toon (cel) shading: 3 flat shades instead of smooth shading, like a colored drawing.
//  2. Ink outlines: the "inverted hull" technique. A copy of each mesh is pushed outwards a little,
//     only its back faces are drawn, in ink color. Around the edges this copy peeks out = an outline.
// Topics don't need to know about this: main.js calls applyInkStyle(topic.root) every frame,
// and it only changes meshes it has not seen before.

const css = getComputedStyle(document.documentElement)
const INK = new THREE.Color(css.getPropertyValue('--ink').trim() || '#1d3557')

export const INK_SETTINGS = {
  outline: 0.014,          // outline thickness (scene units, same everywhere on screen)
  tones: [95, 175, 255],   // the 3 brightness steps of the toon shading (0–255)
}

// Toon shading steps, stored in a tiny 3×1 texture. Nearest filter = hard steps, no blending.
const tones = new Uint8Array(INK_SETTINGS.tones)
const gradientMap = new THREE.DataTexture(tones, tones.length, 1, THREE.RedFormat)
gradientMap.minFilter = THREE.NearestFilter
gradientMap.magFilter = THREE.NearestFilter
gradientMap.generateMipmaps = false
gradientMap.needsUpdate = true

// ---------- Outline shader (runs on the GPU) ----------

const OUTLINE_VERTEX = /* glsl */ `
  uniform float thickness;
  #include <clipping_planes_pars_vertex>
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    // Push each point outwards along its normal, in camera space,
    // so the outline is equally thick on big and small objects
    vec3 n = normalize(normalMatrix * normal);
    mvPosition.xyz += n * thickness;
    gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
  }
`

const OUTLINE_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  #include <clipping_planes_pars_fragment>
  void main() {
    #include <clipping_planes_fragment>
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`

function makeOutlineMaterial(source) {
  return new THREE.ShaderMaterial({
    uniforms: {
      color: { value: INK },
      thickness: { value: INK_SETTINGS.outline },
    },
    vertexShader: OUTLINE_VERTEX,
    fragmentShader: OUTLINE_FRAGMENT,
    side: THREE.BackSide, // only the inside of the pushed-out copy = only the rim shows
    // If the model is cut (Earth), cut the outline the same way
    clipping: true,
    clippingPlanes: source.clippingPlanes,
    clipIntersection: source.clipIntersection,
  })
}

// Same look as the original material, but toon-shaded. Shared materials stay shared.
function toToon(m) {
  if (!m.userData.toon) {
    const toon = new THREE.MeshToonMaterial({
      color: m.color,
      map: m.map,
      emissive: m.emissive,
      emissiveIntensity: m.emissiveIntensity,
      transparent: m.transparent,
      opacity: m.opacity,
      side: m.side,
      clippingPlanes: m.clippingPlanes,
      clipIntersection: m.clipIntersection,
      gradientMap,
    })
    toon.userData = { ...m.userData } // keep hover-glow memory
    m.userData.toon = toon
  }
  return m.userData.toon
}

// Some topics change their original material later (e.g. the Earth texture finishes loading).
// Copy that change over to the toon version.
function syncFromSource(mesh) {
  const source = mesh.userData.sourceMaterial
  const toon = mesh.material
  if (source && source.map !== toon.map) {
    toon.map = source.map
    toon.color.copy(source.color)
    toon.needsUpdate = true
  }
}

// Call every frame with the visible model. Cheap: already-styled meshes are skipped.
export function applyInkStyle(root) {
  root.traverse((obj) => {
    if (!obj.isMesh || obj.userData.isOutline) return
    if (obj.userData.inked) {
      syncFromSource(obj)
      return
    }
    const m = obj.material
    if (!m || !m.isMeshStandardMaterial) return // skip invisible hit balls, rings, shaders

    obj.userData.sourceMaterial = m
    obj.material = toToon(m)

    const outline = new THREE.Mesh(obj.geometry, makeOutlineMaterial(m))
    outline.userData.isOutline = true
    outline.raycast = () => {} // pointing ignores outlines
    obj.add(outline)

    obj.userData.inked = true
  })
}
