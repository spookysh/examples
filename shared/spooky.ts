import { sealUpload } from "./upload.js"

export interface ContextConfig {
  SPOOKY_API_KEY: string
  SPOOKY_BASE_URL: string
  SPOOKY_REGION?: string
}

export type Operation = { orb: string; action: string; params?: Record<string, string | number> }
type Output = { data: Record<string, unknown>; meta: { transport: string } }
type Slot = { ingressId: string; uploadPath: string; uploadHeaders?: Record<string, string> }

export async function runPipeline(
  env: ContextConfig,
  file: { filename: string; mimeType: string },
  source: ReadableStream<Uint8Array>,
  operations: Operation[],
  signal: AbortSignal,
): Promise<Output> {
  const base = new URL(env.SPOOKY_BASE_URL)
  if (
    base.protocol !== "https:" &&
    !(base.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname))
  )
    throw new Error("Use HTTPS for the Context API")
  const abort = new AbortController()
  const deadline = AbortSignal.any([signal, abort.signal, AbortSignal.timeout(180000)])
  const auth = { Authorization: "Bearer " + env.SPOOKY_API_KEY }
  const endpoint = (path: string) => base.href.replace(/\/$/, "") + path
  async function post<T>(path: string, payload: unknown): Promise<T> {
    const response = await fetch(endpoint(path), {
      method: "POST",
      signal: deadline,
      redirect: "manual",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
    if (!response.ok) throw new Error("Spooky request failed (HTTP " + response.status + ")")
    return response.json() as Promise<T>
  }

  const slot = await post<Slot>("/v1/ingress", file)
  if (!/^ing_[a-zA-Z0-9_-]+$/.test(slot.ingressId) || slot.uploadPath !== "/v1/ingress/" + slot.ingressId)
    throw new Error("Unexpected upload path")
  const { body, e2eKey } = await sealUpload(source)
  const steps = operations.map(({ orb, action, params }, i) => ({
    id: "step" + i,
    kind: "orb",
    orb,
    action,
    params: {
      ...params,
      input:
        i === 0 ? { ...file, $ingress: slot.ingressId, e2eKey } : { $ref: "step" + (i - 1) + ".artifact" },
    },
    compute: { units: 2, memoryGb: 1 },
  }))
  const last = steps.at(-1)!.id
  const plan = {
    version: "1",
    region: env.SPOOKY_REGION ?? "iad",
    budget: { maxUsd: 0.05 },
    steps,
    return: [last],
  }
  const owner = slot.uploadHeaders?.["fly-force-instance-id"]
  async function sendFile() {
    const res = await fetch(endpoint(slot.uploadPath), {
      method: "PUT",
      redirect: "manual",
      signal: deadline,
      body,
      duplex: "half",
      headers: {
        ...auth,
        "Content-Type": "application/octet-stream",
        ...(owner ? { "fly-force-instance-id": owner } : {}),
      },
    } as RequestInit)
    if (!res.ok) throw new Error("Upload failed")
    await res.arrayBuffer()
  }

  // The first Orb consumes the upload as it arrives. Waiting for the PUT
  // before starting the run would stall when the ingress buffer fills.
  try {
    const [result] = await Promise.all([
      post<{ outputs: Record<string, Output> }>("/v1/runs", plan),
      sendFile(),
    ])
    const output = result.outputs[last]
    if (!output) throw new Error("Missing tool result")
    return output
  } finally {
    abort.abort()
  }
}
