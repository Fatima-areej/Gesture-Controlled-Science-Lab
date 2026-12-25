// The AI helper: understands sentences the built-in command reader does not, and answers questions.
//
//   "can you make it a bit bigger"      → the command "zoom in" (the app then does it as usual)
//   "take me to the ringed planet"      → "saturn"
//   "why does the mitochondria need oxygen?"  → a short spoken answer, about the part you point at
//   "and in plants?"                    → follow-up questions work: it remembers the last few turns
//
// Gemini only chooses from the app's own commands (so it can never do something the app can't),
// and the commands it picks run through the same code as spoken ones.
import { askGemini, aiAvailable, AI_SETTINGS } from './gemini.js'
import { normalize, parseCommand, PLACE_NAMES } from '../voice/commands.js'

// The sentences the app understands (what the AI may answer with)
const COMMANDS = [
  'what is this  (describe the part the user points at, or the topic)',
  'what is <name>  (go to <name> and describe it)',
  '<name>  (go to it)',
  'zoom in', 'zoom out', 'open it  (pull apart / cut open / unzip / speed up time)', 'close it',
  'turn left', 'turn right', 'turn up', 'turn down', 'turn around', 'stop spinning', 'reset',
  'next', 'previous  (the next / previous element, molecule, planet, cell part)',
  'faster', 'slower', 'menu  (all topics)', 'help', 'be quiet', 'start  (leave the front page)',
  'quiz me', 'compare  (the topic on screen with its pair)',
  'compare <a> and <b>  (two elements, two molecules, two planets, earth and mars, dna and rna, animal and plant cell)',
  'open settings', 'close settings',
]

const SYSTEM = `You are the helper inside "Science Lab", a 3D science app for school students (about 12-16 years old).
Students explore 3D models (atoms, Earth's layers, molecules, DNA, animal and plant cells, the solar system)
with hand gestures, their voice and the mouse. You get one spoken sentence (speech recognition: it may have
small mistakes, guess what was meant) and what is on screen.

Reply with JSON: {"command": "...", "answer": "..."}.
- command: if the student wants the app to DO something, one sentence from this list, exactly as written
  (fill in <name>, <a>, <b> with names from the list of names). Otherwise "".
${COMMANDS.map((c) => '    ' + c).join('\n')}
- answer: if the student asks a question (science, what is on screen, or how to use the app), a short answer:
  at most 2-3 sentences and ${AI_SETTINGS.maxWords} words, simple words, friendly, plain text (it is read aloud:
  no lists, no markdown, no emojis, no formulas with symbols). Use what is on screen: "this" or "it" means the
  part the student points at. Otherwise "".
- You may give both (for example "show me saturn and tell me why it has rings").
- Questions that have nothing to do with science or the app: answer in one friendly sentence that you only
  help with science and this app.
- If the sentence makes no sense: answer "Sorry, I did not catch that. Say help to hear what you can say."

How the app is used (for "how do I..." questions):
point with the index finger to aim; point at a part to see its name and facts; pinch (thumb and index
finger) and move to turn the model; pinch with both hands and move them apart to zoom; open both hands and
move them apart to pull the model apart; close both fists for a moment to go back to the menu; in a quiz,
point at an answer and pinch, an open hand locks the model and a V sign (two fingers) frees it.
Mouse: drag turns, scroll zooms, right-drag pulls apart. Keys: M turns the mic on or off, S opens settings.`

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    command: { type: 'STRING' },
    answer: { type: 'STRING' },
  },
  required: ['command', 'answer'],
}

