import { Agent, getAgentByName } from "agents"
import { ask, type ModelConfig, type Turn } from "../../../shared/agent"
import type { ContextConfig, Format, RunTool } from "../../../shared/files"
import { fail, json, readTurn } from "../../../shared/http"

interface Env extends ModelConfig, ContextConfig {
  BRIEFINGS: DurableObjectNamespace<BriefingAgent>
  AGENT_TOKEN: string
  DEMO_MODE?: string
}

type Conversation = { turns: Turn[] }
export class BriefingAgent extends Agent<Env, Conversation> {
  initialState: Conversation = { turns: [] }
  private busy = false

  readTurns() {
    return this.state.turns
  }

  resetTurns() {
    if (this.busy) return false
    this.setState({ turns: [] })
    return true
  }

  // Workers RPC passes run by reference. Its closure and upload stream stay in the Worker.
  async respond(question: string, format: Format | null, run: RunTool | null) {
    if (this.busy) return null
    this.busy = true
    try {
      const turn = await ask(
        this.env,
        this.state.turns,
        question,
        format && run ? { format, run } : undefined,
      )
      this.setState({ turns: [...this.state.turns, turn].slice(-6) })
      return this.state.turns
    } finally {
      this.busy = false
    }
  }
}

export default {
  async fetch(request: Request, env: Env) {
    if (new URL(request.url).pathname !== "/api/chat") return fail("Not found.", 404)
    if (
      ![env.AGENT_TOKEN, env.OPENAI_API_KEY, env.SPOOKY_API_KEY, env.SPOOKY_BASE_URL].every((v) => v?.trim())
    )
      return fail("Configure the Worker secrets and Context URL first.", 503)
    const headers = request.headers
    if (headers.get("authorization") !== "Bearer " + env.AGENT_TOKEN) return fail("Invalid agent token.", 401)
    if (!["GET", "POST", "DELETE"].includes(request.method) || headers.has("upgrade"))
      return fail("Use GET, POST or DELETE.", 405)
    const thread = headers.get("x-thread-id")
    if (!thread || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(thread))
      return fail("Send a UUID thread ID.", 400)

    const agent = await getAgentByName(env.BRIEFINGS, thread)
    if (request.method === "GET")
      return json({ turns: await agent.readTurns(), demo: env.DEMO_MODE === "true" })
    const busy = () => fail("Wait for the current turn to finish.", 409)
    if (request.method === "DELETE") return (await agent.resetTurns()) ? json({ turns: [] }) : busy()

    const turn = readTurn(request, env, 64)
    if (turn instanceof Response) return turn
    try {
      const turns = await agent.respond(
        turn.question,
        turn.attachment?.format ?? null,
        turn.attachment?.run ?? null,
      )
      return turns ? json({ turns }) : busy()
    } catch {
      return fail("Could not complete the turn. Check the attachment, model and Spooky credentials.", 502)
    }
  },
} satisfies ExportedHandler<Env>
