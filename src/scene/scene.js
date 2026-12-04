import * as THREE from 'three'
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

// Builds the 3D world: scene, camera, renderers and lights. Topics add their own models.
export function createScene(container) {
  const scene = new THREE.Scene() // no background: the notebook paper (CSS) shows through

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000)
  camera.position.set(0, 0, 5)

  // Draws the 3D models (WebGL). alpha = transparent where there is no model
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setClearColor(0x000000, 0)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.localClippingEnabled = true // allow materials to use clipping planes (Earth / cell cut)
  // Tone mapping: turns the bright lighting into natural-looking screen colors without washing them out
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.0
  container.appendChild(renderer.domElement)

  // Environment lighting: a virtual photo studio (soft lights all around).
  // Shiny and wet surfaces reflect it, which makes them look real instead of flat.
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

  // Draws HTML labels on top, placed at 3D positions
  const labelRenderer = new CSS2DRenderer()
  labelRenderer.setSize(window.innerWidth, window.innerHeight)
  labelRenderer.domElement.style.position = 'absolute'
  labelRenderer.domElement.style.top = '0'
  labelRenderer.domElement.style.pointerEvents = 'none'
  container.appendChild(labelRenderer.domElement)

  // A few direct lights on top of the environment, for shape and highlights
  const skyLight = new THREE.HemisphereLight(0xffffff, 0x8a9bb0, 0.6)
  scene.add(skyLight)
  const sunLight = new THREE.DirectionalLight(0xffffff, 1.8)
  sunLight.position.set(3, 5, 4)
  scene.add(sunLight)

  // Keep the 3D view correct when the window is resized
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
    labelRenderer.setSize(window.innerWidth, window.innerHeight)
  })

  function render() {
    renderer.render(scene, camera)
    labelRenderer.render(scene, camera)
  }

  // renderer + labelRenderer are also used by the menu (it draws each topic into its own card)
  return { scene, camera, renderer, labelRenderer, render }
}
