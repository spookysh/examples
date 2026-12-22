// Runs the study directly, without a model, and prints each variant's load, action time and cost.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/energyplus-insulation-study/run.ts [model.epJSON] [thicknesses in metres]
import { spooky } from "@spookysh/sdk"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { insulationStudy, insulationVariants } from "./pipeline.js"

const sample = fileURLToPath(new URL("./fixtures/room.epJSON", import.meta.url))
const [modelPath = sample, list = "0.05,0.1,0.15,0.2"] = process.argv.slice(2)
const thicknesses = list.split(",").map(Number)
if (thicknesses.length > 64 || thicknesses.some((metres) => !(metres > 0)))
  throw new Error("Usage: run.ts [model.epJSON] [up to 64 thicknesses such as 0.05,0.1,0.15,0.2]")

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
const variants = insulationVariants(sp, readFileSync(modelPath, "utf8"), thicknesses)

// Each variant reserves $0.008 before it starts: 8 compute units for the 300-second timeout.
// One cent per variant covers that worst case.
const budget = { maxUsd: thicknesses.length / 100 }
const started = Date.now()
const { variants: study } = await sp.pipeline(insulationStudy(sp, variants), { budget })
const elapsedMs = Date.now() - started

for (const item of study.items) {
  if (!item.ok) console.log(`${thicknesses[item.index]} m failed: ${item.error.code} ${item.error.message}`)
}
const done = study.items.flatMap((item) => (item.ok ? [{ metres: thicknesses[item.index], ...item.result }] : []))
const first = done[0]
if (!first) throw new Error("No variant finished")
// Loads compare only when every variant simulated the same days.
if (done.some(({ data }) => data.mode !== first.data.mode || data.hours !== first.data.hours))
  throw new Error("The variants simulated different periods")

for (const { metres, data, meta } of done) {
  const change = (100 * (data.sensibleHeatingKwh / first.data.sensibleHeatingKwh - 1)).toFixed(1)
  console.log(
    `${metres} m: ${data.sensibleHeatingKwh.toFixed(2)} kWh heating (${change}%), ` +
      `${data.electricityKwh} kWh electricity, ${data.warningCount} warnings, ${meta.wallTimeMs} ms, $${meta.costUsd}`,
  )
  // Read a warning before you trust the load next to it.
  for (const warning of data.warnings) console.log(`  ${warning}`)
}

// sp.pipeline() resolves with results and no run summary, so add up the steps and time the call.
const costUsd = done.reduce((sum, { meta }) => sum + meta.costUsd, 0)
const longestMs = Math.max(...done.map(({ meta }) => meta.wallTimeMs))
console.log(
  `${done.length} machines, ${first.data.hours} simulated hours each, longest action ${longestMs} ms, ` +
    `${elapsedMs} ms elapsed, $${costUsd.toFixed(6)}`,
)
