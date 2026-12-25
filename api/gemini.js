// Vercel server function: passes AI requests on to Gemini, so the key never reaches the browser.
//
// Set GEMINI_API_KEY in the Vercel project settings (Environment Variables). It is read here, on the
// server, and is never sent to visitors. On your own computer the app calls Gemini directly with the
// key from .env.local instead, so this file is only used on the deployed site.
//
//   GET  /api/gemini                     → { ready: true } when a key is set (the app turns the AI helper on)
//   POST /api/gemini?model=<model name>  → the same request and answer as Gemini's generateContent

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/'
const MODEL = /^gemini-[a-z0-9.-]*flash-lite[a-z0-9.-]*$/ // only the small, fast models the app uses
const MAX_BODY = 20000 // characters: the app sends a few short sentences

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

export function GET() {
  return json({ ready: !!process.env.GEMINI_API_KEY })
}

export async function POST(request) {
  const key = process.env.GEMINI_API_KEY
  if (!key) return json({ error: 'The AI helper is not set up on this site' }, 403)

  // Only this site's own pages may use it
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: 'Not allowed' }, 403)

  const model = new URL(request.url).searchParams.get('model') || ''
  if (!MODEL.test(model)) return json({ error: 'Unknown model' }, 400)

  const body = await request.text()
  if (body.length > MAX_BODY) return json({ error: 'Request too long' }, 413)

  try {
    const res = await fetch(`${GEMINI}${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body,
    })
    // Same status as Gemini's (404 model gone, 429 free limit, 503 busy), so the app reacts as before
    return new Response(await res.text(), { status: res.status, headers: { 'Content-Type': 'application/json' } })
  } catch {
    return json({ error: 'Could not reach Gemini' }, 502)
  }
}
