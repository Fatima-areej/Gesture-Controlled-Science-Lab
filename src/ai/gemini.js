// Talking to Google's Gemini AI (free tier of the Gemini API, from Google AI Studio).
//
// The key: put it in a file called .env.local in the project folder (that file is never committed):
//     VITE_GEMINI_API_KEY=your-key-here
// then restart "npm run dev". Without a key the app works as before, just without the AI helper.
//
// On the deployed site (Vercel) there is no key in the browser: requests go to /api/gemini, a small
// server function that holds the key (see api/gemini.js). The app asks it once at startup whether
// a key is set there, and turns the AI helper on only if so.
//
// Only short text is sent: the sentence you said and what is on screen (topic, the part you point
// at). Never the camera picture or your voice recording.

export const AI_SETTINGS = {
  // Tried in this order; if Google renames or retires one, the next one is used.
  // "lite" models answer in about 1-2 s (checked Dec 2026: 2.5-flash is closed to new keys, and
  // flash-latest "thinks" first and can take a minute, too slow for talking)
  models: ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'],
  timeoutMs: 9000,   // give up waiting after this
  maxWords: 60,      // answers are read aloud: keep them short
  busyPauseMs: 30000, // after "too many requests" (free tier limit): wait this long before asking again
  retryMs: 700,       // Google's servers busy for a moment (503): wait this long, then try again
}

const URL = 'https://generativelanguage.googleapis.com/v1beta/models/'

const LOCAL_KEY = (import.meta.env.VITE_GEMINI_API_KEY || '').trim()
const PROXY = '/api/gemini'
let proxyReady = false
if (!LOCAL_KEY) {
  // Anywhere without that server function (npm run dev) this fails quietly and the AI stays off
  fetch(PROXY)
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => { proxyReady = data?.ready === true })
    .catch(() => {})
}

// True when the AI helper can be used (a key on this computer, or one on the deployed site's server)
export function aiAvailable() {
  return !!LOCAL_KEY || proxyReady
}

export class AiError extends Error {
  constructor(kind, message) {
    super(message)
    this.kind = kind // 'nokey', 'refused', 'offline', 'busy', 'serverBusy', 'timeout', 'failed'
  }
}

let modelIndex = 0
let busyUntil = 0

// Ask Gemini. system = how it should behave, prompt = the question,
// schema = the shape of the JSON answer (Gemini fills it in). Returns the parsed JSON.
export async function askGemini({ system, prompt, schema, temperature = 0.3 }) {
  if (!aiAvailable()) throw new AiError('nokey', 'No Gemini key')
  if (!navigator.onLine) throw new AiError('offline', 'No internet')
  if (performance.now() < busyUntil) throw new AiError('busy', 'Free limit reached, waiting')

  // Google's servers are sometimes busy for a moment (503): try again once, then the next model
  let tries = 0
  let m = modelIndex
  const started = performance.now()
  while (m < AI_SETTINGS.models.length) {
    const model = AI_SETTINGS.models[m]
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens: 400,
        responseMimeType: 'application/json',
        responseSchema: schema,
        // 2.5 models "think" before answering by default: slower. Short answers do not need it.
        ...(model.includes('2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    }
    const stop = new AbortController()
    const timer = setTimeout(() => stop.abort(), AI_SETTINGS.timeoutMs)
    let res
    try {
      // With a key here: straight to Gemini. Without: through the site's server function (same answers)
      res = LOCAL_KEY
        ? await fetch(`${URL}${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': LOCAL_KEY },
          body: JSON.stringify(body),
          signal: stop.signal,
        })
        : await fetch(`${PROXY}?model=${encodeURIComponent(model)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: stop.signal,
        })
    } catch (e) {
      throw new AiError(e.name === 'AbortError' ? 'timeout' : 'offline', e.message)
    } finally {
      clearTimeout(timer)
    }

    if (res.status === 404) {
      console.info('[ai] model not available:', model)
      if (m === modelIndex) modelIndex++ // gone for good: start with the next one from now on
      m++
      continue
    }
    if (res.status >= 500) {
      console.info('[ai] server busy:', res.status, model)
      tries++
      if (tries > 3 || performance.now() - started > AI_SETTINGS.timeoutMs) throw new AiError('serverBusy', `HTTP ${res.status}`)
      if (tries % 2 === 0) m++ // second failure with this model: try the next one
      await new Promise((r) => setTimeout(r, AI_SETTINGS.retryMs))
      continue
    }
    if (res.status === 429) {
      busyUntil = performance.now() + AI_SETTINGS.busyPauseMs
      throw new AiError('busy', 'Too many requests')
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      const text = await res.text()
      console.warn('[ai] request refused:', res.status, text.slice(0, 300))
      // e.g. "API key not valid", or "free tier is not available for this project" (some school
      // or work accounts): the key cannot be used
      throw new AiError('refused', text)
    }
    if (!res.ok) throw new AiError('failed', `HTTP ${res.status}`)

    const data = await res.json()
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
    try {
      return JSON.parse(text)
    } catch {
      throw new AiError('failed', 'Answer was not JSON: ' + text.slice(0, 120))
    }
  }
  throw new AiError('failed', 'No Gemini model available')
}
