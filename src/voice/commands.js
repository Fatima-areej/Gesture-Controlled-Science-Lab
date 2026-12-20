// Turns a spoken sentence into a command: { action, target }
//   action: what to do ('zoomIn', 'open', 'describe'…) or null
//   target: where to go { topic, variant, name } or null
// Pure function (no app code), so it is easy to test and to extend with new words.
import { MOLECULES } from '../topics/moleculeList.js'
import { ELEMENTS } from '../topics/atom.js'

// Topic numbers = position in the topics list in main.js
const ATOM = 0, EARTH = 1, MOLECULE = 2, DNA = 3, CELL = 4, PLANT = 5, SOLAR = 6

// Each place you can go: the words that name it, the topic, and (for a variant inside a topic)
// how its subtitle starts, e.g. 'caffeine' matches the subtitle "Caffeine · C₈H₁₀N₄O₂ · 7 of 10".
const PLACES = [
  { topic: ATOM, words: ['atom', 'atoms', 'bohr model', 'element', 'elements'] },
  { topic: EARTH, words: ['earth', 'globe', 'world', 'layers of the earth', "earth's layers", 'inside the earth'] },
  { topic: MOLECULE, words: ['molecule', 'molecules', 'chemistry', 'compound', 'compounds'] },
  { topic: DNA, words: ['dna', 'double helix', 'helix', 'gene', 'genes'] },
  { topic: CELL, words: ['cell', 'cells'] },
  { topic: PLANT, words: ['plant', 'plants'] },

  ...ELEMENTS.map((el) => ({ topic: ATOM, variant: el.name.toLowerCase(), words: [el.name.toLowerCase()] })),
  ...MOLECULES.map((m) => ({
    topic: MOLECULE,
    variant: m.name.toLowerCase(),
    words: [m.name.toLowerCase(), m.id.replace(/-/g, ' ')],
  })),
  { topic: MOLECULE, variant: 'water', words: ['h2o', 'h 2 o'] },
  { topic: MOLECULE, variant: 'carbon dioxide', words: ['co2', 'c o 2', 'co 2'] },
  { topic: MOLECULE, variant: 'methane', words: ['ch4', 'natural gas'] },
  { topic: MOLECULE, variant: 'glucose', words: ['sugar'] },
  { topic: MOLECULE, variant: 'vitamin c', words: ['ascorbic acid'] },
  { topic: MOLECULE, variant: 'caffeine', words: ['coffee'] },

  { topic: CELL, variant: 'animal cell', words: ['animal cell', 'animal cells', 'whole cell'] },
  { topic: CELL, variant: 'nucleus', words: ['nucleus', 'cell nucleus'] },
  { topic: CELL, variant: 'mitochondrion', words: ['mitochondrion', 'mitochondria', 'powerhouse'] },
  { topic: CELL, variant: 'rough er', words: ['rough er', 'rough e r', 'endoplasmic reticulum'] },
  { topic: CELL, variant: 'golgi', words: ['golgi', 'golgi apparatus', 'golgi body'] },
  { topic: CELL, variant: 'lysosome', words: ['lysosome', 'lysosomes'] },
  { topic: CELL, variant: 'centriole', words: ['centriole', 'centrioles'] },
  { topic: PLANT, variant: 'plant cell', words: ['plant cell', 'plant cells'] },
  { topic: PLANT, variant: 'chloroplast', words: ['chloroplast', 'chloroplasts'] },
  { topic: PLANT, variant: 'cell wall', words: ['cell wall', 'cell walls'] },

  { topic: SOLAR, variant: 'overview', words: ['solar system', 'the planets', 'all the planets', 'space', 'outer space', 'asteroid belt', 'asteroids'] },
  { topic: SOLAR, variant: 'the sun', words: ['sun', 'the sun'] },
  { topic: SOLAR, variant: 'mercury', words: ['mercury'] },
  { topic: SOLAR, variant: 'venus', words: ['venus'] },
  { topic: SOLAR, variant: 'earth', words: ['planet earth', 'earth from space', 'earth in space'] },
  { topic: SOLAR, variant: 'the moon', words: ['moon', 'the moon', 'our moon'] },
  { topic: SOLAR, variant: 'mars', words: ['mars', 'red planet'] },
  { topic: SOLAR, variant: 'jupiter', words: ['jupiter', 'io', 'europa', 'ganymede', 'callisto', 'great red spot'] },
  { topic: SOLAR, variant: 'saturn', words: ['saturn', 'rings', 'saturn s rings'] },
  { topic: SOLAR, variant: 'uranus', words: ['uranus'] },
  { topic: SOLAR, variant: 'neptune', words: ['neptune'] },
]

