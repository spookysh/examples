// Runs the check directly, without a model, and prints what the three runs cost.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/solidity-gas-regression/run.ts <repo-url> <branch> <commit-sha> \
//     <base-bundle-url> <head-bundle-url> <report-upload-url> [optimizer runs]
import { spooky } from "@spookysh/sdk"
import { checkHead, measureBase, pinCommit } from "./pipeline.js"

const [repoUrl, headRef, headSha, baseUrl, headUrl, reportUrl, runs = "200"] = process.argv.slice(2)
if (!repoUrl || !headRef || !headSha || !baseUrl || !headUrl || !reportUrl) {
  throw new Error(
    "Usage: run.ts <repo-url> <branch> <commit-sha> <base-bundle-url> <head-bundle-url> <report-upload-url> [optimizer runs]",
  )
}

const sp = spooky({
  apiKey: process.env.SPOOKY_API_KEY,
  budget: { maxUsd: 0.05 },
  // git.inspect is a web tool. These hosts are all that a run can reach.
  egress: { allowedDomains: [repoUrl, baseUrl, headUrl, reportUrl].map((url) => new URL(url).hostname) },
})
const pr = {
  repoUrl,
  headRef,
  headSha,
  base: sp.url(baseUrl, "base.json", "application/json"),
  head: sp.url(headUrl, "head.json", "application/json"),
  optimizerRuns: Number(runs),
}

// Run 1. A branch that moved since its bundle was built fails here.
const commit = await pinCommit(sp, pr).exec()
console.log(`${commit.data.commitSha} "${commit.data.commitMessage}"`)

// Run 2. The base branch, with both branches of the run at the same time.
const base = await sp.pipeline(measureBase(sp, pr))
const tests = base.baseline.data
if (tests.failed) throw new Error(`${tests.failed} tests fail on the base branch`)
if (tests.total > tests.results.length) throw new Error("Over 100 tests: build the baseline from a saved report")
const baseline = tests.results.flatMap((row) =>
  row.status === "Success" && row.gasUsed !== null ? [{ id: row.id, gasUsed: row.gasUsed }] : [],
)

// Run 3. The pull request.
const head = await sp.pipeline(checkHead(sp, pr, baseline, reportUrl))
const gas = head.gas.data
console.log(
  `${gas.passed} passed, ${gas.failed} failed, ${gas.increased} use more gas, ` +
    `${gas.unmatchedBaseline} of ${baseline.length} baseline tests unmatched`,
)
for (const row of gas.results) {
  if (row.status === "Failure") console.log(`FAIL ${row.id}: ${row.reason}`)
  else if (row.gasDelta) console.log(`${row.gasDelta > 0 ? "+" : ""}${row.gasDelta} gas ${row.id}`)
}

// EIP-170: a deployed contract can hold 24,576 bytes of runtime code.
const before = new Map(base.baseSize.data.builds[0]?.results.map((row) => [row.id, row.runtimeBytes]))
const [release, alternative] = head.headSizes.data.builds
for (const row of release?.results.filter((contract) => contract.id.startsWith("src/")) ?? []) {
  const other = alternative?.results.find((contract) => contract.id === row.id)
  console.log(
    `${row.id}: ${before.get(row.id) ?? "new"} -> ${row.runtimeBytes} bytes at ${release?.optimizerRuns} runs, ` +
      `${other?.runtimeBytes} at ${alternative?.optimizerRuns}${row.runtimeBytes > 24_576 ? " OVER THE LIMIT" : ""}`,
  )
}

// Each step reports its own machine. Add them up for the whole check.
const steps = [commit, base.baseline, base.baseSize, head.gas, head.headSizes]
const total = (pick: (step: (typeof steps)[number]) => number) => steps.reduce((sum, step) => sum + pick(step), 0)
console.log(
  `${steps.length} machines, ${total((step) => step.meta.wallTimeMs)} ms of action time, ` +
    `$${total((step) => step.meta.costUsd).toFixed(6)}`,
)
