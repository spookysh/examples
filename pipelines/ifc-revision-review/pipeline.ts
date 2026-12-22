import type { SpookyClient, SpookyInput } from "@spookysh/sdk"

// Each function returns the branches of one run. Nothing is provisioned until you pass it to
// sp.pipeline(), which starts every branch at the same time, each on its own machine.

/** Two issues of one IFC model and the requirements both have to meet. */
export interface Issue {
  /** The model as it was last issued. */
  readonly previous: SpookyInput
  /** The model the consultant sent back. */
  readonly revised: SpookyInput
  /** The project's IDS 1.0 document. */
  readonly requirements: SpookyInput
}

/** Reads each model's schema, length unit and element counts. Run it first. */
export const inspectModels = (sp: SpookyClient, { previous, revised }: Issue) => () => ({
  previous: sp.ifcopenshell.inspect({ input: previous }).compute(8), // 1 vCPU, 2 GB: no meshing
  revised: sp.ifcopenshell.inspect({ input: revised }).compute(8),
})

/** What changed between the two issues, and the IDS audit of each. */
export const reviewRevision = (sp: SpookyClient, issue: Issue, rows = 20) => () => ({
  changes: sp.ifcopenshell
    .diff({
      input: issue.previous,
      other: issue.revised,
      checks: ["attributes", "geometry", "properties"],
      previewLimit: rows,
    })
    .compute(16), // 2 vCPUs, 4 GB: the comparison holds both models in memory
  // Auditing both issues separates the failures this revision introduced from the ones it inherited.
  before: sp.ifcopenshell
    .validateIds({ input: issue.previous, other: issue.requirements, previewLimit: rows })
    .compute(8), // 1 vCPU, 2 GB
  after: sp.ifcopenshell
    .validateIds({ input: issue.revised, other: issue.requirements, previewLimit: rows })
    .compute(8),
})

/** The same review, plus a GLB of the revised model written to your storage. */
export const reviewWithPreview = (sp: SpookyClient, issue: Issue, putUrl: string, rows = 20) => () => ({
  ...reviewRevision(sp, issue, rows)(),
  preview: sp.ifcopenshell
    .toGlb({ input: issue.revised })
    .compute(32) // 4 vCPUs, 8 GB, the tool's default: meshing is the heavy step
    .saveTo(putUrl),
})
