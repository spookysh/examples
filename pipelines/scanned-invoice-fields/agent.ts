// A bookkeeping agent: the model composes the OCR, redaction and extraction pipeline itself.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/scanned-invoice-fields/agent.ts <scan-url> "What do we owe on this invoice?"
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"

export const system = `You read scanned supplier invoices for an accounts-payable team with Spooky.

spooky_run runs each step on its own machine. A step is
{"id","tool","action","params","compute"}.
Pass the scan as {"$url":"<scan URL>","filename":"invoice.jpg",
"mimeType":"image/jpeg"}, with the filename and mimeType of the real file.
Pass one step's output file to the next step as {"$ref":"<step id>.artifact"}.

Run one pipeline of these steps, in this order:
1. Only when the scan is a PDF: pdf.renderPage {"page":1,"dpi":150,
   "format":"png"}, compute 16. rapidocr can't read a PDF.
2. rapidocr.extract {"outputFormat":"txt"}, compute 16
3. pii.redact {"labels":["person","email","bank account number"],
   "redactionStyle":"label","includeEntityText":false}, compute 16
4. slm.generate {"temperature":0}, compute 32, with this "prompt" on one line:
   "Extract the invoice ID, issue date, due date and total in USD. Keep the
   dates as printed."
   and this "jsonSchema":
   {"type":"object","properties":{"invoice_number":{"type":"string"},
   "invoice_date":{"type":"string"},"due_date":{"type":"string"},
   "total_usd":{"type":"number"}},"required":["invoice_number",
   "invoice_date","due_date","total_usd"]}
Set "return" to the slm.generate step only. The OCR text and the redaction
report must stay inside the pipeline, so never return the other steps.
No step writes a file to storage, so no step needs "saveTo".

Call spooky_catalog with {"tools":["pdf","rapidocr","pii","slm"]} for a
parameter you don't know.
slm.generate is a small model and can misread a field. If finishReason is
not "eog", say the extraction failed. Otherwise answer with the four fields
exactly as returned, and say they are unchecked until someone compares the
total with the purchase order. Report values from tool results only.`

export function invoiceAgent(options: { scanUrl: string; question: string }) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    defaultBudgetUsd: 0.1,
    // The first machine fetches the scan. No other step has a reason to connect anywhere.
    defaultEgress: { allowedDomains: [new URL(options.scanUrl).hostname] },
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt: `Scan URL: ${options.scanUrl}\n\n${options.question}`,
    tools,
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [scanUrl, question = "Read this invoice and give me its number, both dates and the total."] =
    process.argv.slice(2)
  if (!scanUrl) throw new Error("Usage: agent.ts <scan-url> [question]")
  const { answer, calls } = await invoiceAgent({ scanUrl, question })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
