// Runs the estimates directly, without a model, prices them and prints what the run cost.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/3d-print-quote/run.ts [stl-url] [--by-layer]
//
// Without a URL it quotes fixtures/cube.stl, a 20 mm cube.
import { spooky } from "@spookysh/sdk"
import { readFileSync } from "node:fs"
import { estimatesByLayer, exampleRates, priceEstimates, printEstimates, profileGrid } from "./pipeline.js"

const args = process.argv.slice(2)
const modelUrl = args.find((arg) => !arg.startsWith("--"))

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY, budget: { maxUsd: 0.1 } })
const model = modelUrl
  ? sp.url(modelUrl, "part.stl", "model/stl")
  : sp.text(readFileSync(new URL("./fixtures/cube.stl", import.meta.url), "utf8"), "cube.stl", "model/stl")

// Three materials, three layer heights and four infills: 36 profiles from 12 slices.
const profiles = profileGrid()

// One step, or one step per layer height at the same time.
const steps = args.includes("--by-layer")
  ? Object.values(await sp.pipeline(estimatesByLayer(sp, model, profiles)))
  : [await printEstimates(sp, model, profiles).exec()]

const estimates = steps.flatMap((step) => step.data.results)
const slices = steps.reduce((sum, step) => sum + step.data.slices, 0)
if (estimates.length !== profiles.length) {
  throw new Error(`Expected ${profiles.length} estimates, got ${estimates.length}`)
}
if (estimates.some((row) => !(row.printSeconds > 0 && row.massGrams > 0))) {
  throw new Error("An estimate has no print time or no mass")
}
console.log(`${estimates.length} estimates from ${slices} slices`)

// The rows are sorted cheapest first, so the first row of a material is its cheapest profile.
const quote = priceEstimates(estimates, exampleRates)
for (const material of new Set(profiles.map((profile) => profile.material))) {
  const best = quote.find((row) => row.material === material)!
  console.log(
    `${material}: $${best.priceUsd} at ${best.layerHeightMm} mm and ${best.infillPercent}% infill, ` +
      `${best.printHours} h, ${best.massGrams} g`,
  )
}

// Each step ran on its own machine. You wait for the slowest one and pay for the sum.
const slowestMs = Math.max(...steps.map((step) => step.meta.wallTimeMs))
const costUsd = steps.reduce((sum, step) => sum + step.meta.costUsd, 0)
console.log(`${steps.length} machines, slowest step ${slowestMs} ms, $${costUsd.toFixed(6)}`)
