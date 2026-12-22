// Builds pipelines without an account. The client below never reaches the network:
// it records the plan each call would submit and answers with an empty estimate.
import { spooky, type SpookyClient, type SpookyPlanIR } from "@spookysh/sdk"

export function offlineClient(options: { budgetUsd?: number } = {}) {
  const requests: Array<{ path: string; body: unknown }> = []
  const sp = spooky({
    apiKey: "spk_live_offline",
    ...(options.budgetUsd !== undefined && { budget: { maxUsd: options.budgetUsd } }),
    fetch: async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url)
      requests.push({ path: url.pathname, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      return Response.json({ valid: true, vmCount: 0, estimatedUsd: 0, upperBoundUsd: 0, warnings: [] })
    },
  })
  return { sp, requests }
}

type Buildable = Parameters<SpookyClient["estimate"]>[0]

/** Returns the plan a pipeline would submit, exactly as the SDK serializes it. */
export async function planOf(build: (sp: SpookyClient) => Buildable): Promise<SpookyPlanIR> {
  const { sp, requests } = offlineClient()
  await sp.estimate(build(sp))
  const body = requests.at(-1)?.body as { plan?: SpookyPlanIR } | SpookyPlanIR | undefined
  if (!body) throw new Error("The pipeline did not produce a plan")
  return withoutLegacyAlias("plan" in body && body.plan ? body.plan : body) as SpookyPlanIR
}

// The SDK still writes a tool's name under an older key as well. A plan doesn't need it.
function withoutLegacyAlias(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutLegacyAlias)
  if (typeof value !== "object" || value === null) return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "orb")
      .map(([key, child]) => [key, withoutLegacyAlias(child)]),
  )
}
