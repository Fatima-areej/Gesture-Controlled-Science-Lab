// Quiz mode: questions in a panel on the right, the 3D model stays on the left.
//
// Answering (every way gives the same result):
//   hand   point at an answer (or, in "find" questions, at the part on the model) and pinch.
//          The answer that counts is the one under the pointer just BEFORE the fingers started
//          closing (see input/pinchPicker.js).
//   model  during a quiz the model is LOCKED: a pinch only chooses. Hold up two fingers (a V) to
//          free it (then pinch turns it, like outside the quiz), show an open hand to lock it again.
//          (Not a fist: a pinch low in the camera picture can look like a fist.)
//   ring   a red ring around the pointer fills while the fingers close, and is full when it chooses
//   mouse  click an answer, or click the part on the model
//   keys   A-D or 1-4 answer, Enter = next, S = skip, Esc = stop the quiz
//   voice  "B", "option C", the answer itself ("mitochondria"), "this one" (find), "next", "skip",
//          "read the question", "stop quiz", "try again"
//
// Scoring: right the first time = 1 point, right on the second try = ½ point, otherwise 0.
// The best score of each quiz is remembered in the browser (localStorage).
import { setGlow } from '../scene/effects.js'
import { normalize, parseCommand } from '../voice/commands.js'
import { QUIZZES } from './questions.js'
import { PinchPicker } from '../input/pinchPicker.js'

export const QUIZ_SETTINGS = {
  questions: 8,       // questions per quiz (picked at random from the topic's list)
  shiftTime: 0.45,    // seconds for the model to slide aside when the panel opens
  // (how a pinch chooses, and its red ring: see PICK_SETTINGS in input/pinchPicker.js)
  freeHoldMs: 600,    // hold two fingers (V) this long to free the model
  lockHoldMs: 500,    // hold an open hand this long to lock it again
}

const LETTERS = ['A', 'B', 'C', 'D']
// What speech recognition writes when someone says a letter on its own
const SPOKEN_LETTERS = [
  ['a', 'ay', 'aye', 'eh', 'hey', 'one', '1', 'first'],
  ['b', 'be', 'bee', 'bea', 'two', '2', 'to', 'too', 'second'],
  ['c', 'see', 'sea', 'si', 'cee', 'three', '3', 'third'],
  ['d', 'dee', 'de', 'four', '4', 'for', 'fourth'],
]

const PLANETS = /^(mercury|venus|earth|mars|jupiter|saturn|uranus|neptune)/i

function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// "Electron · shell 2 (4 in this shell)" → "Electron",  "Nucleus: 6 protons, 6 neutrons" → "Nucleus"
function partName(part) {
  return part.userData.label.split('·')[0].split(':')[0].trim()
}

// "the nucleus", "the Golgi apparatus", "the Sun", "Mars"
function theName(name) {
  if (/^the /i.test(name)) return 'the ' + name.slice(4)
  if (PLANETS.test(name)) return name
  const word = /^[A-Z][a-z]/.test(name) && !/^Golgi/.test(name) ? name[0].toLowerCase() + name.slice(1) : name
  return 'the ' + word
}

function formatScore(score) {
  const whole = Math.floor(score)
  return score % 1 ? (whole ? `${whole}½` : '½') : String(whole)
}

