// Runs the three runs directly, without a model, and prints what they cost.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/rent-roll-reconciliation/run.ts <rent-roll-url> <ledger-url> <csv-upload-url> <csv-download-url>
import { spooky } from "@spookysh/sdk"
import { differencesSql, exportRentRoll, previewFiles, reconcile, sampleColumns } from "./pipeline.js"

const [rentRollUrl, ledgerUrl, csvUploadUrl, csvDownloadUrl] = process.argv.slice(2)
if (!rentRollUrl || !ledgerUrl || !csvUploadUrl || !csvDownloadUrl) {
  throw new Error("Usage: run.ts <rent-roll-url> <ledger-url> <csv-upload-url> <csv-download-url>")
}
// Change these to the header names of your own files.
const columns = sampleColumns

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY, budget: { maxUsd: 0.02 } })
const rentRoll = sp.url(rentRollUrl, "rent-roll.pdf", "application/pdf")
const ledger = sp.url(ledgerUrl, "ledger.csv", "text/csv")

// One run, two machines: the PDF preview and the ledger's columns come back together.
const seen = await sp.pipeline(previewFiles(sp, rentRoll, ledger))
const header = seen.roll.data.results[0]?.cells ?? []
const ledgerColumns = seen.ledger.data.columns.map((column) => column.name)
if (seen.roll.data.tableCount !== 1) throw new Error(`Expected one table on page 1, found ${seen.roll.data.tableCount}`)
if (!header.includes(columns.rollUnit) || !header.includes(columns.rollRent)) {
  throw new Error(`The rent roll's first row is ${header.join(", ")}`)
}
if (!ledgerColumns.includes(columns.ledgerUnit) || !ledgerColumns.includes(columns.ledgerRent)) {
  throw new Error(`The ledger's columns are ${ledgerColumns.join(", ")}`)
}
console.log(`${seen.roll.data.rowCount - 1} rent roll rows under the header, ${seen.ledger.data.rowCount} ledger rows`)

// The CSV goes from the machine to your storage. The join reads it back from there.
const saved = await exportRentRoll(sp, rentRoll, csvUploadUrl).exec()
if (saved.data.rowCount !== seen.roll.data.rowCount) throw new Error("The export and the preview disagree on the row count")
console.log(`rent-roll.csv: ${saved.data.rowCount} rows, ${saved.data.columnCount} columns, accuracy ${saved.data.accuracy}`)

const rollCsv = sp.url(csvDownloadUrl, "rent-roll.csv", "text/csv")
const result = await reconcile(sp, rollCsv, ledger, differencesSql(columns)).exec()
console.log(`${result.data.rowCount} units differ or appear in one file only`)
console.table(result.data.previewRows)

// Each step ran on its own machine. Add up what the four of them were billed.
const steps = [seen.roll.meta, seen.ledger.meta, saved.meta, result.meta]
const wallTimeMs = steps.reduce((sum, step) => sum + step.wallTimeMs, 0)
const costUsd = steps.reduce((sum, step) => sum + step.costUsd, 0)
console.log(`${steps.length} machines, ${wallTimeMs} ms, $${costUsd.toFixed(6)}`)
