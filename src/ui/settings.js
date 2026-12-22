// Settings: an index card with two pages.
//   Hands  — tune the hand controls to your own hands
//   Seeing — accessibility: high contrast, text size, pointer size, colour-blind safe, easy-to-read font
//
// The default choice is always the app's own tuning and look, so nothing changes unless the person
// changes it. Choices are saved in the browser (localStorage).
// It works with every input: pinch a choice or a page tab (point + pinch, with the red ring), click it,
// press Tab to change page, 1-6 to pick a row and ← → to change it, or say "settings" / "close settings".
// A live "hand check" shows what the camera sees, and how far the fingers are from a pinch.
import { POINTER_SETTINGS } from '../scene/pointer.js'
import { HAND_CURSOR_SETTINGS } from '../input/handCursor.js'
import { STICKY_SETTINGS } from '../input/sticky.js'
import { GESTURE_SETTINGS } from '../gestures/detector.js'
import { PICK_SETTINGS, PinchPicker } from '../input/pinchPicker.js'
import { QUIZ_SETTINGS } from '../quiz/quiz.js'
import { setHighContrast, setTextScale, setPointerScale, setColorSafe, setEasyFont } from './a11y.js'

const STORAGE_KEY = 'science-lab-settings'

// What each choice sets. The middle value is the app's own tuning.
// app = { appSettings, voice } (passed in, to avoid importing main.js)
const OPTIONS = [
  {
    id: 'speed',
    title: 'Pointer speed',
    help: 'How far the pointer moves when the hand moves',
    choices: [['slower', 'Slower'], ['normal', 'Normal'], ['faster', 'Faster']],
    apply(v) {
      // margin = the edge of the camera picture that is not used: bigger = the pointer moves faster
      const margin = { slower: 0.03, normal: 0.1, faster: 0.15 }[v]
      POINTER_SETTINGS.margin = margin
      HAND_CURSOR_SETTINGS.margin = margin
    },
  },
  {
    id: 'steady',
    title: 'Pointer steadiness',
    help: 'Steadier hides hand shake, quicker follows faster',
    choices: [['quick', 'Quicker'], ['normal', 'Normal'], ['steady', 'Steadier']],
    apply(v) {
      const smoothing = { quick: 0.35, normal: 0.5, steady: 0.65 }[v]
      POINTER_SETTINGS.smoothing = smoothing
      HAND_CURSOR_SETTINGS.smoothing = smoothing
    },
  },
  {
    id: 'sticky',
    title: 'Sticky buttons',
    help: 'The pointer slows down over things you can choose',
    choices: [['off', 'Off'], ['normal', 'Normal'], ['strong', 'Strong']],
    apply(v) {
      STICKY_SETTINGS.minGain = { off: 1, normal: 0.4, strong: 0.25 }[v]
      STICKY_SETTINGS.partGain = { off: 1, normal: 0.7, strong: 0.55 }[v]
    },
  },
  {
    id: 'pinch',
    title: 'Pinch sensitivity',
    help: 'How close thumb and finger must get (watch the bar below)',
    choices: [['easy', 'Easier'], ['normal', 'Normal'], ['strict', 'Stricter']],
    apply(v) {
      const start = { easy: 0.3, normal: 0.25, strict: 0.2 }[v]
      GESTURE_SETTINGS.pinchDistance = start
      GESTURE_SETTINGS.pinchRelease = Math.round((start + 0.15) * 100) / 100 // the gap between the two stops flickering
      PICK_SETTINGS.pinchLevel = start // the red ring is full exactly when the pinch starts
    },
  },
  {
    id: 'hold',
    title: 'Hold times',
    help: 'Two fists (menu), two fingers and open hand (quiz)',
    choices: [['short', 'Short'], ['normal', 'Normal'], ['long', 'Long']],
    apply(v, app) {
      const k = { short: 0.7, normal: 1, long: 1.6 }[v]
      app.appSettings.fistHold = 0.7 * k
      QUIZ_SETTINGS.freeHoldMs = 600 * k
      QUIZ_SETTINGS.lockHoldMs = 500 * k
    },
  },
  {
    id: 'speak',
    title: 'Read answers aloud',
    help: 'The app speaks its answers (the voice card always shows them)',
    choices: [['on', 'On'], ['off', 'Off']],
    defaultValue: 'on',
    apply(v, app) {
      app.voice.muted = v === 'off'
    },
  },

  // ----- "Seeing" tab: accessibility. Normal = the app's own look. -----
  {
    id: 'contrast',
    tab: 'seeing',
    title: 'High contrast',
    help: 'Light: white page, black text. Dark: black page, white and yellow text',
    choices: [['normal', 'Off'], ['light', 'Light'], ['dark', 'Dark']],
    apply(v) {
      setHighContrast(v === 'normal' ? null : v)
    },
  },
  {
    id: 'text',
    tab: 'seeing',
    title: 'Text size',
    help: 'Bigger words on every card, label and button',
    choices: [['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']],
    apply(v) {
      setTextScale({ normal: 1, large: 1.2, xl: 1.4 }[v])
    },
  },
  {
    id: 'pointer',
    tab: 'seeing',
    title: 'Pointer size',
    help: 'A bigger finger pointer, and a brighter glow on the part it points at',
    choices: [['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']],
    apply(v) {
      setPointerScale({ normal: 1, large: 1.5, xl: 2 }[v], { normal: 1, large: 1.6, xl: 2.2 }[v])
    },
  },
  {
    id: 'colors',
    tab: 'seeing',
    title: 'Colour-blind safe',
    help: 'Blue and orange colours, marks on right and wrong answers, DNA letters always shown',
    choices: [['normal', 'Off'], ['safe', 'On']],
    apply(v) {
      setColorSafe(v === 'safe')
    },
  },
  {
    id: 'font',
    tab: 'seeing',
    title: 'Easy-to-read font',
    help: 'A clear, evenly spaced font in place of the handwriting',
    choices: [['normal', 'Off'], ['easy', 'On']],
    apply(v) {
      setEasyFont(v === 'easy')
    },
  },
]