// Questions go to the AI even when the command reader finds a word it knows
// ("why does the mitochondria need oxygen" contains "mitochondria", but is not "go to mitochondria").
const QUESTION_START = /^(why|how|when|where|who|which|does|do|did|can|could|would|should|will|is|are|was|were|if|tell me (why|how)|explain (why|how))\b/
// (follow-ups often start with a filler word: "and is it bigger than Jupiter?", "so why…")
const FILLER = /^((and|so|but|also|then|ok|okay|hey|um|uh|well|wait|hmm|now|please)\s+)+/
export function isOpenQuestion(text) {
  const words = normalize(text).replace(FILLER, '')
  if (QUESTION_START.test(words)) return true
  if (!/^what\b/.test(words)) return false
  // "what is this" and "what is caffeine" stay with the command reader (instant);
  // "what is it made of" and "what is the job of the nucleus" are real questions
  if (/^what( is| s| are)?( this| that| it| these| those)?$/.test(words)) return false
  const command = parseCommand([words])
  return words.split(' ').length > 5 || !(command && command.target)
}

// A question that the command reader would wrongly do: it finds no command, only "describe", or a
// command AND a name ("is it bigger than Jupiter" = zoom in + go to Jupiter). "can you zoom in" stays a command.
export function questionForAi(guesses) {
  if (!isOpenQuestion(guesses[0])) return false
  const command = parseCommand(guesses)
  return !command || !command.action || command.action === 'describe' || !!command.target
}

// app = {
//   context()   what is on screen: { screen, topic, showing, pointing: { name, facts }, compare }
//   run(text)   do a command sentence as if it was spoken; returns false if it was not understood
//   say(text)   read aloud (and write on the voice card)
//   reply(text) write on the voice card only
// }
export function createAssistant(app) {
  const history = [] // the last few turns, for follow-up questions
  let asking = 0     // the newest question (an older answer that arrives late is dropped)
  let refusedTold = false

  function describe(ctx) {
    const lines = [`Screen: ${ctx.screen}`]
    if (ctx.topic) lines.push(`Topic: ${ctx.topic}${ctx.showing ? ` (showing: ${ctx.showing})` : ''}`)
    if (ctx.compare) lines.push(`Comparing: ${ctx.compare}`)
    if (ctx.pointing) lines.push(`The student points at: ${ctx.pointing.name}. Facts shown: ${ctx.pointing.facts.join('; ')}`)
    else lines.push('The student is not pointing at any part.')
    return lines.join('\n')
  }

  async function handle(sentence) {
    const id = ++asking
    app.reply('Thinking…')
    const ctx = app.context()
    const past = history.map((h) => `Student: ${h.said}\nYou: ${h.did}`).join('\n')
    const prompt = `${describe(ctx)}
Names you may use: ${PLACE_NAMES.join(', ')}
${past ? `\nEarlier:\n${past}\n` : ''}
The student said: "${sentence}"`

    let result
    try {
      result = await askGemini({ system: SYSTEM, prompt, schema: SCHEMA })
    } catch (e) {
      if (id !== asking) return
      console.info('[ai]', e.kind, e.message)
      if (e.kind === 'busy') app.say('The AI helper needs a short break. Try again in a minute.')
      else if (e.kind === 'serverBusy') app.say('The AI helper is busy right now. Ask me again in a moment.')
      else if (e.kind === 'refused') {
        // say it once (the console shows Google's reason); after that just "not sure"
        if (!refusedTold) app.say('The AI helper key does not work. Press F12 and look at the console.')
        else app.reply('Not sure what you mean. Say "help"')
        refusedTold = true
      }
      else if (e.kind === 'offline' || e.kind === 'timeout') app.say('The AI helper could not be reached. Check the internet.')
      else app.reply('Not sure what you mean. Say "help"')
      return
    }
    if (id !== asking) return

    const command = (result.command || '').trim()
    const answer = (result.answer || '').trim()
    let done = false
    if (command) {
      console.info('[ai] command:', command)
      done = app.run(command)
    }
    if (answer) {
      app.say(answer)
      done = true
    }
    if (!done) app.reply('Not sure what you mean. Say "help"')
    history.push({ said: sentence, did: [command && `(did: ${command})`, answer].filter(Boolean).join(' ') })
    while (history.length > 4) history.shift()
  }

  return {
    get ready() {
      return aiAvailable()
    },
    handle,
  }
}
