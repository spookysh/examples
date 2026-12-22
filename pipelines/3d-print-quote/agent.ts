// A quoting agent: the model chooses the profiles to compare, then writes and runs the pipeline itself.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/3d-print-quote/agent.ts <stl-url> "What's the cheapest way to print this in PETG?"
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"
import { exampleRates, priceEstimates, type Estimate, type ShopRates } from "./pipeline.js"

export const system = `You quote FDM print jobs for a 3D printing service with Spooky.

spooky_run runs each step on its own machine. A step is
{"id","tool","action","params","compute"}.
Pass the part as {"$url":"<model URL>","filename":"part.stl",
"mimeType":"model/stl"}.

1. Choose the profiles to compare. A profile is
   {"material","layerHeightMm","infillPercent"}: PLA, PETG or ABS, a layer
   of 0.08 to 0.32 mm, and a whole infill percentage from 0 to 100.
   Unless the user fixes a setting, compare layers of 0.12, 0.2 and 0.28 mm
   at 10, 20, 40 and 60 percent infill, in the material the user names or
   in all three. Material changes only the mass, so three materials take
   no more slicing time than one.
2. Run one cura-engine.estimateBatch step with
   {"input":<the part>,"profiles":[...]} and compute 32. A step takes at
   most 36 profiles. It returns data, so it needs no saveTo.
   For a larger grid, or when the user is waiting, send one step per layer
   height in the same call. Steps with no $ref between them run at the
   same time.
3. Each result row has printSeconds, filamentMm3 and massGrams. It arrives
   with printHours and priceUsd already added from the shop's rates, and
   the rows are sorted cheapest first. Never work out a price yourself.

Call spooky_catalog with {"tools":["cura-engine"]} for a parameter you
don't know.
Answer with the material, layer height, infill, print hours, grams and price
of the profile you recommend, and name the next cheapest. Report numbers
from tool results only. Say that the figures assume a generic printer with
a 0.4 mm nozzle and no supports, and that the shop calibrates them against
its own printer before they become a quote.`

type RunResult = { outputs?: Record<string, { data?: { results?: Estimate[] } }> }

/**
 * Prices the slicer's rows before the result reaches the model. The rates stay in
 * your code, and the model reads prices instead of multiplying.
 */
export function withPrices(tools: ReturnType<typeof spookyTools>, rates: ShopRates) {
  const { spooky_run } = tools
  const execute: typeof spooky_run.execute = async (args, context) => {
    const run = (await spooky_run.execute(args, context)) as RunResult
    for (const output of Object.values(run.outputs ?? {})) {
      const rows = output.data?.results
      if (output.data && rows?.every((row) => row.printSeconds >= 0)) output.data.results = priceEstimates(rows, rates)
    }
    return run
  }
  return { ...tools, spooky_run: { ...spooky_run, execute } }
}

export function quotingAgent(options: { modelUrl: string; question: string; rates?: ShopRates }) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    defaultBudgetUsd: 0.1,
    // The slicer runs offline. Its machine reaches this one host, to fetch the STL.
    defaultEgress: { allowedDomains: [new URL(options.modelUrl).hostname] },
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt: `Model URL: ${options.modelUrl}\n\n${options.question}`,
    tools: withPrices(tools, options.rates ?? exampleRates),
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [modelUrl, question = "What's the cheapest way to print this in PETG?"] = process.argv.slice(2)
  if (!modelUrl) throw new Error("Usage: agent.ts <stl-url> [question]")
  const { answer, calls } = await quotingAgent({ modelUrl, question })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
