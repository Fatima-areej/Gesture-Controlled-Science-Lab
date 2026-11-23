// Everything on screen that is not 3D: page heading, tabs, sticky note, guide card, photo caption.
const $ = (id) => document.getElementById(id)
const pageEl = $('topic-page')
const topicNameEl = $('topic-name')
const topicSubtitleEl = $('topic-subtitle')
const variantKeysEl = $('variant-keys')
const tabsEl = $('topic-tabs')
const legendEl = $('legend')
const hintEl = $('hint-text')
const meterEl = $('pull-meter')
const fillEl = $('pull-fill')
const badgeEl = $('tracking-badge')

// Paper tab colors, one per topic
const TAB_COLORS = ['#fff3a6', '#a8dadc', '#ffc8b8', '#cdeac0', '#e2d4f5', '#d6ecc0']

const GESTURE_WORDS = {
  point: 'point',
  pinch: 'pinch',
  open: 'open hand',
  fist: 'fist',
  none: '…',
}

// The guide card: every gesture, always visible, never changes while you use it.
// Each row = [icon, what to do, what happens]. pullText = this topic's pull-apart result.
let lastGuide = ''
export function setGuide(pullText) {
  if (pullText === lastGuide) return
  lastGuide = pullText

  const rows = [
    ['☝', 'Point at a part', 'see its name and facts'],
    ['🤏', 'Pinch and move your hand', 'turn the model'],
    ['🤏', 'Pinch and twist your wrist', 'roll the model'],
    ['🤏🤏', 'Pinch both hands, move apart', 'zoom in (together = zoom out)'],
    ['🖐🖐', 'Open both hands, move apart', pullText],
  ]

  hintEl.innerHTML = ''
  for (const [icon, action, result] of rows) {
    const iconEl = document.createElement('span')
    iconEl.className = 'hint-icon'
    iconEl.textContent = icon
    const textEl = document.createElement('span')
    const actionEl = document.createElement('span')
    actionEl.className = 'hint-action'
    actionEl.textContent = action
    const resultEl = document.createElement('span')
    resultEl.className = 'hint-result'
    resultEl.textContent = '→ ' + result
    textEl.append(actionEl, resultEl)
    hintEl.append(iconEl, textEl)
  }
}

// A plain message under the camera photo (while loading, or for errors)
export function setStatus(text) {
  badgeEl.classList.remove('on')
  badgeEl.textContent = text
  meterEl.classList.remove('visible')
  lastHands = ''
}

// Page heading (top-left). hasVariants = show the ← → keys. page = page number in the notebook
export function setTitle(name, subtitle, hasVariants, page) {
  pageEl.textContent = `Science lab · p. ${page}`
  topicNameEl.textContent = name
  topicSubtitleEl.textContent = subtitle
  variantKeysEl.style.display = hasVariants ? '' : 'none'
}

// Paper tabs (top-right)
export function setTopicTabs(names, current) {
  tabsEl.innerHTML = ''
  names.forEach((name, i) => {
    const tab = document.createElement('span')
    tab.className = 'tab' + (i === current ? ' active' : '')
    tab.style.setProperty('--tab-color', TAB_COLORS[i % TAB_COLORS.length])
    const key = document.createElement('kbd')
    key.textContent = i + 1
    tab.append(key, name)
    tabsEl.append(tab)
  })
}

// Sticky note with the color key. legend = { title, items: [{ color, text }], note } or null to hide.
// Called every frame, so it only rebuilds when something changed.
let lastLegend = ''
export function setLegend(legend) {
  const key = JSON.stringify(legend)
  if (key === lastLegend) return
  lastLegend = key

  legendEl.innerHTML = ''
  legendEl.classList.toggle('visible', !!legend)
  if (!legend) return

  const title = document.createElement('strong')
  title.textContent = legend.title
  legendEl.append(title)

  for (const item of legend.items) {
    const row = document.createElement('div')
    row.className = 'legend-row'
    const dot = document.createElement('span')
    dot.className = 'legend-dot'
    dot.style.background = item.color
    row.append(dot, item.text)
    legendEl.append(row)
  }

  if (legend.note) {
    const note = document.createElement('p')
    note.textContent = legend.note
    legendEl.append(note)
  }
}

// Caption under the camera photo: what the system sees right now, one circled word per hand.
// Plus the pull-apart progress line while pulling.
let lastHands = ''
export function showHands(hands, mode, pull = 0) {
  meterEl.classList.toggle('visible', mode === 'pull')
  fillEl.style.width = `${Math.round(pull * 100)}%`

  // Only rebuild the words when something changed
  const key = hands.map((h) => h.side + h.gesture).join()
  if (key === lastHands && lastHands !== '') return
  lastHands = key || 'none'

  badgeEl.classList.toggle('on', hands.length > 0)
  badgeEl.innerHTML = ''
  if (hands.length === 0) {
    badgeEl.textContent = 'no hands yet'
    return
  }
  for (const h of hands) {
    const chip = document.createElement('span')
    chip.className = 'chip' + (h.gesture !== 'none' ? ' active' : '')
    chip.textContent = `${h.side[0]}: ${GESTURE_WORDS[h.gesture] || '…'}`
    badgeEl.append(chip)
  }
}
