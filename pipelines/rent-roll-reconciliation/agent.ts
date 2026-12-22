// A reconciliation agent: the model reads both headers, then writes the export, the SQL and the runs itself.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/rent-roll-reconciliation/agent.ts <rent-roll-url> <ledger-url> <csv-upload-url> <csv-download-url> "Which units differ?"
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"

export const system = `You reconcile a rent roll PDF against a ledger export with Spooky.

spooky_run runs each step on its own machine. A step is
{"id","tool","action","params","compute"}.
Pass a file as {"$url":"<URL>","filename":"<name>","mimeType":"<type>"}.
Name the files rent-roll.pdf (application/pdf), ledger.csv (text/csv) and
rent-roll.csv (text/csv).
duckdb.query can't take another step's output in "inputs". Save the CSV
with "saveTo" in one run and read it from its download URL in the next.

1. Run two steps in one call. Set "return" to both step ids.
   camelot.extract {"pages":[1],"flavor":"lattice","previewLimit":5},
   compute 8
   duckdb.inspect on the ledger with
   {"csv":{"header":true,"allVarchar":true},"sampleLimit":3}, compute 8
   If tableCount is 0, run it once more with "flavor":"stream" and keep
   that flavor for step 2. Stop and say why if tableCount is above 1, if
   the first row isn't a header, or if you can't tell which columns hold
   the unit and the rent.
2. Run camelot.toCsv {"pages":[1],"flavor":"lattice","table":1},
   compute 8, with "saveTo":"<CSV upload URL>".
3. Run duckdb.query, compute 8, with
   "inputs":{"roll":<the saved CSV>,"ledger":<the ledger>},
   "csv":{"roll":{"header":true,"allVarchar":true},
   "ledger":{"header":true,"allVarchar":true}} and "previewLimit":100.
   Write one SELECT that full-joins roll and ledger on the trimmed unit
   column, keeps the rows where the two rents differ or a unit is in one
   file only, and orders by unit. Every column is text: put column names
   in double quotes, remove "$" and "," with replace(), and CAST to
   DECIMAL(12,2) before you compare.

Call spooky_catalog with {"tools":["camelot","duckdb"]} for a parameter you
don't know.
Answer with the number of rows in each file and, for every unit the query
returns, both rents and the difference. Take every number from a tool
result. Never copy a rent from the preview into SQL or into a file.`

export function reconciliationAgent(options: {
  rentRollUrl: string
  ledgerUrl: string
  csvUploadUrl: string
  csvDownloadUrl: string
  question: string
}) {
  const { rentRollUrl, ledgerUrl, csvUploadUrl, csvDownloadUrl } = options
  const hosts = [rentRollUrl, ledgerUrl, csvUploadUrl, csvDownloadUrl].map((url) => new URL(url).hostname)
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    defaultBudgetUsd: 0.02,
    defaultEgress: { allowedDomains: [...new Set(hosts)] },
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt:
      `Rent roll URL: ${rentRollUrl}\nLedger URL: ${ledgerUrl}\n` +
      `CSV upload URL: ${csvUploadUrl}\nCSV download URL: ${csvDownloadUrl}\n\n${options.question}`,
    tools,
    // Three runs, one retry with the other parser, and the answer.
    maxSteps: 8,
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [rentRollUrl, ledgerUrl, csvUploadUrl, csvDownloadUrl, question] = process.argv.slice(2)
  if (!rentRollUrl || !ledgerUrl || !csvUploadUrl || !csvDownloadUrl) {
    throw new Error("Usage: agent.ts <rent-roll-url> <ledger-url> <csv-upload-url> <csv-download-url> [question]")
  }
  const { answer, calls } = await reconciliationAgent({
    rentRollUrl,
    ledgerUrl,
    csvUploadUrl,
    csvDownloadUrl,
    question: question ?? "Which units have a rent that differs from the ledger?",
  })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
