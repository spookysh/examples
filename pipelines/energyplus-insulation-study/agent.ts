// An energy-modelling agent: the model writes one variant per thickness, runs them side by side
// in a single pipeline and compares the heating loads.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/energyplus-insulation-study/agent.ts [model.epJSON] "Compare 50 to 200 mm"
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"

export const system = `You run EnergyPlus parametric studies with Spooky and compare the results.

spooky_run runs each step on its own machine. A map step runs its
sub-plan once per item, with the items side by side:
{"id":"variants","kind":"map","items":[<one input per variant>],
"concurrency":<item count, at most 32>,"onError":"collect",
"subPlan":{"steps":[<step>],"return":"<step id>"}}
Inside the sub-plan, {"$ref":"$item"} is the current item.

1. Write one item per variant. Copy the user's epJSON model and change only
   the value under study, such as Material.<name>.thickness in metres.
   Each item is {"$inlineText":"<the whole model as one JSON string>",
   "filename":"insulation-<metres>m.epJSON","mimeType":"application/json"}.
   A run takes up to 64 items, and each model must be under 64 KiB.
   Each item reserves $0.008 of the budget. With $0.05, run at most six.
2. Run one pipeline that holds the map step. Its sub-plan has one step:
   {"id":"energyplus_simulate","tool":"energyplus","action":"simulate",
   "params":{"input":{"$ref":"$item"},"previewLimit":0},"compute":8}
   Set "return":["variants"].
3. Results come back in item order. For each item with "ok":true, read
   mode, hours, sensibleHeatingKwh, electricityKwh and warningCount.
   If mode or hours differ between items, don't compare them. If
   warningCount is above 0, quote the warnings before the numbers.

Call spooky_catalog with {"tools":["energyplus"]} for a parameter you don't know.
Answer with one row per variant: thickness, heating in kWh, and the change
against the first variant. Report numbers from tool results only. Without
a weather file these are design-day loads. Don't call them annual energy.`

export function studyAgent(options: { epJSON: string; question: string }) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const tools = spookyTools(sp, {
    // The model can lower this limit. It can't raise it.
    // $0.05 covers six variants that each run to the 300-second timeout.
    defaultBudgetUsd: 0.05,
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    // Minified, the sample model is 4,990 bytes. The model writes it back once per variant.
    prompt: `epJSON model:\n${JSON.stringify(JSON.parse(options.epJSON))}\n\n${options.question}`,
    tools,
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sample = fileURLToPath(new URL("./fixtures/room.epJSON", import.meta.url))
  const args = process.argv.slice(2)
  const modelPath = args[0]?.endsWith(".epJSON") ? args.shift()! : sample
  const question =
    args[0] ?? "Compare 50, 100, 150 and 200 mm of insulation and report the design-day heating for each."
  const { answer, calls } = await studyAgent({ epJSON: readFileSync(modelPath, "utf8"), question })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