// One name per place (for the AI helper: the names it may use in a command)
export const PLACE_NAMES = [...new Set(PLACES.map((p) => p.words[0]))]

// Every word with its place, longest first, so "carbon dioxide" wins over "carbon"
// and "plant cell" wins over "cell".
const NAMES = PLACES.flatMap((place) => place.words.map((word) => ({ word, place })))
  .sort((a, b) => b.word.length - a.word.length)
  .map(({ word, place }) => ({ re: new RegExp(`\\b${word}\\b`), word, place }))

// The order matters: the first pattern that matches wins.
// (For example "zoom in" is checked before "in…", and "closer" before "close".)
const ACTIONS = [
  ['quiet', /^(ok |okay )?(stop|stop talking|be quiet|quiet|shut up|silence|enough)( please)?$/],
  ['stopSpin', /\b(stop|quit) (spinning|rotating|turning|moving)\b|\bhold still\b|\bfreeze\b/],
  ['help', /\b(help|what can i say|commands|what can you do|how does this work)\b/],
  ['menu', /\b(main menu|menu|home page|go home|home|all topics|topic list|choose (a |another )?topic|back to (the )?(menu|topics))\b/],
  ['describe', /\b(what (is|s|are)|whats|tell me about|tell me more|explain|describe|what am i (pointing|looking) at|identify|name (this|that))\b/],
  ['reset', /\b(reset|start over|default view|original view|center it|centre it)\b/],
  ['start', /\b(start learning|get started|let s go|lets go|begin|start)\b/],
  ['zoomIn', /\b(zoom in|bigger|larger|closer|enlarge|magnify)\b/],
  ['zoomOut', /\b(zoom out|smaller|further|farther|shrink)\b/],
  ['turnAround', /\b(turn|spin|rotate|flip) (it )?(a)?round\b|\bback side\b|\bother side\b/],
  ['spinLeft', /\b(turn|spin|rotate)( it)?( to the)? left\b/],
  ['spinRight', /\b(turn|spin|rotate)( it)?( to the)? right\b/],
  ['spinUp', /\b(turn|spin|rotate|tilt)( it)? up\b/],
  ['spinDown', /\b(turn|spin|rotate|tilt)( it)? down\b/],
  ['spinRight', /\b(spin|rotate|turn)( it)?$/],
  ['faster', /\b(faster|speed (it )?up|fast forward)\b/],
  ['slower', /\b(slower|slow (it )?down|normal speed)\b/],
  ['close', /\b(close|put (it )?back|back together|zip (it )?up|rebuild|reassemble|join)\b/],
  ['open', /\b(open|cut|pull (it )?apart|split|unzip|spread|flatten|separate|explode|inside|take (it )?apart)\b/],
  ['next', /\b(next|another|forward|skip)\b/],
  ['previous', /\b(previous|go back|back|last one|before)\b/],
]

// "What's THIS?" → lowercase words only: "what s this"
export function normalize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseOne(text) {
  const words = normalize(text)
  if (!words) return null
  const found = ACTIONS.find(([, re]) => re.test(words))
  const name = NAMES.find((n) => n.re.test(words))
  const target = name ? { topic: name.place.topic, variant: name.place.variant || null, name: name.word } : null
  if (!found && !target) return null
  return { action: found ? found[0] : null, target, words }
}

// guesses = what the speech recognizer thinks was said, best first.
// The first guess that makes sense wins (so a mis-heard first guess can be saved by the second).
export function parseCommand(guesses) {
  for (const g of guesses) {
    const command = parseOne(g)
    if (command) return command
  }
  return null
}

export const HELP_TEXT =
  'Point at a part and say: what is this. ' +
  'Say menu to see all topics. ' +
  'Say a topic, like Earth, DNA, or the solar system, or a name, like caffeine, mitochondria or Saturn. ' +
  'You can also say: zoom in, zoom out, open it, close it, turn left, turn around, next, previous, and reset.'
