// Local preview only. No model keys, deployments or Fly Machines.
import { randomUUID } from "node:crypto"
import { createServer } from "node:http"
import { once } from "node:events"
import { fileURLToPath } from "node:url"
import { unstable_dev } from "wrangler"
import { startFixtureContext } from "./fixtures.js"

type ChatRequest = {
  messages: { role: string; content: string | null }[]
  tools?: { function: { name: string } }[]
  parallel_tool_calls?: boolean
}

// Respond at the Chat Completions boundary, so both hosts run the actual agent loop and HTTP client.
function previewResponse({ messages, tools }: ChatRequest) {
  const last = messages.at(-1)!
  const question = last.content ?? ""
  const available = tools?.map((t) => t.function.name) ?? []
  if (available.length) {
    const name = available.includes("readPage")
      ? "readPage"
      : available.includes("inspectVideo") && /resolution|codec|duration|frame|dimensions/i.test(question)
        ? "inspectVideo"
        : "transcribe"
    const args = name === "readPage" ? { page: Number(question.match(/page (\d+)/i)?.[1] ?? 1) } : {}
    return {
      role: "assistant",
      content: null,
      tool_calls: [{ id: "call_1", type: "function", function: { name, arguments: JSON.stringify(args) } }],
    }
  }
  if (last.role === "tool") {
    const result = JSON.parse(question)
    const content =
      result.excerpt ??
      result.text ??
      (result.width
        ? result.width +
          " × " +
          result.height +
          " · " +
          result.codec +
          " · " +
          result.durationSec +
          " seconds"
        : "No result.")
    return { role: "assistant", content }
  }
  const previous = messages.findLast((m) => m.role === "assistant")
  return {
    role: "assistant",
    content: previous ? "From the previous turn: " + previous.content : "Attach a file to try a tool.",
  }
}

export async function startPreview(recordRequests = false) {
  const context = await startFixtureContext()
  const calls: ChatRequest[] = []
  const model = createServer(async (req, res) => {
    if (req.url !== "/v1/chat/completions" || req.headers.authorization !== "Bearer local-model")
      return res.writeHead(404).end()
    try {
      const parts: Buffer[] = []
      for await (const part of req) parts.push(part)
      const body = JSON.parse(Buffer.concat(parts).toString()) as ChatRequest
      if (recordRequests) calls.push(body)
      const message = previewResponse(body)
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end(
        JSON.stringify({
          id: "chatcmpl-demo",
          object: "chat.completion",
          created: 1,
          model: "local",
          choices: [{ index: 0, finish_reason: message.tool_calls ? "tool_calls" : "stop", message }],
        }),
      )
    } catch {
      res.writeHead(400).end()
    }
  })
  model.listen(0, "127.0.0.1")
  await once(model, "listening")
  const address = model.address()
  if (!address || typeof address === "string") throw new Error("No preview port")
  const vars = {
    SPOOKY_BASE_URL: context.baseUrl,
    SPOOKY_API_KEY: "preview-context",
    OPENAI_BASE_URL: "http://127.0.0.1:" + address.port + "/v1",
    OPENAI_API_KEY: "local-model",
    AGENT_TOKEN: randomUUID(),
    DEMO_MODE: "true",
  }
  return {
    vars,
    context,
    calls,
    async close() {
      model.close()
      await context.close()
    },
  }
}

export async function startWorker(vars: Record<string, string>, persist: string | false = false) {
  return unstable_dev(fileURLToPath(new URL("../agents/cloudflare-agents/src/index.ts", import.meta.url)), {
    config: fileURLToPath(new URL("../agents/cloudflare-agents/wrangler.toml", import.meta.url)),
    ip: "127.0.0.1",
    port: 0,
    inspectorPort: 0,
    local: true,
    persist: persist !== false,
    persistTo: persist || undefined,
    envFiles: [],
    logLevel: "error",
    experimental: { disableExperimentalWarning: true, disableDevRegistry: true, watch: false },
    vars,
  })
}

if (import.meta.main) {
  const preview = await startPreview()
  try {
    console.log("Local preview with scripted model and simulated Orbs")
    if (process.argv.includes("--node")) {
      const { launch } = await import("./sandbox.js")
      await launch(
        "local",
        "local",
        fileURLToPath(new URL("../fixtures/incident.rtf", import.meta.url)),
        ["How many server errors were recorded?", "Repeat the answer."],
        preview.vars,
      )
    } else {
      const worker = await startWorker(preview.vars)
      try {
        console.log("http://127.0.0.1:" + worker.port + "/#preview=" + preview.vars.AGENT_TOKEN)
        await Promise.race([once(process, "SIGINT"), once(process, "SIGTERM")])
      } finally {
        await worker.stop()
      }
    }
  } finally {
    await preview.close()
  }
}
