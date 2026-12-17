// Local-only HTTP fixtures for the three public API calls the example uses.
// No inference or file processing happens in this server.
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { createServer } from "node:http"

type Step = {
  id: string
  orb: string
  action: string
  compute: { units: number; memoryGb: number }
  params: { input: Record<string, string> }
}

const outputs: Record<string, object> = {
  recognize: { previewText: "Incident report — 12,371 server errors recorded." },
  transcribe: { text: "The team agreed to send the final report on Friday.", wordCount: 10 },
  probe: { width: 3840, height: 2160, codec: "prores", fps: 30, durationSec: 145 },
}

export async function startFixtureContext() {
  const calls: { steps: string[] }[] = []
  const server = createServer(async (req, res) => {
    const reply = (status: number, data: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" })
      res.end(JSON.stringify(data))
    }
    try {
      if (req.headers.authorization !== "Bearer preview-context") return reply(401, {})
      const route = req.method + " " + req.url
      if (route.startsWith("PUT /v1/ingress/")) {
        let bytes = 0
        for await (const part of req) bytes += part.length
        return reply(bytes > 20 ? 200 : 400, { bytes })
      }
      let body = ""
      for await (const part of req) body += part.toString()
      const request = JSON.parse(body)
      if (route === "POST /v1/ingress") {
        const ingressId = "ing_" + randomUUID()
        return reply(201, { ingressId, uploadPath: "/v1/ingress/" + ingressId })
      }
      if (route !== "POST /v1/runs") return reply(404, {})
      const steps: Step[] = request.steps
      const last = steps.at(-1)!
      if (!outputs[last.action] || request.budget.maxUsd !== 0.05 || request.return[0] !== last.id)
        return reply(400, {})
      for (const [index, step] of steps.entries()) {
        const input = step.params.input
        if (step.compute.units !== 2 || step.compute.memoryGb !== 1) return reply(400, {})
        if (
          index === 0 ? !input.$ingress || !input.e2eKey : input.$ref !== steps[index - 1]!.id + ".artifact"
        )
          return reply(400, {})
      }
      calls.push({ steps: steps.map((step) => step.orb + "." + step.action) })
      return reply(200, {
        status: "completed",
        outputs: {
          [last.id]: {
            kind: "orb",
            data: outputs[last.action],
            meta: { transport: steps.length > 1 ? "pipe-6pn" : "direct" },
          },
        },
      })
    } catch {
      return reply(400, {})
    }
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Missing preview port")
  return {
    baseUrl: "http://127.0.0.1:" + address.port,
    calls,
    close() {
      server.close()
    },
  }
}
