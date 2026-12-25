import { aiAvailable } from '../ai/gemini.js'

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
export const TAB_COLORS = ['#a8dadc', '#ffc8b8', '#cdeac0', '#e2d4f5', '#d6ecc0']

const GESTURE_WORDS = {
  point: 'point',
  pinch: 'pinch',
  open: 'open hand',
  fist: 'fist',
  peace: 'two fingers',
  none: '…',
}

// The guide card: one tab per way of controlling the app (hands, voice, mouse).
// Only one tab is shown, so the card stays small. It switches by itself to the input the user
// is using right now (noteInput), because someone using gestures can't click a tab.
// Each row = [what to do, what happens]. pull = this topic's pull-apart result.
const GUIDE_ROWS = {
  hands: (pull) => [
    ['Point at a part', 'see its name and facts'],
    ['Pinch and move', 'turn it (twist the wrist to roll)'],
    ['Pinch both hands, move apart', 'zoom in (together = out)'],
    ['Open both hands, move apart', pull],
  ],
  voice: () => [
    ['Point and say "what is this?"', 'hear about that part'],
    ['"Saturn", "caffeine", "nucleus"', 'go straight there'],
    ['"zoom in", "open it", "turn left"', 'control the model'],
    ['"help"', 'hear everything you can say'],
    ...(aiAvailable() ? [['Ask anything: "why is Mars red?"', 'the AI helper answers']] : []),
  ],
  mouse: (pull) => [
    ['Hover over a part', 'see its name and facts'],
    ['Drag', 'turn it'],
    ['Scroll', 'zoom'],
    ['Right-drag or double-click', pull],
  ],
}
const guideCardEl = $('guide-card')
const guideTabsEl = $('guide-tabs')
let guideTab = 'hands'
let guidePull = ''
let lastInput = null

function readStored(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null // storage blocked (private window): just use the default
  }
}
function store(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // not saved: fine
  }
}

function renderGuide() {
  for (const tab of guideTabsEl.children) tab.classList.toggle('active', tab.dataset.tab === guideTab)

  hintEl.innerHTML = ''
  for (const [action, result] of GUIDE_ROWS[guideTab](guidePull)) {
    const textEl = document.createElement('span')
    const actionEl = document.createElement('span')
    actionEl.className = 'hint-action'
    actionEl.textContent = action
    const resultEl = document.createElement('span')
    resultEl.className = 'hint-result'
    resultEl.textContent = '→ ' + result
    textEl.append(actionEl, resultEl)
    hintEl.append(textEl)
  }
  if (guideTab === 'voice') {
    const note = document.createElement('div')
    note.className = 'hint-note'
    note.innerHTML = 'Mic on / off: <kbd>M</kbd> or the mic button (Chrome / Edge)'
    hintEl.append(note)
  }
}

export function showGuideTab(tab) {
  if (!GUIDE_ROWS[tab] || tab === guideTab) return
  guideTab = tab
  renderGuide()
}

// Called when the user does something with an input ('hands', 'voice' or 'mouse').
// Switches the guide only when the kind of input changes, so a tab the user clicked stays.
export function noteInput(kind) {
  if (kind === lastInput) return
  lastInput = kind
  showGuideTab(kind)
}

// pullText = what pull-apart does in this topic
export function setGuide(pullText) {
  if (pullText === guidePull) return
  guidePull = pullText
  renderGuide()
}

guideTabsEl.addEventListener('click', (e) => {
  const tab = e.target.closest('button')
  if (tab) showGuideTab(tab.dataset.tab)
})

// "–" folds the card to its title (remembered for next time)
function setGuideFolded(folded) {
  guideCardEl.classList.toggle('folded', folded)
  $('guide-toggle').textContent = folded ? '+' : '–'
  store('guideFolded', folded ? '1' : '0')
}
$('guide-toggle').addEventListener('click', () => setGuideFolded(!guideCardEl.classList.contains('folded')))
setGuideFolded(readStored('guideFolded') === '1')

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

