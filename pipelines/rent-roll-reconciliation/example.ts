import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { exportRentRoll, previewFiles, reconcile } from "./pipeline.js"

// Placeholders that stand in for three signed downloads and one signed upload.
const storage = "https://storage.example.com/deals/"
const rentRoll = (sp: SpookyClient) => sp.url(storage + "rent-roll.pdf", "rent-roll.pdf", "application/pdf")
const ledger = (sp: SpookyClient) => sp.url(storage + "ledger.csv", "ledger.csv", "text/csv")
const rollCsv = (sp: SpookyClient) => sp.url(storage + "rent-roll.csv", "rent-roll.csv", "text/csv")

const example: PipelineExample = {
  slug: "rent-roll-reconciliation",
  title: "Rent roll PDF reconciled against a ledger export",
  post: "https://spooky.sh/blog/reconcile-rent-roll-pdf-against-ledger-ai-agent",
  plans: {
    preview: (sp) => previewFiles(sp, rentRoll(sp), ledger(sp)),
    export: (sp) => exportRentRoll(sp, rentRoll(sp), storage + "rent-roll.csv?X-Amz-Signature=<SIGNATURE>"),
    reconcile: (sp) => reconcile(sp, rollCsv(sp), ledger(sp)),
  },
  // Each run has its own budget. The largest worst case is the preview: two steps for 300 s each, $0.016.
  budgetUsd: 0.02,
  costs: {
    // No recording backs these durations. They are planning figures for a one-page rent roll with a
    // ruled table and a ledger of a few hundred rows. Replace them with the line run.ts prints.
    steps: [
      { step: "camelot.extract", computeUnits: 8, seconds: 5, basis: "assumed", note: "one page rendered at 300 dpi" },
      { step: "duckdb.inspect", computeUnits: 8, seconds: 1, basis: "assumed", note: "a CSV of a few hundred rows" },
      { step: "camelot.toCsv", computeUnits: 8, seconds: 5, basis: "assumed", note: "the same page again" },
      { step: "duckdb.query", computeUnits: 8, seconds: 1, basis: "assumed", note: "one join of two small tables" },
    ],
    // No step needs more than 1 vCPU and 2 GiB. The session has six shell commands:
    // install, download, preview the PDF, look at the ledger, export the CSV, run the SQL.
    sandbox: { vcpus: 1, memoryGib: 2, setupSeconds: 45, modelTurns: 6, secondsPerTurn: 5 },
  },
}

export default example
