// Accessibility ("Seeing" tab of the settings card).
// Each function switches one thing on or off. The look itself lives in style.css
// (body classes and CSS variables), so this file only flips the switches.
import { HOVER_SETTINGS } from '../scene/effects.js'

// Read by the 3D topics (DNA shows its base letters all the time when this is on)
export const A11Y = {
  alwaysLetters: false,
}

const root = document.documentElement

// High contrast. mode = null (off), 'light' (white page, black text) or 'dark' (black page,
// white text, yellow headings and highlights). Both use the 'hc' class; dark adds 'hc-dark'.
export function setHighContrast(mode) {
  document.body.classList.toggle('hc', !!mode)
  document.body.classList.toggle('hc-dark', mode === 'dark')
}

// Text size: every font size in style.css is multiplied by --ts
export function setTextScale(k) {
  root.style.setProperty('--ts', String(k))
}

// Pointer size: the finger pointer and its pinch ring are multiplied by --pk,
// and the glow on the part under the pointer gets brighter
export function setPointerScale(k, glow) {
  root.style.setProperty('--pk', String(k))
  HOVER_SETTINGS.strength = glow
}

// Colour-blind safe: blue / orange instead of green / red, marks beside right and wrong answers,
// and letters on the DNA bases all the time
export function setColorSafe(on) {
  document.body.classList.toggle('cb', on)
  A11Y.alwaysLetters = on
}

// Easy-to-read font: Lexend (stored in public/fonts) everywhere, with a little more spacing
export function setEasyFont(on) {
  document.body.classList.toggle('easy-font', on)
}
