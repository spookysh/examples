import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { inspectModels, reviewRevision, reviewWithPreview, type Issue } from "./pipeline.js"

// Placeholders that stand in for three signed downloads and a signed upload.
const file = (sp: SpookyClient, name: string, mimeType: string) =>
  sp.url("https://storage.example.com/bim/" + name, name, mimeType)
const issue = (sp: SpookyClient): Issue => ({
  previous: file(sp, "tower-rev-b.ifc", "application/x-step"),
  revised: file(sp, "tower-rev-c.ifc", "application/x-step"),
  requirements: file(sp, "handover.ids", "application/xml"),
})
const upload = "https://storage.example.com/bim/tower-rev-c.glb?X-Amz-Signature=<SIGNATURE>"

const example: PipelineExample = {
  slug: "ifc-revision-review",
  title: "IFC revision review: changes, IDS audit and a GLB preview",
  post: "https://spooky.sh/blog/compare-ifc-revisions-check-ids-requirements-ai-agent",
  plans: {
    inspect: (sp) => inspectModels(sp, issue(sp)),
    review: (sp) => reviewRevision(sp, issue(sp)),
    preview: (sp) => reviewWithPreview(sp, issue(sp), upload),
  },
  budgetUsd: 0.1,
  costs: {
    // No recording backs these durations. They are planning figures for an IFC file that takes a minute
    // to compare and a minute to mesh. The bundled fixture is one wall and says nothing about timing.
    // Replace each figure with the `meta.wallTimeMs` your own files report.
    steps: [
      { step: "ifcopenshell.inspect", computeUnits: 8, seconds: 5, basis: "assumed", note: "previous issue" },
      { step: "ifcopenshell.inspect", computeUnits: 8, seconds: 5, basis: "assumed", note: "revised issue" },
      { step: "ifcopenshell.diff", computeUnits: 16, seconds: 60, basis: "assumed" },
      { step: "ifcopenshell.validateIds", computeUnits: 8, seconds: 20, basis: "assumed", note: "previous issue" },
      { step: "ifcopenshell.validateIds", computeUnits: 8, seconds: 20, basis: "assumed", note: "revised issue" },
      { step: "ifcopenshell.toGlb", computeUnits: 32, seconds: 60, basis: "assumed" },
    ],
    // One machine has to fit the mesh export, and it stays up while the agent types each command.
    sandbox: { vcpus: 4, memoryGib: 8, setupSeconds: 45, modelTurns: 8, secondsPerTurn: 5 },
  },
}

export default example
