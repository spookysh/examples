// Runs the comparison directly, without a model, and prints what the run cost.
// Without arguments it nests the fixture on rolls 100 and 150 units wide.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/fabric-marker-nesting/run.ts [pattern.json] [roll widths] [upload-url]
import { spooky } from "@spookysh/sdk"
import { readPattern } from "./pattern.js"
import { compareMarkers, markerFor, pieceCount, plotMarker } from "./pipeline.js"

const [patternPath, widths = "100,150", plotUrl] = process.argv.slice(2)
const pattern = readPattern(patternPath)
const rollWidths = widths.split(",").map(Number)
if (rollWidths.some((width) => !(width > 0))) throw new Error("Roll widths look like 100,150")
const started = Date.now()

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
const markers = rollWidths.map((width) => markerFor(sp, pattern, width))
const variants = await sp.pipeline(compareMarkers(sp, markers), { budget: { maxUsd: 0.1 } })

const nested = []
for (const [grain, map] of Object.entries(variants)) {
  for (const item of map.items) {
    if (!item.ok) {
      const { code, message } = item.error
      console.log(`${grain}, roll ${rollWidths[item.index]}: ${code} ${message}`)
      continue
    }
    const { data, meta, truncated } = item.result
    // Quote a yield only for a marker that holds every piece of the order.
    const complete = !truncated && data.placements.length === pieceCount(pattern)
    if (!complete) throw new Error("Incomplete marker")
    nested.push({ grain, data, meta })
  }
}
console.table(
  nested.map(({ grain, data, meta }) => ({
    grain,
    rollWidth: data.stripHeight,
    markerLength: Number(data.stripLength.toFixed(2)),
    efficiency: (data.utilization * 100).toFixed(1) + "%",
    actionMs: meta.wallTimeMs,
  })),
)
const costUsd = nested.reduce((sum, { meta }) => sum + meta.costUsd, 0)
const elapsed = Date.now() - started
console.log(`${nested.length} machines, ${elapsed} ms end to end, $${costUsd.toFixed(6)}`)

// With an upload URL, draw the most efficient marker that keeps every piece as drawn.
const [best] = nested
  .filter(({ grain }) => grain === "directional")
  .sort((a, b) => b.data.utilization - a.data.utilization)
if (plotUrl && best) {
  const marker = markerFor(sp, pattern, best.data.stripHeight)
  const layout = sp.json(best.data, "layout.json")
  const sheet = await plotMarker(sp, marker, layout, plotUrl).exec({ budget: { maxUsd: 0.1 } })
  const { destination, meta } = sheet
  console.log(`Sheet for roll ${best.data.stripHeight}: ${destination?.bytes} bytes, $${meta.costUsd}`)
}
