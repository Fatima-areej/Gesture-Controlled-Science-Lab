// Carries out spoken commands in the app. This is where voice and gestures meet:
// "what is this?" uses the part the finger is pointing at (or pointed at a moment ago).
import { setGlow } from '../scene/effects.js'
import { parseCommand, HELP_TEXT } from './commands.js'

export const VOICE_SETTINGS = {
  pointMemory: 3000, // ms: "this" can mean a part pointed at up to 3 s before the sentence ended
  zoomStep: 1.5,     // "zoom in" = 1.5× bigger
  spinKick: 0.09,    // "turn left": start speed of the turn (it slows down by itself)
  turnAroundKick: 0.25, // about half a turn
}

// Text for the voice: "C₈H₁₀N₄O₂ · 7 of 10" → "C8H10N4O2, 7 of 10"
function speakable(text) {
  return text
    .replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080))
    .replace(/\s*·\s*/g, ', ')
    .replace(/×/g, 'times')
    .replace(/→/g, 'to')
}

// app = { topics, getTopic, switchTopic, refresh, interaction, pointer,
//         mode, start, openTopic, showMenu }   (mode() = 'intro', 'menu', 'topic' or a move between them)
// voice = Voice (for speaking), show = { heard, reply } (writes on the voice card)
export function createVoiceControl(app, voice, show) {
  const { interaction, pointer, topics } = app

  // Say it and write it
  function answer(text, { speak = true, onEnd } = {}) {
    show.reply(text)
    if (speak) voice.say(speakable(text), onEnd)
  }

  // The part being talked about glows while its answer is read out, even after the hand
  // is lowered, so it is clear which part the voice means.
  let spokenPart = null
  function highlight(part) {
    if (spokenPart && spokenPart !== pointer.hovered) setGlow(spokenPart, false)
    spokenPart = part
    if (part) setGlow(part, true)
  }

  function startsWith(topic, variant) {
    return topic.subtitle.toLowerCase().startsWith(variant)
  }

  function isShowing(target) {
    const topic = app.getTopic()
    return (
      app.mode() === 'topic' &&
      topic === topics[target.topic] &&
      (!target.variant || startsWith(topic, target.variant))
    )
  }

  // Switch topic (from the menu or front page: it grows out of its card),
  // then step through its variants (← →) until the subtitle matches. Returns the topic.
  function goTo(target) {
    app.switchTopic(target.topic)
    const topic = topics[target.topic]
    if (target.variant && topic.next) {
      const first = topic.subtitle
      for (let i = 0; i < 20 && !startsWith(topic, target.variant); i++) {
        topic.next()
        if (topic.subtitle === first) break // went all the way round: not found
      }
    }
    app.refresh()
    return topic
  }

  function describeTopic(topic = app.getTopic()) {
    const note = topic.legend && topic.legend.note ? ' ' + topic.legend.note + '.' : ''
    const subtitle = topic.subtitle.replace(/\s*·\s*\d+ of \d+$/, '') // drop "· 2 of 7"
    answer(`${topic.name}: ${subtitle}.${note}`)
  }

  function describePart(part) {
    const { label, details = [] } = part.userData
    highlight(part)
    answer([label, ...details].join('. ') + '.', {
      onEnd: () => spokenPart === part && highlight(null),
    })
  }

  function zoomBy(factor) {
    if (!interaction.zoomBy(factor)) answer(factor > 1 ? 'That is as big as it gets' : 'That is as small as it gets')
    else show.reply(factor > 1 ? 'Zooming in' : 'Zooming out')
  }

  function kick(axis, speed) {
    interaction.spin[axis] = speed
    show.reply('Turning')
  }

  const ACTIONS = {
    describe() {
      const part = pointer.recentPart(VOICE_SETTINGS.pointMemory)
      if (part) describePart(part)
      else describeTopic()
    },
    help: () => answer(HELP_TEXT + (app.helpExtra ? ' ' + app.helpExtra() : '')),
    quiet() {
      voice.hush()
      interaction.spin = { x: 0, y: 0, z: 0 }
      show.reply('OK')
    },
    stopSpin() {
      interaction.spin = { x: 0, y: 0, z: 0 }
      show.reply('Stopped')
    },
    reset() {
      interaction.reset()
      show.reply('View reset')
    },
    zoomIn: () => zoomBy(VOICE_SETTINGS.zoomStep),
    zoomOut: () => zoomBy(1 / VOICE_SETTINGS.zoomStep),
    open() {
      interaction.setPull(1)
      show.reply('Opening: ' + app.getTopic().pullHint)
    },
    close() {
      interaction.setPull(0)
      show.reply('Closing')
    },
    faster() {
      interaction.setPull(interaction.targetPull + 0.34)
      show.reply(app.getTopic().theme === 'space' ? 'Speeding up time' : 'Opening more')
    },
    slower() {
      interaction.setPull(interaction.targetPull - 0.34)
      show.reply(app.getTopic().theme === 'space' ? 'Slowing down time' : 'Closing a bit')
    },
    spinLeft: () => kick('y', -VOICE_SETTINGS.spinKick),
    spinRight: () => kick('y', VOICE_SETTINGS.spinKick),
    spinUp: () => kick('x', -VOICE_SETTINGS.spinKick),
    spinDown: () => kick('x', VOICE_SETTINGS.spinKick),
    turnAround: () => kick('y', VOICE_SETTINGS.turnAroundKick),
    next: () => step('next'),
    previous: () => step('previous'),
    menu() {
      app.showMenu()
      show.reply('All topics')
    },
    start: () => show.reply('Already started. Say "menu" to see all topics'),
  }

  // On the front page and the menu only a few commands make sense
  function onScreen(action) {
    const intro = app.mode() === 'intro'
    if (action === 'start' && intro) {
      app.start()
      show.reply('Starting')
    } else if (action === 'help' || action === 'quiet') {
      ACTIONS[action]()
    } else if (action === 'describe' && intro) {
      answer('Welcome to Science Lab. Say start, or point at the Start button and pinch.')
    } else {
      answer('Choose a topic first: say its name, like DNA or the solar system.')
    }
  }

  function step(direction) {
    const topic = app.getTopic()
    if (!topic[direction]) {
      answer(`${topic.name} has only one view`)
      return
    }
    topic[direction]()
    app.refresh()
    answer(topic.subtitle.split('·')[0].trim())
  }

  // Called with the recognizer's guesses for one finished sentence.
  // Returns false if it was not understood (app.onUnknown may still handle it: the AI helper).
  return function onHeard(guesses) {
    highlight(null) // a new sentence: the old answer is over
    show.heard(guesses[0])
    const command = parseCommand(guesses)
    if (!command) {
      if (app.onUnknown && app.onUnknown(guesses)) return true
      show.reply('Not sure what you mean. Say "help"')
      return false
    }

    const { action, target } = command
    // A name that is not on screen yet: go there first ("show me caffeine", "what is DNA?")
    if (target && !isShowing(target)) {
      const topic = goTo(target)
      if (action === 'describe') describeTopic(topic)
      else answer(target.variant ? topic.subtitle.split('·')[0].trim() : topic.name)
      return true
    }
    if (app.mode() !== 'topic') {
      onScreen(action)
      return true
    }
    // A name that is already on screen: "what is caffeine?" while caffeine is shown
    if (target && action === 'describe') {
      describeTopic()
      return true
    }
    if (action) ACTIONS[action]()
    else show.reply(`Already showing ${target.name}`)
    return true
  }
}