// Paper tabs (top-right). The other topics' tabs can be clicked or pinched (data-pick) to go there.
export function setTopicTabs(names, current) {
  tabsEl.innerHTML = ''
  names.forEach((name, i) => {
    const tab = document.createElement('span')
    tab.className = 'tab' + (i === current ? ' active' : '')
    tab.dataset.topic = i
    if (i !== current) tab.dataset.pick = ''
    tab.style.setProperty('--tab-color', TAB_COLORS[i % TAB_COLORS.length])
    const key = document.createElement('kbd')
    key.textContent = i + 1
    tab.append(key, name)
    tabsEl.append(tab)
  })
}

// Sticky note with the color key. legend = { title, items: [{ color, text }], note } or null to hide.
// An item without a color is shown as a plain line (used for facts).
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
    if (item.color) {
      const dot = document.createElement('span')
      dot.className = 'legend-dot'
      dot.style.background = item.color
      row.append(dot)
    } else {
      row.classList.add('plain') // a fact, not a colour key
    }
    row.append(item.text)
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

// ---------- Voice card (bottom-left) ----------
const voiceCardEl = $('voice-card')
const voiceStatusEl = $('voice-status')
const voiceHeardEl = $('voice-heard')
const voiceReplyEl = $('voice-reply')
const voiceTextEl = $('voice-text')

// A long answer makes the card tall (it covers the sticky note behind it). Once it has been read
// out, it folds back to one line per row ("…"); hovering the card with the mouse shows it all again.
export const VOICE_CARD_SETTINGS = {
  foldAfterSpeechMs: 1500, // after the voice has finished
  longText: 70,            // characters: shorter replies fit on one line anyway
  readMsPerWord: 450,      // "Read aloud" off: time to read it yourself, then fold
  readExtraMs: 3000,
}
let foldTimer = 0
function unfoldVoiceCard() {
  clearTimeout(foldTimer)
  voiceTextEl.classList.remove('folded')
}
function foldVoiceCardIn(ms) {
  clearTimeout(foldTimer)
  foldTimer = setTimeout(function fold() {
    // still being read out (a long answer): wait for the voice to finish
    if (voiceCardEl.classList.contains('speaking')) return (foldTimer = setTimeout(fold, 500))
    voiceTextEl.classList.add('folded')
  }, ms)
}

const VOICE_STATUS = {
  off: 'Mic off · press <kbd>M</kbd> or click the mic',
  listening: 'Listening… say "help"',
  hearing: 'Listening…',
  speaking: 'Speaking… (say "stop")',
  unsupported: 'Voice needs Chrome or Edge',
  blocked: 'Mic blocked: allow it in the address bar',
  offline: 'Voice needs an internet connection',
}

// state: one of VOICE_STATUS. text (while 'hearing') = words heard so far
export function setVoiceState(state, text) {
  const wasSpeaking = voiceCardEl.classList.contains('speaking')
  voiceCardEl.className = state
  if (state === 'hearing' || state === 'speaking') unfoldVoiceCard()
  else if (wasSpeaking) foldVoiceCardIn(VOICE_CARD_SETTINGS.foldAfterSpeechMs) // the voice finished
  voiceStatusEl.innerHTML = VOICE_STATUS[state] || ''
  if (state === 'hearing' && text) voiceHeardEl.textContent = `"${text}"`
}

// The finished sentence the mic heard
export function setVoiceHeard(text) {
  unfoldVoiceCard()
  voiceHeardEl.textContent = `"${text}"`
}

// What the app did about it
export function setVoiceReply(text) {
  unfoldVoiceCard()
  voiceReplyEl.textContent = '→ ' + text
  // a long reply folds once read: after the voice (see setVoiceState), or after reading time
  // if it is not read aloud
  const s = VOICE_CARD_SETTINGS
  if (text.length > s.longText) foldVoiceCardIn(text.split(/\s+/).length * s.readMsPerWord + s.readExtraMs)
}

// ---------- Fists held: progress ring (two held fists open the menu) ----------
const fistMeterEl = $('fist-meter')
const fistRingEl = fistMeterEl.querySelector('.fm-ring')

// progress: 0 = hidden, then 0..1 while both fists are held
export function setFistMeter(progress) {
  fistMeterEl.classList.toggle('visible', progress > 0)
  fistRingEl.style.setProperty('--p', Math.min(1, progress).toFixed(3))
}
