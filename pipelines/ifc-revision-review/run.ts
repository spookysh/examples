// Runs the review directly, without a language model, and prints what it cost.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/ifc-revision-review/run.ts [glb-upload-url]
//   npx tsx pipelines/ifc-revision-review/run.ts <previous-url> <revised-url> <ids-url> [glb-upload-url]
import { readFileSync } from "node:fs"
import { spooky } from "@spookysh/sdk"
import { inspectModels, reviewRevision, reviewWithPreview, type Issue } from "./pipeline.js"

const args = process.argv.slice(2)
const [previousUrl, revisedUrl, idsUrl] = args.length >= 3 ? args : []
const uploadUrl = args.length >= 3 ? args[3] : args[0]

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY, budget: { maxUsd: 0.1 } })

// Without URLs the script reviews the bundled fixtures. They are small enough to travel in the plan.
const fixture = (name: string, mimeType: string) =>
  sp.text(readFileSync(new URL("fixtures/" + name, import.meta.url), "utf8"), name, mimeType)
const issue: Issue =
  previousUrl && revisedUrl && idsUrl
    ? {
        previous: sp.url(previousUrl, "previous.ifc", "application/x-step"),
        revised: sp.url(revisedUrl, "revised.ifc", "application/x-step"),
        requirements: sp.url(idsUrl, "requirements.ids", "application/xml"),
      }
    : {
        previous: fixture("model.ifc", "application/x-step"),
        revised: fixture("revised.ifc", "application/x-step"),
        requirements: fixture("requirements.ids", "application/xml"),
      }

const started = Date.now()
const models = await sp.pipeline(inspectModels(sp, issue))
const [was, now] = [models.previous.data, models.revised.data]
// diff compares two models of one schema. Stop here, on the two smallest machines, if they differ.
if (was.schema !== now.schema) throw new Error(`diff needs one schema, got ${was.schema} and ${now.schema}`)
console.log(`${now.schema}: ${was.elements} elements before, ${now.elements} after`)

// 100 rows is the most a report returns inline. The counts always cover the whole report.
const withPreview = uploadUrl ? await sp.pipeline(reviewWithPreview(sp, issue, uploadUrl, 100)) : undefined
const review = withPreview ?? (await sp.pipeline(reviewRevision(sp, issue, 100)))
const { changes, before, after } = review

console.log(`${changes.data.added} added, ${changes.data.deleted} deleted, ${changes.data.changed} changed`)
for (const row of changes.data.results) console.log(" ", row.status, row.globalId, row.changes.join(", "))

// A failed row that the previous issue also had is inherited. The rest are new in this revision.
type Row = (typeof after.data.results)[number]
const key = (row: Row) => [row.specification, row.requirement, row.globalId].join(" | ")
const failed = (rows: ReadonlyArray<Row>) => rows.filter((row) => !row.passed)
const inherited = new Set(failed(before.data.results).map(key))
const remaining = new Set(failed(after.data.results).map(key))
for (const [name, audit] of [["before", before.data], ["after", after.data]] as const)
  console.log(`IDS ${name}: ${audit.failedSpecifications} of ${audit.checkedSpecifications} specifications failed`)
for (const row of failed(after.data.results).filter((row) => !inherited.has(key(row))))
  console.log("  new failure:", key(row), row.reason)
for (const row of failed(before.data.results).filter((row) => !remaining.has(key(row))))
  console.log("  fixed:", key(row))

if (withPreview) {
  const { data, destination } = withPreview.preview
  console.log(`${data.shapes} shapes, ${data.triangles} triangles, ${destination?.bytes} bytes written`)
}

// Every branch is one step, so the steps' costs add up to the cost of both runs.
const steps = [...Object.values(models), ...Object.values(review)]
const costUsd = steps.reduce((sum, step) => sum + step.meta.costUsd, 0)
console.log(`${steps.length} machines, ${Date.now() - started} ms, $${costUsd.toFixed(6)}`)