const TABS = [
  { id: 'hands', title: 'Hands', sub: 'Tune the hand controls to your hands' },
  { id: 'seeing', title: 'Seeing', sub: 'Make the screen easier to see and read' },
]
const tabOf = (o) => o.tab || 'hands'

const defaultOf = (o) => o.defaultValue || 'normal'

function el(tag, className, text) {
  const e = document.createElement(tag)
  if (className) e.className = className
  if (text !== undefined) e.textContent = text
  return e
}

const GESTURE_NAMES = { point: 'pointing', pinch: 'pinch', open: 'open hand', fist: 'fist', peace: 'two fingers', none: '…' }

// app = { appSettings, voice, pointer, reply }
export class Settings {
  constructor(app) {
    this.app = app
    this.isOpen = false
    this.row = 0 // keyboard: the row ← → changes
    this.picker = new PinchPicker()
    this.values = {}
    let saved = {}
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}
    } catch {
      saved = {}
    }
    if (saved.contrast === 'high') saved.contrast = 'light' // (high contrast used to be just On / Off)
    for (const o of OPTIONS) {
      const v = saved[o.id]
      this.values[o.id] = o.choices.some(([id]) => id === v) ? v : defaultOf(o)
      o.apply(this.values[o.id], app)
    }
    this.build()
  }

  // ---------- The card ----------

  build() {
    this.backdrop = el('div', '')
    this.backdrop.id = 'settings'
    this.backdrop.addEventListener('click', (e) => e.target === this.backdrop && this.close())
    const card = el('section', 'st-card')
    this.card = card
    const head = el('div', 'st-head')
    this.subEl = el('span', 'st-sub', '')
    head.append(el('h2', '', 'Settings'), this.subEl)
    const close = el('button', 'st-close', '×')
    close.type = 'button'
    close.title = 'Close (Esc)'
    close.dataset.pick = ''
    close.dataset.hand = ''
    close.addEventListener('click', () => this.close())
    head.append(close)
    card.append(head)

    // Two pages: Hands (the hand controls) and Seeing (accessibility). Big tabs, easy to pinch.
    const tabs = el('div', 'st-tabs')
    this.tabButtons = TABS.map((t) => {
      const b = el('button', 'st-tab', t.title)
      b.type = 'button'
      b.dataset.pick = ''
      b.dataset.hand = ''
      b.addEventListener('click', () => this.showTab(t.id))
      tabs.append(b)
      return { id: t.id, b }
    })
    card.append(tabs)

    this.rows = OPTIONS.map((o) => {
      const row = el('div', 'st-row')
      const text = el('div', 'st-text')
      const title = el('div', 'st-title')
      const number = OPTIONS.filter((x) => tabOf(x) === tabOf(o)).indexOf(o) + 1 // keys 1-6 on each page
      title.append(el('kbd', '', String(number)), document.createTextNode(o.title))
      text.append(title, el('div', 'st-help', o.help))
      const group = el('div', 'st-choices')
      const buttons = o.choices.map(([id, label]) => {
        const b = el('button', 'st-choice', label)
        b.type = 'button'
        b.dataset.pick = '' // pinch (topic, compare)
        b.dataset.hand = '' // pinch (menu)
        b.addEventListener('click', () => this.set(o.id, id))
        group.append(b)
        return { id, b }
      })
      row.append(text, group)
      card.append(row)
      return { row, buttons }
    })

    // Hand check: what the camera sees, and the pinch gap against the pinch line
    const check = el('div', 'st-check')
    check.append(el('div', 'st-check-title', 'Hand check'))
    this.checkEl = el('div', 'st-hands', 'Show a hand to the camera')
    check.append(this.checkEl)
    card.append(check)
    this.checkBox = check

    const foot = el('div', 'st-foot')
    const reset = el('button', 'st-reset', 'Back to defaults')
    reset.type = 'button'
    reset.dataset.pick = ''
    reset.dataset.hand = ''
    reset.addEventListener('click', () => this.reset())
    foot.append(el('span', 'st-keys', 'Pinch or click a choice · Tab changes page · keys 1-6 and ← → · Esc closes'), reset)
    card.append(foot)

    this.backdrop.append(card)
    document.body.append(this.backdrop)
    this.tab = 'hands'
    this.render()
  }

  // The options on the page that is showing
  visible() {
    return OPTIONS.filter((o) => tabOf(o) === this.tab)
  }

  showTab(id) {
    if (!TABS.some((t) => t.id === id) || id === this.tab) return
    this.tab = id
    this.row = 0
    this.render()
  }

  render() {
    const shown = this.visible()
    OPTIONS.forEach((o, i) => {
      for (const { id, b } of this.rows[i].buttons) {
        b.classList.toggle('active', this.values[o.id] === id)
        b.classList.toggle('default', id === defaultOf(o))
      }
      this.rows[i].row.hidden = tabOf(o) !== this.tab
      this.rows[i].row.classList.toggle('focus', o === shown[this.row])
    })
    for (const { id, b } of this.tabButtons) b.classList.toggle('active', id === this.tab)
    this.subEl.textContent = TABS.find((t) => t.id === this.tab).sub
    this.checkBox.hidden = this.tab !== 'hands' // the hand check belongs to the hand controls
  }

  set(id, value) {
    const o = OPTIONS.find((x) => x.id === id)
    if (!o || !o.choices.some(([c]) => c === value)) return
    this.values[id] = value
    o.apply(value, this.app)
    this.tab = tabOf(o)
    this.row = this.visible().indexOf(o)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.values))
    this.render()
    const label = o.choices.find(([c]) => c === value)[1]
    this.app.reply(`${o.title}: ${label}`)
  }

  reset() {
    for (const o of OPTIONS) {
      this.values[o.id] = defaultOf(o)
      o.apply(this.values[o.id], this.app)
    }
    localStorage.removeItem(STORAGE_KEY)
    this.render()
    this.app.reply('Settings back to normal')
  }

  // ---------- Open / close ----------

  open() {
    if (this.isOpen) return
    this.isOpen = true
    this.picker.clear()
    document.body.classList.add('settings-open')
    this.app.reply('Settings')
  }

  close() {
    if (!this.isOpen) return
    this.isOpen = false
    this.picker.reset()
    this.app.pointer.cursorEl.classList.remove('over-card')
    document.body.classList.remove('settings-open')
  }

  toggle() {
    if (this.isOpen) this.close()
    else this.open()
  }

  // ---------- Hands (every camera frame while open, in a topic or compare mode) ----------

  // pos = the hand pointer, or null. In the menu the menu's own hand cursor clicks (data-hand).
  onHands(hands, pos) {
    if (!this.isOpen) return
    if (pos !== undefined) {
      this.app.pointer.cursorEl.classList.toggle('over-card', !!pos && this.inCard(pos))
      const chosen = this.picker.onHands(hands, pos, (p) => {
        const under = document.elementFromPoint(p.x * window.innerWidth, p.y * window.innerHeight)
        const pick = under && under.closest('#settings [data-pick]')
        return pick && !pick.disabled ? pick : null
      })
      if (chosen) chosen.click()
    }
    this.showHands(hands)
  }

  inCard(pos) {
    const r = this.card.getBoundingClientRect()
    const x = pos.x * window.innerWidth
    const y = pos.y * window.innerHeight
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }

  // One line per hand: its gesture, and a bar of the thumb-index gap with the pinch line on it
  showHands(hands) {
    if (!hands.length) {
      if (this.checkEl.dataset.empty !== '1') {
        this.checkEl.dataset.empty = '1'
        this.checkEl.dataset.key = '' // the hand lines are gone: build them again next time
        this.checkEl.textContent = 'Show a hand to the camera'
      }
      return
    }
    this.checkEl.dataset.empty = ''
    const scale = 0.8 // the bar is 0.8 hand sizes long
    const line = (GESTURE_SETTINGS.pinchDistance / scale) * 100
    const key = hands.map((h) => h.side).join()
    if (this.checkEl.dataset.key !== key) {
      this.checkEl.dataset.key = key
      this.checkEl.replaceChildren(
        ...hands.map(() => {
          const r = el('div', 'st-hand')
          const bar = el('div', 'st-gap')
          bar.append(el('i'), el('b'))
          r.append(el('span', 'st-hand-name'), bar, el('span', 'st-hand-gesture'))
          return r
        })
      )
    }
    hands.forEach((h, i) => {
      const r = this.checkEl.children[i]
      const gap = h.measures ? h.measures.gap2D : 1
      r.children[0].textContent = h.side
      const fill = r.children[1].children[0]
      fill.style.width = `${Math.min(100, (gap / scale) * 100)}%`
      r.children[1].children[1].style.left = `${line}%`
      r.children[1].classList.toggle('pinching', h.gesture === 'pinch')
      r.children[2].textContent = GESTURE_NAMES[h.gesture] || '…'
    })
  }

  // ---------- Keyboard (returns true if the key was used) ----------

  key(e) {
    if (!this.isOpen) return false
    if (e.key === 'Escape') {
      this.close()
      return true
    }
    if (e.key === 'Tab') {
      e.preventDefault() // (the browser would move the focus instead)
      this.showTab(this.tab === 'hands' ? 'seeing' : 'hands')
      return true
    }
    const shown = this.visible()
    const n = parseInt(e.key)
    if (n >= 1 && n <= shown.length) {
      this.row = n - 1
      this.render()
      return true
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      this.row = (this.row + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length
      this.render()
      return true
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const o = shown[this.row]
      const k = o.choices.findIndex(([id]) => id === this.values[o.id])
      const next = Math.min(o.choices.length - 1, Math.max(0, k + (e.key === 'ArrowRight' ? 1 : -1)))
      this.set(o.id, o.choices[next][0])
      return true
    }
    return e.key !== 'm' && e.key !== 'M' // everything else waits until the card is closed (M = mic still works)
  }
}

// Did the person ask for the settings? → 'open', 'close' or null
export function settingsWords(text) {
  if (/\b(close|hide|exit|done with|leave) (the )?settings\b/.test(text)) return 'close'
  if (/\b(settings|options|preferences)\b/.test(text)) return 'open'
  return null
}
