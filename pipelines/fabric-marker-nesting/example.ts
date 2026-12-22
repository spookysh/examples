import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { readPattern } from "./pattern.js"
import { compareMarkers, markerFor, nestMarker, plotMarker } from "./pipeline.js"

// The fixture's five pieces, small enough to travel inside the plan.
const pattern = readPattern()
// Placeholders that stand in for a signed download and a signed upload.
const stored = (sp: SpookyClient, name: string) =>
  sp.url("https://storage.example.com/markers/" + name, name, "application/json")
const upload = "https://storage.example.com/markers/marker.pdf?X-Amz-Signature=<SIGNATURE>"

const example: PipelineExample = {
  slug: "fabric-marker-nesting",
  title: "Fabric yield from nested pattern pieces",
  post: "https://spooky.sh/blog/estimate-fabric-yield-nesting-pattern-pieces-ai-agent",
  plans: {
    marker: (sp) => nestMarker(sp, markerFor(sp, pattern, 100)),
    compare: (sp) => compareMarkers(sp, [100, 150].map((width) => markerFor(sp, pattern, width))),
    plot: (sp) => plotMarker(sp, stored(sp, "marker-100.json"), stored(sp, "layout.json"), upload),
  },
  budgetUsd: 0.1,
  costs: {
    // No recording backs these figures. Each search is given 3 seconds, and one more second is
    // assumed for start-up and the overlap check. The sheet is one page. Replace them with the
    // `elapsedMs` of each result, or with the action times that run.ts prints.
    steps: [
      { step: "sparrow.nest", computeUnits: 16, seconds: 4, basis: "assumed", note: "roll 100, as drawn" },
      { step: "sparrow.nest", computeUnits: 16, seconds: 4, basis: "assumed", note: "roll 150, as drawn" },
      { step: "sparrow.nest", computeUnits: 16, seconds: 4, basis: "assumed", note: "roll 100, quarter turns" },
      { step: "sparrow.nest", computeUnits: 16, seconds: 4, basis: "assumed", note: "roll 150, quarter turns" },
      { step: "typst.compile", computeUnits: 8, seconds: 1, basis: "assumed", note: "one-page marker sheet" },
    ],
    // One machine has to fit a search with two workers, so the four searches run one after
    // another. It stays up while the model works: five commands plus two.
    sandbox: { vcpus: 2, memoryGib: 4, setupSeconds: 45, modelTurns: 7, secondsPerTurn: 5 },
  },
}

export default example
