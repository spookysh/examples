import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { estimatesByLayer, printEstimates, profileGrid } from "./pipeline.js"

// A placeholder that stands in for a signed download of the customer's upload.
const model = (sp: SpookyClient) => sp.url("https://storage.example.com/uploads/bracket.stl", "bracket.stl", "model/stl")

const example: PipelineExample = {
  slug: "3d-print-quote",
  title: "STL to print time, filament mass and a priced quote",
  post: "https://spooky.sh/blog/estimate-3d-print-time-filament-from-stl-ai-agent",
  plans: {
    // Every material in one step: 36 profiles, 12 slices.
    estimates: (sp) => printEstimates(sp, model(sp), profileGrid()),
    // "What's the cheapest way to print this in PETG?": 12 profiles, the same 12 slices.
    quote: (sp) => printEstimates(sp, model(sp), profileGrid(["PETG"])),
    // Every material as three steps at the same time, four slices each.
    byLayer: (sp) => estimatesByLayer(sp, model(sp), profileGrid()),
  },
  budgetUsd: 0.1,
  costs: {
    // The slicer's time is the recording behind the print example on spooky.sh: a 96 mm pen cup
    // (964,884 bytes of STL), 36 profiles and 12 slices in 44,451 ms. The slicer ran locally on four
    // vCPUs. The figure excludes machine startup and transfers, and hosted timings differ.
    // Record your own with `meta.wallTimeMs`.
    steps: [
      {
        step: "cura-engine.estimateBatch",
        computeUnits: 32,
        seconds: 44.5,
        basis: "measured",
        note: "print-estimates.json, the recording behind the 3D print example on spooky.sh: 4 vCPUs, 36 profiles",
      },
    ],
    // One machine has to fit the slicer, and it stays up while the model works:
    // fetch the STL, run the slicer for each profile, read the times and volumes out of its log.
    sandbox: { vcpus: 4, memoryGib: 8, setupSeconds: 45, modelTurns: 3, secondsPerTurn: 5 },
  },
}

export default example
