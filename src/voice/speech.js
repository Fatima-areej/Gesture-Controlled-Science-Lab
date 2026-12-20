// Microphone → text (speech recognition) and text → spoken voice (speech synthesis).
// Both are built into the browser (Web Speech API). Recognition works in Chrome and Edge,
// and needs internet there (the browser sends the audio to its speech service).
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition

// Words that may stop the app while it is talking. Everything else heard while it talks is
// ignored, because the microphone also hears the app's own voice.
const INTERRUPT = /\b(stop|quiet|shut up|silence|enough)\b/i

// Keeping the microphone alive. Chrome stops listening now and then (after silence, a network
// blip, or a session that freezes without saying so), so the app restarts it by itself.
export const LISTEN_SETTINGS = {
  restartMs: 250,      // pause before listening again after the browser stopped
  retryMs: 400,        // a restart the browser refused (still busy): try again after this
  offlineMaxMs: 10000, // no internet: try again after 1 s, 2 s, 4 s ... up to this
  quietRestartMs: 30000, // nothing at all from the browser for this long: restart it (frozen session)
  stuckMs: 3000,       // should be listening but is not for this long: start again
  speakExtraMs: 3000,  // speaking: if the browser never says "finished", stop waiting after the
                       // expected reading time + this (otherwise everything heard is ignored)
}

const log = (...a) => console.info('[voice]', ...a) // press F12 → Console to see what the mic does

export class Voice {
  // onHeard(alternatives) gets a final sentence as a list of guesses, best first.
  // onState(state, text) reports: 'off', 'listening', 'hearing', 'speaking',
  // 'unsupported', 'blocked', 'offline'
  constructor({ onHeard, onState }) {
    this.onHeard = onHeard
    this.onState = onState
    this.wanted = false   // the user wants the mic on (we restart it when the browser stops it)
    this.running = false  // the browser is listening right now
    this.speaking = false
    this.supported = !!Recognition
    this.lastEvent = performance.now() // last sign of life from the recognizer
    this.stoppedAt = 0                 // when it stopped while it was wanted
    this.netFails = 0                  // network errors in a row

    if (!this.supported) return
    const rec = new Recognition()
    rec.lang = 'en-US'
    rec.continuous = true      // keep listening between sentences
    rec.interimResults = true  // show words while the user is still talking
    rec.maxAlternatives = 3    // several guesses: the command reader tries each one
    this.rec = rec

    const alive = () => (this.lastEvent = performance.now())
    rec.onstart = () => {
      alive()
      this.running = true
      if (!this.speaking) this.onState(this.netFails ? 'offline' : 'listening')
    }
    rec.onaudiostart = rec.onspeechstart = alive
    rec.onresult = (e) => {
      alive()
      if (this.netFails) {
        this.netFails = 0
        if (!this.speaking) this.onState('listening')
      }
      this.handleResult(e)
    }
    rec.onerror = (e) => {
      alive()
      if (e.error !== 'no-speech' && e.error !== 'aborted') log('error:', e.error)
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.wanted = false
        this.onState('blocked')
      } else if (e.error === 'network') {
        // no internet for a moment: keep trying (it used to give up here for good)
        this.netFails++
        this.onState('offline')
      } else if (e.error === 'no-speech') {
        this.netFails = 0 // the speech service answered, so the internet is fine
      }
      // 'no-speech' and 'aborted' are normal: onend restarts it
    }
    rec.onend = () => {
      alive()
      this.running = false
      if (this.wanted) {
        this.stoppedAt = performance.now()
        const s = LISTEN_SETTINGS
        const wait = this.netFails ? Math.min(s.offlineMaxMs, 1000 * 2 ** (this.netFails - 1)) : s.restartMs
        if (this.netFails) log(`offline, trying again in ${wait / 1000} s`)
        setTimeout(() => this.wanted && this.listen(), wait) // the browser stops after silence: go again
      } else if (this.onState) {
        this.onState('off')
      }
    }

