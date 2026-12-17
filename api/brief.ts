// Vercel Node.js Function. Each request is an independent conversation.
import { ask } from "../shared/agent.js"
import { fail, json, readTurn } from "../shared/http.js"

export default {
  async fetch(request: Request) {
    const {
      AGENT_TOKEN,
      OPENAI_API_KEY,
      OPENAI_BASE_URL,
      MODEL,
      SPOOKY_API_KEY,
      SPOOKY_BASE_URL,
      SPOOKY_REGION,
    } = process.env
    if (!AGENT_TOKEN?.trim() || !OPENAI_API_KEY || !SPOOKY_BASE_URL || !SPOOKY_API_KEY)
      return fail("Configure the agent secrets first.", 503)
    if (request.headers.get("authorization") !== "Bearer " + AGENT_TOKEN)
      return fail("Invalid agent token.", 401)
    if (request.method !== "POST") return fail("Use POST.", 405)
    const turn = readTurn(request, { SPOOKY_API_KEY, SPOOKY_BASE_URL, SPOOKY_REGION }, 4)
    if (turn instanceof Response) return turn
    if (!turn.attachment) return fail("This endpoint needs a file with each question.", 400)
    try {
      return json(await ask({ OPENAI_API_KEY, OPENAI_BASE_URL, MODEL }, [], turn.question, turn.attachment))
    } catch {
      return fail("Could not complete the turn. Check the file, model and Spooky credentials.", 502)
    }
  },
}
