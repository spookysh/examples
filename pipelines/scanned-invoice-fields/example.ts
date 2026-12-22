import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { invoiceFields, invoiceFieldsFromPdf } from "./pipeline.js"

// Placeholders that stand in for signed downloads from the accounts-payable inbox.
const scan = (sp: SpookyClient, name: string, mimeType: string) =>
  sp.url("https://storage.example.com/invoices/" + name, name, mimeType)

const example: PipelineExample = {
  slug: "scanned-invoice-fields",
  title: "Scanned invoice to invoice number, dates and total",
  post: "https://spooky.sh/blog/extract-invoice-fields-scanned-pdf-offline-ocr-ai-agent",
  plans: {
    image: (sp) => invoiceFields(sp, scan(sp, "invoice.jpg", "image/jpeg")),
    pdf: (sp) => invoiceFieldsFromPdf(sp, scan(sp, "invoice.pdf", "application/pdf")),
  },
  budgetUsd: 0.1,
  costs: {
    // The Spooky homepage recorded these three steps on one 864 × 1,152 pixel JPEG invoice of 26 lines:
    // 19,676 ms in total, run locally, without transfers or machine startup. The recording has no
    // per-step times and doesn't state its CPU limits, so the split below is assumed. It adds up to
    // the recorded total. Record your own with `meta.wallTimeMs`, or read the line run.ts prints.
    steps: [
      { step: "rapidocr.extract", computeUnits: 16, seconds: 4, basis: "assumed", note: "one page of 26 lines" },
      { step: "pii.redact", computeUnits: 16, seconds: 4, basis: "assumed", note: "three labels" },
      { step: "slm.generate", computeUnits: 32, seconds: 11.7, basis: "assumed", note: "four fields as JSON" },
    ],
    // One machine has to fit the language model, and it stays up while the agent works.
    sandbox: { vcpus: 4, memoryGib: 8, setupSeconds: 45, modelTurns: 5, secondsPerTurn: 5 },
  },
}

export default example
