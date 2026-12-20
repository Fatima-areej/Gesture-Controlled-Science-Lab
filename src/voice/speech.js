// Microphone → text (speech recognition) and text → spoken voice (speech synthesis).
// Both are built into the browser (Web Speech API). Recognition works in Chrome and Edge,
// and needs internet there (the browser sends the audio to its speech service).
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition

// Words that may stop the app while it is talking. Everything else heard while it talks is
// ignored, because the microphone also hears the app's own voice.
const INTERRUPT = /\b(stop|quiet|shut up|silence|enough)\b/i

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

    if (!this.supported) return
    const rec = new Recognition()
    rec.lang = 'en-US'
    rec.continuous = true      // keep listening between sentences
    rec.interimResults = true  // show words while the user is still talking
    rec.maxAlternatives = 3    // several guesses: the command reader tries each one
    this.rec = rec

    rec.onstart = () => {
      this.running = true
      if (!this.speaking) this.onState('listening')
    }
    rec.onresult = (e) => this.handleResult(e)
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.wanted = false
        this.onState('blocked')
      } else if (e.error === 'network') {
        this.wanted = false
        this.onState('offline')
      }
      // 'no-speech' and 'aborted' are normal: onend restarts it
    }
    rec.onend = () => {
      this.running = false
      if (this.wanted) {
        setTimeout(() => this.wanted && this.listen(), 250) // the browser stops after silence: go again
      } else if (this.onState) {
        this.onState('off')
      }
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
    if (this.running) return
    try {
      this.rec.start()
    } catch {
      // start() throws if it is already starting: ignore
    }
  }

  start() {
    if (!this.supported) {
      this.onState('unsupported')
      return
    }
    this.wanted = true
    this.listen()
  }

  stop() {
    this.wanted = false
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
    utterance.onend = utterance.onerror = () => {
      if (onEnd) onEnd()
      // wait a moment: the room echo of the last word can still reach the mic
      setTimeout(() => {
        this.speaking = false
        if (this.running) this.onState('listening')
      }, 400)
    }
    speechSynthesis.speak(utterance)
  }

  hush() {
    if (window.speechSynthesis) speechSynthesis.cancel()
  }
}
