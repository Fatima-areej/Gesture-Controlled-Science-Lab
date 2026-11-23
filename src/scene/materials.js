import * as THREE from 'three'

// Realistic surfaces, all made in code (no image files):
//  - glossyMaterial:  shiny, like a plastic science model kit (atoms, molecules)
//  - organicMaterial: living tissue. A small shader add-on gives it:
//      * a fine uneven surface (bumps made from 3D noise, so there are no seams or stretching)
//      * slightly patchy color, like real tissue
//      * darker inner walls where it is cut open
//      * optional "rim" see-through look: clear in the middle, denser at the edges,
//        the way thin membranes look under a microscope

// Shiny plastic with a clear top coat (like a molecular model kit)
export function glossyMaterial(color, extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.28,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.15,
    ...extra,
  })
}

// 3D value noise in GLSL (same idea as src/scene/shapes.js)
const NOISE_GLSL = /* glsl */ `
varying vec3 vObjPos;
uniform float uBump;
uniform float uDetail;
uniform float uMottle;
uniform float uRim;
uniform float uInside;

float orgHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float orgNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(orgHash(i), orgHash(i + vec3(1, 0, 0)), f.x),
        mix(orgHash(i + vec3(0, 1, 0)), orgHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(orgHash(i + vec3(0, 0, 1)), orgHash(i + vec3(1, 0, 1)), f.x),
        mix(orgHash(i + vec3(0, 1, 1)), orgHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float orgFbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * orgNoise(p);
    p = p * 2.03 + 17.1;
    amp *= 0.5;
  }
  return sum;
}
`

const ORGANIC_FRAGMENT = /* glsl */ `
{
  // 1. Bumps: a height from noise, turned into a tilted surface direction (surface-gradient bump mapping)
  if (uBump > 0.0) {
    float height = uBump * (orgFbm(vObjPos * uDetail) + 0.35 * orgNoise(vObjPos * uDetail * 4.0));
    vec3 dpx = dFdx(-vViewPosition);
    vec3 dpy = dFdy(-vViewPosition);
    vec3 r1 = cross(dpy, normal);
    vec3 r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    if (abs(det) > 1e-14) {
      vec3 grad = (dFdx(height) * r1 + dFdy(height) * r2) / det;
      normal = normalize(normal - grad);
    }
  }

  // 2. Patchy color
  float spots = orgFbm(vObjPos * uDetail * 0.45 + 7.3);
  diffuseColor.rgb *= 1.0 + uMottle * (spots - 0.5) * 2.0;

  // 3. Inner walls seen through a cut are darker
  if (!gl_FrontFacing) diffuseColor.rgb *= uInside;

  // 4. See-through in the middle, denser at the edges
  if (uRim > 0.0) {
    float facing = abs(dot(normal, normalize(vViewPosition)));
    diffuseColor.a = mix(uRim, diffuseColor.a, pow(facing, 1.6));
  }
}
`

// Living tissue.
//   bump:   how uneven the surface is (0 = smooth)
//   detail: how small the bumps are (higher = finer)
//   mottle: how patchy the color is
//   rim:    0 = off; otherwise the opacity at the edges (use with transparent + a low opacity)
export function organicMaterial(color, extra = {}) {
  const { bump = 0.012, detail = 7, mottle = 0.14, rim = 0, inside = 0.7, ...options } = extra
  const material = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.5,
    metalness: 0,
    clearcoat: 0.45,
    clearcoatRoughness: 0.3,
    sheen: 0.5,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(0xffffff),
    ...options,
  })
  const uniforms = {
    uBump: { value: bump },
    uDetail: { value: detail },
    uMottle: { value: mottle },
    uRim: { value: rim },
    uInside: { value: inside },
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE_GLSL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + ORGANIC_FRAGMENT)
  }
  material.customProgramCacheKey = () => 'organic-v1'
  return material
}
