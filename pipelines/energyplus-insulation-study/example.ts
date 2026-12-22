import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { insulationStudy } from "./pipeline.js"

// Placeholders that stand in for four complete copies of the model. In a real plan each
// $inlineText holds a whole epJSON document: 4,990 bytes for fixtures/room.epJSON.
const thicknesses = [0.05, 0.1, 0.15, 0.2]
const variants = (sp: SpookyClient) =>
  thicknesses.map((metres) =>
    sp.text(`<EPJSON_MODEL_WITH_${metres}_M_INSULATION>`, `insulation-${metres}m.epJSON`, "application/json"),
  )

const example: PipelineExample = {
  slug: "energyplus-insulation-study",
  title: "EnergyPlus insulation thickness study in parallel",
  post: "https://spooky.sh/blog/run-energyplus-parametric-insulation-study-ai-agent",
  plans: {
    study: (sp) => insulationStudy(sp, variants(sp)),
  },
  // Worst case: four steps of 8 compute units, each running to its 300-second timeout, is $0.032.
  budgetUsd: 0.05,
  costs: {
    // The platform repository holds no recorded EnergyPlus duration. 18 seconds is the figure
    // Spooky's own estimate uses for a step of this kind, so the table's total equals the plan
    // check's estimate. Replace it with the action time run.ts prints for your model.
    steps: thicknesses.map(() => ({
      step: "energyplus.simulate",
      computeUnits: 8,
      seconds: 18,
      basis: "assumed" as const,
    })),
    // One machine sized for a single simulation runs the four variants one after another.
    // Six commands: write the variants, four simulations, read the totals.
    sandbox: { vcpus: 1, memoryGib: 2, setupSeconds: 45, modelTurns: 6, secondsPerTurn: 5 },
  },
}

export default example
