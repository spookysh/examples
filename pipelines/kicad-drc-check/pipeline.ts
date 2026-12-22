import type { PlanBuilder, SpookyClient, SpookyInput } from "@spookysh/sdk"

// Each function returns a pipeline. Nothing is provisioned until you run it.
// A board is one standalone .kicad_pcb file. Project settings, custom rule files
// and library tables aren't read.

/** "error" is a fabrication gate. "all" is a design review. The counts follow this filter. */
export type Severity = "all" | "error" | "warning"

/** Design rule check of one board, with the first 20 findings inline. */
export const checkBoard = (sp: SpookyClient, board: SpookyInput, severity: Severity = "all") =>
  sp.kicad
    .checkBoard({ input: board, severity, allTrackErrors: true, previewLimit: 20 })
    .compute(8) // 1 vCPU, 2 GB. The tool's default is 32.

/** The same check on every board of a batch. Each board gets its own machine, in one run. */
export const checkBatch =
  (sp: SpookyClient, boards: ReadonlyArray<SpookyInput>, severity: Severity = "all") =>
  ($: PlanBuilder) => ({
    boards: $.map(
      boards,
      (board) =>
        sp.kicad
          // The counts cover every finding. A short preview keeps a batch readable.
          .checkBoard({ input: board, severity, allTrackErrors: true, previewLimit: 5 })
          .compute(8),
      // "collect": a file KiCad can't read fails its own item, and the others still run.
      { concurrency: 8, onError: "collect" },
    ),
  })

/** One board, with every finding written to your storage as JSON. */
export const fullReport = (sp: SpookyClient, board: SpookyInput, putUrl: string, severity: Severity = "all") =>
  sp.kicad
    .checkBoard({ input: board, severity, allTrackErrors: true, previewLimit: 20 })
    .compute(8)
    .saveTo(putUrl)
