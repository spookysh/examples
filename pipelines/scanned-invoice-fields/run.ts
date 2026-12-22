// Runs the pipeline directly, without a model, checks the answer and prints what the run cost.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/scanned-invoice-fields/run.ts <scan-url> [total on the purchase order]
import { spooky, type SlmGenerateData } from "@spookysh/sdk"
import { invoiceFields, invoiceFieldsFromPdf } from "./pipeline.js"

const [scanUrl, expectedTotal] = process.argv.slice(2)
if (!scanUrl) throw new Error("Usage: run.ts <scan-url> [expected total]")

// rapidocr.extract takes six image types. A PDF goes through pdf.renderPage first.
const types: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  tif: "image/tiff",
  tiff: "image/tiff",
  gif: "image/gif",
  bmp: "image/bmp",
}
const extension = new URL(scanUrl).pathname.split(".").pop()?.toLowerCase() ?? ""
const mimeType = types[extension]
if (!mimeType) throw new Error("The scan must be a PDF, PNG, JPEG, WebP, TIFF, GIF or BMP file")

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY, budget: { maxUsd: 0.1 } })
const scan = sp.url(scanUrl, "invoice." + extension, mimeType)
const pipeline = extension === "pdf" ? invoiceFieldsFromPdf(sp, scan) : invoiceFields(sp, scan)

// runPlan() reports the whole run. .exec() would report the final step only.
const run = await sp.runPlan(pipeline.toPlan({ budget: { maxUsd: 0.1 } }))
// The plan returns the last step alone. The OCR text and the redaction report never come back.
const [output] = Object.values(run.outputs ?? {}) as Array<{ data: SlmGenerateData }>
if (!output) throw new Error("The run returned no result")
const fields = (output.data.json ?? {}) as Record<string, unknown>

// The small model's answer is a draft. Check it before anything is posted to the ledger.
const problems: string[] = []
if (output.data.finishReason !== "eog") problems.push("generation stopped at the token limit")
for (const key of ["invoice_number", "invoice_date", "due_date"]) {
  const value = fields[key]
  if (typeof value !== "string" || !value.trim()) problems.push(key + " is missing")
  // pii.redact can replace harmless text. A tag here means it took a field you need.
  else if (/\[[A-Z_]+\]/.test(value)) problems.push(key + " is a redaction tag")
}
const cents = typeof fields.total_usd === "number" ? fields.total_usd * 100 : NaN
if (!(cents > 0) || Math.abs(cents - Math.round(cents)) > 1e-6) {
  problems.push("total_usd isn't a positive amount in whole cents")
}
if (expectedTotal && Math.round(cents) !== Math.round(Number(expectedTotal) * 100)) {
  problems.push("total_usd doesn't match the expected " + expectedTotal)
}

console.log(fields)
console.log(problems.length ? "Review by hand: " + problems.join("; ") : "Checks passed")
console.log(`${run.vmCount} machines, ${run.wallTimeMs} ms, $${run.costUsd}`)
if (problems.length) process.exitCode = 1
