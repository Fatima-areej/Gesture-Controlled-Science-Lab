import * as THREE from 'three'

// A soft round glow picture (bright center fading to transparent), drawn once on a canvas
let glowTexture = null
function getGlowTexture() {
  if (!glowTexture) {
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.4, 'rgba(255,255,255,0.35)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    glowTexture = new THREE.CanvasTexture(canvas)
  }
  return glowTexture
}

// A glowing sprite: a flat picture that always faces the camera.
// Additive blending = it adds light, like a real glow. Pointing goes straight through it.
export function makeGlowSprite(color, opacity = 1) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  )
  sprite.raycast = () => {} // invisible to the pointer
  return sprite
}

const HOVER_LIGHT = new THREE.Color(0x444444)          // plain-colored parts (electrons, core ball)
const HOVER_LIGHT_TEXTURED = new THREE.Color(0x151515) // textured parts (Earth): gentle, so the map stays clear
// strength: 1 = normal. The "Pointer size" setting raises it so the pointed part stands out more.
export const HOVER_SETTINGS = { strength: 1 }
const hoverLight = new THREE.Color()

// Make a part brighter while the user points at it.
// Works with normal materials (emissive color) and our own shaders (glow uniform).
// Remembers each material's own emissive color, so parts that already glow keep it.
export function setGlow(obj, on) {
  obj.traverse((o) => {
    const m = o.material
    if (!m) return
    if (m.uniforms && m.uniforms.glow) {
      m.uniforms.glow.value = on ? 1 : 0
    } else if (m.emissive) {
      if (m.userData.baseEmissive === undefined) m.userData.baseEmissive = m.emissive.getHex()
      m.emissive.setHex(m.userData.baseEmissive)
      if (on) m.emissive.add(hoverLight.copy(m.map ? HOVER_LIGHT_TEXTURED : HOVER_LIGHT).multiplyScalar(HOVER_SETTINGS.strength))
    }
  })
}
