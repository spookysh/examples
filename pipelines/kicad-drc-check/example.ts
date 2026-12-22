import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { checkBatch, checkBoard, fullReport } from "./pipeline.js"

// Placeholders that stand in for signed downloads of four revisions and a signed upload.
const board = (sp: SpookyClient, revision: string) =>
  sp.url(
    "https://storage.example.com/boards/controller-rev-" + revision + ".kicad_pcb",
    "controller-rev-" + revision + ".kicad_pcb",
    "application/x-kicad-pcb",
  )
const upload = "https://storage.example.com/reports/controller-rev-d.drc.json?X-Amz-Signature=<SIGNATURE>"

// One check, as it appears in the cost tables. No recording of a hosted KiCad run exists in
// the platform repository, so 18 seconds is the duration sp.estimate() assumes for this action:
// the batch plan's estimatedUsd, $0.00192, divided over four steps of 8 CU.
// Replace it with `meta.wallTimeMs` from your own boards.
const check = {
  step: "kicad.checkBoard",
  computeUnits: 8,
  seconds: 18,
  basis: "assumed",
  note: "sp.estimate() planning figure, one board",
} as const

const example: PipelineExample = {
  slug: "kicad-drc-check",
  title: "KiCad board DRC without installing KiCad",
  post: "https://spooky.sh/blog/check-kicad-board-drc-without-installing-kicad-ai-agent",
  plans: {
    check: (sp) => checkBoard(sp, board(sp, "d")),
    batch: (sp) => checkBatch(sp, ["a", "b", "c", "d"].map((revision) => board(sp, revision)), "error"),
    report: (sp) => fullReport(sp, board(sp, "d"), upload),
  },
  // Each board reserves 8 CU for the 300-second default timeout: $0.008. This covers 12 boards.
  budgetUsd: 0.1,
  costs: {
    // The batch plan: four boards, four machines.
    steps: [check, check, check, check],
    // One machine sized for a single check, kept up while the model types six commands:
    // fetch the boards, one check per board, read the reports.
    sandbox: { vcpus: 1, memoryGib: 2, setupSeconds: 45, modelTurns: 6, secondsPerTurn: 5 },
  },
}

export default example