    // Watchdog: a frozen session (on, but nothing arrives) or a restart that never happened
    setInterval(() => this.watch(), 2000)
  }

  watch() {
    if (!this.wanted) return
    const s = LISTEN_SETTINGS
    const now = performance.now()
    if (this.running && !this.speaking && now - this.lastEvent > s.quietRestartMs) {
      log('no sound from the recognizer for a while: restarting it')
      this.lastEvent = now
      try {
        this.rec.abort() // onend starts it again
      } catch {
        this.running = false
      }
    } else if (!this.running && !this.netFails && this.stoppedAt && now - this.stoppedAt > s.stuckMs) {
      log('should be listening but is not: starting again')
      this.stoppedAt = now
      this.listen()
    }
  }

  handleResult(e) {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const result = e.results[i]
      const text = result[0].transcript.trim()
      if (!text) continue
      if (this.speaking && !INTERRUPT.test(text)) continue // probably our own voice
      if (result.isFinal) {
        const guesses = Array.from(result, (alt) => alt.transcript.trim())
        this.onHeard(guesses)
      } else {
        this.onState('hearing', text)
      }
    }
  }

  listen() {
    if (this.running || !this.wanted) return
    try {
      this.rec.start()
    } catch {
      // start() throws if the browser is still busy with the last session: try again soon
      // (before, it gave up here and the mic stayed off without showing it)
      setTimeout(() => this.wanted && !this.running && this.listen(), LISTEN_SETTINGS.retryMs)
    }
  }

  start() {
    if (!this.supported) {
      this.onState('unsupported')
      return
    }
    this.wanted = true
    this.netFails = 0
    this.listen()
  }

  stop() {
    this.wanted = false
    this.stoppedAt = 0
    if (this.rec) this.rec.stop()
    this.onState('off')
  }

  toggle() {
    if (this.wanted) this.stop()
    else this.start()
  }

  // Read a sentence out loud. A new sentence cuts off the old one.
  // onEnd (optional) runs when it has finished (or was cut off).
  say(text, onEnd) {
    if (this.muted) {
      // Settings: "Read answers aloud: Off" (the voice card still shows the answer)
      if (onEnd) setTimeout(onEnd, 1500)
      return
    }
    if (!window.speechSynthesis) {
      if (onEnd) setTimeout(onEnd, 4000) // no voice: pretend it took a few seconds
      return
    }
    speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-US'
    utterance.rate = 1.05
    const english = speechSynthesis.getVoices().find((v) => v.lang.startsWith('en'))
    if (english) utterance.voice = english
    utterance.onstart = () => {
      this.speaking = true
      this.onState('speaking')
    }
    let finished = false
    const done = () => {
      if (finished) return
      finished = true
      clearTimeout(safety)
      if (onEnd) onEnd()
      // wait a moment: the room echo of the last word can still reach the mic
      setTimeout(() => {
        if (this.current !== utterance) return // a newer sentence is being read
        this.speaking = false
        if (this.running) this.onState('listening')
        else if (!this.wanted) this.onState('off') // mic off: still tell the card the voice finished
      }, 400)
    }
    utterance.onend = utterance.onerror = done
    // Chrome sometimes never says "finished": then the app would think it is still talking
    // and ignore everything you say. Stop waiting after the expected reading time.
    const expected = (text.split(/\s+/).length / 2.5) * 1000 + LISTEN_SETTINGS.speakExtraMs
    let safety = setTimeout(function check(extended) {
      if (finished) return
      // still talking (a slow voice)? wait once more; after that it is stuck
      if (!extended && speechSynthesis.speaking) {
        safety = setTimeout(() => check(true), expected / 2)
        return
      }
      log('the voice never said it finished: listening again')
      done()
    }, expected)
    this.current = utterance
    speechSynthesis.speak(utterance)
  }

  hush() {
    if (window.speechSynthesis) speechSynthesis.cancel()
  }
}
