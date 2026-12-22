import type { SpookyClient, SpookyInput } from "@spookysh/sdk"

// Each function returns a pipeline. Nothing is provisioned until you call .exec().
// Every action here is an offline tool: no step calls a model API.

/** The fields the ledger needs. The schema fixes their names and types, not their values. */
export const invoiceSchema = {
  type: "object",
  properties: {
    invoice_number: { type: "string" },
    invoice_date: { type: "string" },
    due_date: { type: "string" },
    total_usd: { type: "number" },
  },
  required: ["invoice_number", "invoice_date", "due_date", "total_usd"],
}

export const prompt = "Extract the invoice ID, issue date, due date and total in USD. Keep the dates as printed."

// A custom list replaces the ten defaults, which include "date of birth" and "address".
export const labels = ["person", "email", "bank account number"]

/** A scanned image (PNG, JPEG, WebP, TIFF, GIF or BMP) to four invoice fields as JSON. */
export const invoiceFields = (sp: SpookyClient, scan: SpookyInput) =>
  sp.rapidocr
    .extract({ input: scan, outputFormat: "txt" })
    .compute(16) // 2 vCPUs, 4 GB
    .pipe((text) => sp.pii.redact({ input: text, labels, redactionStyle: "label", includeEntityText: false }))
    .compute(16) // 2 vCPUs, 4 GB
    .pipe((redacted) => sp.slm.generate({ input: redacted, prompt, jsonSchema: invoiceSchema, temperature: 0 }))
    .compute(32) // 4 vCPUs, 8 GB: the language model is the heavy step

/** One page of a scanned PDF, rendered to an image, then the same three steps. */
export const invoiceFieldsFromPdf = (sp: SpookyClient, pdf: SpookyInput, page = 1) =>
  sp.pdf
    .renderPage({ input: pdf, page, dpi: 150, format: "png" }) // Letter at 150 dpi is 1,650 px tall
    .compute(16) // 2 vCPUs, 4 GB: the tool's default size
    .pipe((image) => invoiceFields(sp, image))