function formatTime(seconds) {
  const s = Math.round(seconds)
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`
}

function el(tag, className, text) {
  const e = document.createElement(tag)
  if (className) e.className = className
  if (text !== undefined) e.textContent = text
  return e
}

export function hasQuiz(topic) {
  return !!QUIZZES[topic.name]
}

export function bestScore(topic) {
  const saved = localStorage.getItem('quiz-best:' + topic.name)
  return saved ? JSON.parse(saved) : null
}

// Did the person ask for a quiz? ("quiz me", "start the quiz", "test me")
export function wantsQuiz(guesses) {
  return guesses.some((g) => /\b(quiz|quizzes|test me)\b/.test(normalize(g)))
}

// app = { topics, getTopic, refresh, interaction, pointer, world, voice, reply, showMenu, onChange }
export class Quiz {
  constructor(app) {
    this.app = app
    this.active = false
    this.shift = 0 // 0..1: how far the model has slid aside for the panel
    this.reveal = [] // parts glowing to show the right answer
    this.picker = new PinchPicker() // point + pinch chooses (with the red ring)
    this.modelLocked = false  // true during a quiz until two fingers (V) free the model
    this.holdSince = 0        // when the fist / open hand that switches the lock started
    this.buildPanel()
    this.listenForClicks()
  }

  // ---------- Panel ----------

  buildPanel() {
    this.panel = el('aside', '')
    this.panel.id = 'quiz-panel'
    const head = el('div', 'qz-head')
    this.titleEl = el('span', 'qz-title')
    this.countEl = el('span', 'qz-count')
    const close = el('button', 'qz-close', '×')
    close.type = 'button'
    close.title = 'Stop the quiz (Esc)'
    close.addEventListener('click', () => this.stop())
    head.append(this.titleEl, this.countEl, close)
    this.progressEl = el('div', 'qz-progress')
    this.progressFill = el('span')
    this.progressEl.append(this.progressFill)
    // Is the model locked (pinch chooses) or free (pinch turns it)?
    this.modeEl = el('div', 'qz-mode')
    this.bodyEl = el('div', 'qz-body')
    this.panel.append(head, this.progressEl, this.modeEl, this.bodyEl)
    document.body.append(this.panel)
  }

  button(text, className, onClick) {
    const b = el('button', 'qz-button ' + (className || ''), text)
    b.type = 'button'
    b.dataset.pick = '' // can be chosen with a pinch
    b.addEventListener('click', onClick)
    return b
  }

  // ---------- Start / stop ----------

  start(topicIndex) {
    const { topics, interaction } = this.app
    const topic = topics[topicIndex]
    const def = QUIZZES[topic.name]
    if (!def) return false
    this.clearReveal()
    this.def = def
    this.topic = topic
    this.topicIndex = topicIndex

    // The view the questions are written for (e.g. the Carbon atom, the solar system overview)
    const variant = def.view.variant
    if (variant && topic.next) {
      const first = topic.subtitle
      for (let i = 0; i < 20 && !topic.subtitle.toLowerCase().startsWith(variant); i++) {
        topic.next()
        if (topic.subtitle === first) break
      }
    }
    interaction.reset()
    interaction.setPull(0)
    if (def.view.keepOpen) {
      // Open, from the same angle every time, for the whole quiz: open models stop spinning, so
      // the parts the questions ask for stay where they can be reached
      if (topic.next && topic.previous) {
        topic.next()
        topic.previous() // showing a view again resets its own slow spin
      }
      interaction.setPull(1)
    }

    this.list = shuffle(def.questions).slice(0, QUIZ_SETTINGS.questions).map((q) =>
      q.type === 'choice'
        ? { ...q, options: shuffle(q.options.map((text, k) => ({ text, right: k === 0 }))) }
        : { ...q }
    )
    this.index = 0
    this.score = 0
    this.results = [] // per question: { q, points, answer }
    this.startTime = performance.now()
    this.active = true
    this.picker.clear()
    this.setModelLocked(true)
    this.app.world.labelRenderer.domElement.style.display = 'none' // name tags would give answers away
    document.body.classList.add('quizzing')
    this.titleEl.textContent = def.title
    this.showQuestion()
    this.app.onChange()
    return true
  }

  // leaving = the topic is closing too (the model jumps back at once instead of sliding)
  stop({ leaving = false } = {}) {
    if (!this.active) return
    this.active = false
    this.clearReveal()
    this.picker.reset()
    this.app.pointer.cursorEl.classList.remove('over-card')
    this.modelLocked = false
    document.body.classList.remove('quizzing')
    if (this.def.view.keepOpen) this.app.interaction.setPull(0)
    this.question = null
    if (leaving) {
      this.shift = 0
      this.app.world.camera.clearViewOffset()
    } else {
      this.app.world.labelRenderer.domElement.style.display = ''
    }
    this.app.onChange()
  }

  // ---------- Questions ----------

  showQuestion() {
    const q = this.list[this.index]
    this.question = q
    this.picker.clear() // what was pointed at belongs to the old question
    this.tries = 0
    this.answered = false
    this.clearReveal()
    this.countEl.textContent = `Question ${this.index + 1} of ${this.list.length}`
    this.progressEl.hidden = false
    this.progressFill.style.width = `${(this.index / this.list.length) * 100}%`

    this.bodyEl.replaceChildren()
    this.bodyEl.scrollTop = 0
    this.bodyEl.append(el('p', 'qz-question', q.q))

    if (q.type === 'choice') {
      this.bodyEl.append(el('p', 'qz-how', 'Point at an answer and pinch, click it, or say its letter'))
      const options = el('div', 'qz-options')
      this.optionEls = q.options.map((option, k) => {
        const b = this.button('', 'qz-option', () => this.choose(k))
        b.append(el('kbd', '', LETTERS[k]), el('span', '', option.text))
        options.append(b)
        return b
      })
      this.bodyEl.append(options)
    } else {
      this.bodyEl.append(el('p', 'qz-how', 'Point at it on the model and pinch, or click it'))
    }
    // Skip / Next sit right under the answers, high up: near the bottom of the camera picture a
    // pinch can look like a fist. Skip on the left, Next on the right, so they never swap places.
    this.actionsEl = el('div', 'qz-actions')
    this.bodyEl.append(this.actionsEl)
    this.feedbackEl = el('div', 'qz-feedback')
    this.feedbackEl.hidden = true
    this.bodyEl.append(this.feedbackEl)
    this.showActions()
  }

  showActions() {
    this.actionsEl.replaceChildren()
    if (!this.answered) {
      this.actionsEl.append(this.button('Skip', 'qz-skip', () => this.skip()))
    } else {
      const last = this.index === this.list.length - 1
      this.actionsEl.append(this.button(last ? 'See my score ›' : 'Next question ›', 'qz-next', () => this.next()))
    }
  }

  feedback(kind, title, text) {
    this.feedbackEl.hidden = false
    this.feedbackEl.className = 'qz-feedback ' + kind
    this.feedbackEl.replaceChildren(el('strong', '', title))
    if (text) this.feedbackEl.append(el('span', '', ' ' + text))
    this.feedbackEl.scrollIntoView({ block: 'nearest' })
    this.app.reply(title)
  }

  // Answer k of a choice question
  choose(k) {
    const q = this.question
    if (!this.active || this.answered || !q || q.type !== 'choice') return
    const option = q.options[k]
    if (!option || this.optionEls[k].disabled) return
    if (option.right) {
      this.optionEls[k].classList.add('right')
      this.finish(this.tries === 0 ? 1 : 0.5, option.text)
      return
    }
    this.optionEls[k].classList.add('wrong')
    this.optionEls[k].disabled = true
    if (this.tries === 0) {
      this.tries = 1
      this.feedback('wrong', 'Not quite. Try once more.')
      return
    }
    const right = q.options.findIndex((o) => o.right)
    this.optionEls[right].classList.add('right')
    this.finish(0, q.options[right].text)
  }

  // A part was chosen on the model in a "find" question
  find(part) {
    const q = this.question
    if (!this.active || this.answered || !q || q.type !== 'find' || !part) return
    const name = partName(part)
    const isRight = q.answer.some((a) => name.toLowerCase().startsWith(a.toLowerCase()))
    if (isRight) {
      this.glow([part])
      this.finish(this.tries === 0 ? 1 : 0.5, name)
      return
    }
    if (this.tries === 0) {
      this.tries = 1
      this.feedback('wrong', `That is ${theName(name)}. Try once more.`)
      return
    }
    this.showRightPart()
    this.finish(0, q.answer[0], `That is ${theName(name)}.`)
  }

  // The right part(s) glow, so the person sees where it was
  showRightPart() {
    const q = this.question
    const found = []
    this.topic.root.traverse((obj) => {
      if (obj.userData.label && obj.visible && q.answer.some((a) => partName(obj).toLowerCase().startsWith(a.toLowerCase()))) found.push(obj)
    })
    this.glow(found)
  }

  glow(parts) {
    for (const p of parts) setGlow(p, true)
    this.reveal.push(...parts)
  }

  clearReveal() {
    for (const p of this.reveal) if (p !== this.app.pointer.hovered) setGlow(p, false)
    this.reveal = []
  }

  // The question is over: points 1, ½ or 0, then the explanation
  finish(points, answer, before = '') {
    this.answered = true
    this.score += points
    this.results.push({ q: this.question, points, answer })
    if (this.optionEls && this.question.type === 'choice') this.optionEls.forEach((b) => (b.disabled = true))
    const explain = this.question.explain
    if (points === 1) this.feedback('right', `Yes: ${answer}.`, explain)
    else if (points > 0) this.feedback('half', 'Correct, on the second try.', explain)
    else this.feedback('wrong', `${before ? before + ' ' : ''}The answer is: ${answer}.`, explain)
    this.showActions()
  }

  skip() {
    if (!this.active || this.answered) return
    const q = this.question
    let answer
    if (q.type === 'choice') {
      const right = q.options.findIndex((o) => o.right)
      this.optionEls[right].classList.add('right')
      answer = q.options[right].text
    } else {
      this.showRightPart()
      answer = q.answer[0]
    }
    this.answered = true
    this.results.push({ q, points: 0, answer, skipped: true })
    if (this.optionEls && q.type === 'choice') this.optionEls.forEach((b) => (b.disabled = true))
    this.feedback('wrong', `Skipped. The answer is: ${answer}.`, q.explain)
    this.showActions()
  }

  next() {
    if (!this.active || !this.answered) return
    this.index++
    if (this.index >= this.list.length) this.showResults()
    else this.showQuestion()
  }

  // ---------- Score card ----------

  showResults() {
    this.question = null
    this.picker.clear()
    this.clearReveal()
    const total = this.list.length
    const seconds = (performance.now() - this.startTime) / 1000
    const key = 'quiz-best:' + this.topic.name
    const before = bestScore(this.topic)
    const isBest = !before || this.score > before.score || (this.score === before.score && seconds < before.seconds)
    if (isBest) localStorage.setItem(key, JSON.stringify({ score: this.score, total, seconds }))

    this.countEl.textContent = 'Finished'
    this.progressFill.style.width = '100%'
    this.bodyEl.replaceChildren()
    this.bodyEl.scrollTop = 0

    const card = el('div', 'qz-results')
    const ratio = this.score / total
    const verdict = ratio >= 0.9 ? 'Excellent!' : ratio >= 0.7 ? 'Well done!' : ratio >= 0.5 ? 'Good start' : 'Keep exploring'
    card.append(el('div', 'qz-verdict', verdict))
    const big = el('div', 'qz-score')
    big.append(el('span', 'qz-got', formatScore(this.score)), el('span', 'qz-of', ` / ${total}`))
    card.append(big)
    const meta = el('div', 'qz-meta', formatTime(seconds))
    if (isBest && before) meta.append(el('b', '', ' · new best score!'))
    else if (before) meta.append(el('span', '', ` · best: ${formatScore(before.score)} / ${before.total}`))
    card.append(meta)
    // the buttons right under the score, before the list (high up, see showActions)
    const actions = el('div', 'qz-actions qz-end')
    actions.append(
      this.button('Try again', 'qz-again', () => this.start(this.topicIndex)),
      this.button('Explore', 'qz-explore', () => this.stop()),
      this.button('All topics', 'qz-menu', () => this.app.showMenu())
    )
    card.append(actions)

    const missed = this.results.filter((r) => r.points < 1)
    if (missed.length) {
      card.append(el('div', 'qz-subhead', 'Worth another look'))
      const list = el('ul', 'qz-missed')
      for (const r of missed) {
        const li = el('li')
        li.append(el('span', '', r.q.q), el('b', '', r.answer))
        list.append(li)
      }
      card.append(list)
    } else {
      card.append(el('p', 'qz-perfect', 'Every question right the first time.'))
    }
    this.bodyEl.append(card)
    this.app.reply(`You scored ${formatScore(this.score)} out of ${total}`)
  }

  // ---------- Mouse: click a part on the model ----------

  listenForClicks() {
    const container = document.getElementById('scene-container')
    let down = null
    container.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, part: this.app.pointer.hovered }
    })
    container.addEventListener('pointerup', (e) => {
      if (!down) return
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
      const part = down.part
      down = null
      if (moved < 6 && part) this.find(part) // a click, not a drag to turn the model
    })
  }

  // ---------- Keyboard (returns true if the key was used) ----------

  key(e) {
    if (!this.active) return false
    const k = e.key.toLowerCase()
    if (e.key === 'Escape') {
      this.stop()
      return true
    }
    if (!this.question) return ['1', '2', '3', '4', '5', '6', '7', 'arrowleft', 'arrowright'].includes(k) // score card
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      this.next()
      return true
    }
    if (k === 's') {
      this.skip()
      return true
    }
    const letter = 'abcd'.indexOf(k)
    const number = '1234'.indexOf(k)
    if ((letter >= 0 || number >= 0) && this.question.type === 'choice') {
      this.choose(Math.max(letter, number))
      return true
    }
    // other number keys and ← → would change the topic or the model under the question
    return ['1', '2', '3', '4', '5', '6', '7', 'arrowleft', 'arrowright'].includes(k)
  }

  // ---------- Voice (returns true if the sentence was for the quiz) ----------

  onHeard(guesses) {
    if (!this.active) return false
    const words = guesses.map(normalize)
    const said = (re) => words.some((w) => re.test(w))

    if (said(/\b(stop|end|quit|exit|cancel|close|leave) (the |this )?(quiz|test)\b/)) {
      this.stop()
      this.app.reply('Quiz stopped')
      return true
    }
    if (!this.question) {
      // score card
      if (said(/\b(try again|again|restart|retry|one more time)\b/)) this.start(this.topicIndex)
      else if (said(/\b(explore|done|finish|close)\b/)) this.stop()
      else return false
      return true
    }
    if (said(/\b(repeat|read|say) (it|that|again|the question|question)\b|^(repeat|read it|what was the question)$/)) {
      this.app.voice.say(this.question.q)
      return true
    }
    if (said(/\b(next|next question|continue|go on|move on)\b/)) {
      if (this.answered) this.next()
      else this.app.reply('Answer first, or say "skip"')
      return true
    }
    if (said(/\bskip\b/)) {
      this.skip()
      return true
    }
    // "What is this?" would be a hint: never answered during the quiz
    const command = parseCommand(guesses)
    if (command && command.action === 'describe') {
      this.app.reply('No hints during the quiz')
      return true
    }
    if (this.question.type === 'find' && said(/\b(this|that|here|this one|that one|it s this|it is this)\b/)) {
      const part = this.app.pointer.recentPart(1500)
      if (part) this.find(part)
      else this.app.reply('Point at a part first, then say "this one"')
      return true
    }
    if (this.question.type === 'choice' && !this.answered) {
      const k = this.letterFrom(words)
      if (k >= 0) {
        this.choose(k)
        return true
      }
    }
    // Other commands: hints and moving away are not allowed, turning / zooming the model is
    if (command && (command.action === 'next' || command.action === 'previous')) {
      this.app.reply('Say "next" after answering')
      return true
    }
    if (command && command.target) {
      this.app.reply('Finish the quiz first, or say "stop quiz"')
      return true
    }
    return false
  }

  // "B", "option b", "answer see", "mitochondria" → which option (or -1)
  letterFrom(words) {
    const q = this.question
    // Saying an answer exactly wins first: "2" means the answer "2", not the second option
    const NUMBER_WORDS = { zero: '0', one: '1', two: '2', three: '3', four: '4', eight: '8', sixteen: '16', eighteen: '18' }
    const plain = (t) => normalize(t).replace(/^(the|a|an|it s|its|it is|i think) /, '').split(' ').map((x) => NUMBER_WORDS[x] || x).join(' ')
    for (const w of words) {
      const k = q.options.findIndex((o) => plain(o.text) === plain(w))
      if (k >= 0) return k
    }
    for (const w of words) {
      const m = w.match(/^(?:(?:option|answer|letter|choice|number|it s|its|it is|i think|i say)\s+)?(\w+)$/)
      if (m) {
        const k = SPOKEN_LETTERS.findIndex((list) => list.includes(m[1]))
        if (k >= 0 && k < q.options.length) return k
      }
    }
    // The answer itself: "the nucleolus", "venus"
    const texts = q.options.map((o) => normalize(o.text).replace(/^(the|a|an) /, ''))
    for (const w of words) {
      const said = w.replace(/^(the|a|an|it s|its|it is|i think) /, '')
      const hits = texts.map((t, k) => (said.includes(t) || (said.length >= 4 && t.includes(said)) ? k : -1)).filter((k) => k >= 0)
      if (hits.length === 1) return hits[0]
    }
    return -1
  }

  // ---------- Every frame ----------

  update(dt) {
    const { world, pointer } = this.app

    // The model slides aside to make room for the panel (the camera's view is moved, not the model)
    const goal = this.active ? 1 : 0
    if (this.shift !== goal) {
      const step = dt / QUIZ_SETTINGS.shiftTime
      this.shift = goal > this.shift ? Math.min(goal, this.shift + step) : Math.max(goal, this.shift - step)
    }
    if (this.shift > 0) {
      const w = window.innerWidth
      const h = window.innerHeight
      const eased = this.shift * this.shift * (3 - 2 * this.shift)
      // centre the model in the space left of the panel
      const room = Math.max(0, w - this.panel.offsetLeft)
      world.camera.setViewOffset(w, h, (eased * room) / 2, 0, w, h)
    } else if (world.camera.view && world.camera.view.enabled) {
      world.camera.clearViewOffset()
    }

    pointer.labelsHidden = this.active // the pointer's name card would give answers away
  }

  // ---------- Hands (called on every camera frame while a quiz runs) ----------

  setModelLocked(locked) {
    this.modelLocked = locked
    if (locked) {
      this.app.interaction.stop() // let go of the model, and stop it spinning
      this.app.interaction.spin = { x: 0, y: 0, z: 0 }
    }
    this.panel.classList.toggle('model-free', !locked)
    this.showMode()
  }

  showMode(holding = '') {
    this.modeEl.textContent = holding ||
      (this.modelLocked
        ? 'Model locked: pinch chooses. Hold up two fingers (V) to turn the model.'
        : 'Model free: pinch turns it. Show an open hand to choose again.')
  }

  onHands(hands) {
    if (!this.active) return
    this.updateLock(hands, performance.now())
    // over the white card the pointer turns dark (it is white on the solar system page)
    const pos = this.app.pointer.handPos
    this.app.pointer.cursorEl.classList.toggle('over-card', !!pos && this.inPanel(pos))
    // A pinch chooses only while the model is locked (when it is free, the pinch turns it)
    // (the buttons at the top, All topics / Settings, can always be pinched)
    const chosen = this.picker.onHands(hands, pos, (p) => this.targetAt(p), this.modelLocked || this.overHeader(pos))
    // a pinch that starts on a button at the top never turns the model
    const pinching = hands.some((h) => h.gesture === 'pinch')
    const onHeader = (chosen instanceof Element && chosen.closest('#topic-card')) || this.headerButtonAt(pos)
    if (pinching && !this.headerPinching && onHeader) this.headerBlock = true
    if (!pinching) this.headerBlock = false
    this.headerPinching = pinching
    if (chosen instanceof Element) chosen.click()
    else if (chosen) this.find(chosen)
  }

  inPanel(pos) {
    const r = this.panel.getBoundingClientRect()
    const x = pos.x * window.innerWidth
    const y = pos.y * window.innerHeight
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }

  headerButtonAt(pos) {
    if (!pos) return null
    const under = document.elementFromPoint(pos.x * window.innerWidth, pos.y * window.innerHeight)
    const button = under && under.closest('#topic-card [data-pick]')
    return button && !button.disabled ? button : null
  }

  overHeader(pos) {
    return !!this.headerButtonAt(pos) || !!(this.picker.lockEl && this.picker.lockEl.closest('#topic-card'))
  }

  // What a pinch at pos would choose: an answer button, a button at the top, or (find questions) a part
  targetAt(pos) {
    const header = this.headerButtonAt(pos)
    if (header) return header
    const under = document.elementFromPoint(pos.x * window.innerWidth, pos.y * window.innerHeight)
    const inPanel = under && under.closest('#quiz-panel')
    if (inPanel) {
      const button = under.closest('[data-pick]')
      return button && !button.disabled ? button : null
    }
    const part = this.app.pointer.hovered
    if (part && this.question && this.question.type === 'find' && !this.answered) return part
    return null
  }

  // Hold up two fingers, a V (one hand) → model free. Hold an open hand (one open hand) → locked.
  // Not a fist: a pinch low in the camera picture is sometimes seen as a fist.
  // (Two fists still go back to the menu; two open hands still pull the model apart.)
  updateLock(hands, now) {
    const s = QUIZ_SETTINGS
    const fists = hands.filter((h) => h.gesture === 'fist').length
    const open = hands.filter((h) => h.gesture === 'open').length
    const peace = hands.filter((h) => h.gesture === 'peace').length
    let wanted = null
    if (this.modelLocked && peace === 1 && hands.length === 1) wanted = 'free'
    if (!this.modelLocked && open === 1 && fists === 0) wanted = 'lock'
    if (wanted !== this.holdWanted) {
      this.holdWanted = wanted
      this.holdSince = now
      this.showMode()
      return
    }
    if (!wanted) return
    const need = wanted === 'free' ? s.freeHoldMs : s.lockHoldMs
    if (now - this.holdSince >= need) {
      this.holdWanted = null
      this.setModelLocked(wanted === 'lock')
    } else {
      this.showMode(wanted === 'free' ? 'Keep the two fingers up to free the model…' : 'Keep the hand open to lock the model…')
    }
  }
}
