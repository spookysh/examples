// A review agent: the model pins the commit, measures the base branch, then composes
// and runs the check of the pull request itself.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/solidity-gas-regression/agent.ts <repo-url> <branch> <commit-sha> \
//     <base-bundle-url> <head-bundle-url> <report-upload-url> "Does this change cost more gas?"
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"

export const system = `You review Solidity pull requests for gas and contract size with Spooky.

spooky_run runs each step on its own machine. A step is
{"id","tool","action","params","compute"}. Steps in one run that don't
reference each other run at the same time. List every step id in "return".
Pass a bundle as {"$url":"<bundle URL>","filename":"head.json",
"mimeType":"application/json"}.
A failed run doesn't say which step failed, so keep the three runs separate.
Use the same optimizerRuns in every step, or the numbers don't compare.
Use 200 unless the user names another.

1. Run one git.inspect step, compute 8: {"repoUrl":"<repository URL>",
   "ref":"<branch>","expectedCommitSha":"<commit>","extensionLimit":0}.
   If it fails, the branch has moved or can't be cloned. Stop and say so.
2. Run two steps on the base bundle:
   forge.test {"optimizerRuns":200,"previewLimit":100}, compute 32
   solc.compile {"optimizerRuns":200,"previewLimit":100}, compute 8
   If a test fails, or total is above 100, stop and say why.
3. Build the baseline: {"id","gasUsed"} for each row whose status is
   "Success". Copy every id and number exactly as returned.
4. Run two steps on the head bundle:
   forge.compareGas {"optimizerRuns":200,"baseline":[...],
   "previewLimit":100}, compute 32. It writes the full report, so add
   "saveTo":"<report upload URL>" to the step.
   solc.compareBuilds {"optimizerRuns":[200,10000],"previewLimit":100},
   compute 16

Call spooky_catalog with {"tools":["forge","solc","git"]} for a parameter
you don't know.
Answer with the commit, each failed test with its reason, each test whose
gasDelta is above zero, and the unmatchedBaseline count. For each contract
under src/ give runtimeBytes on the base branch and on the pull request, and
flag any above 24,576. Report numbers from tool results only.`

export function gasReviewAgent(options: {
  repoUrl: string
  branch: string
  commitSha: string
  baseUrl: string
  headUrl: string
  reportUrl: string
  question: string
}) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const urls = [options.repoUrl, options.baseUrl, options.headUrl, options.reportUrl]
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    defaultBudgetUsd: 0.05,
    // git.inspect is a web tool. These hosts are all that a run can reach.
    defaultEgress: { allowedDomains: urls.map((url) => new URL(url).hostname) },
    // A test row is over 100 bytes, so 100 of them don't fit in the default 8,192.
    defaultMaxInlineBytes: 32_768,
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt:
      `Repository URL: ${options.repoUrl}\nBranch: ${options.branch}\nCommit: ${options.commitSha}\n` +
      `Base bundle URL: ${options.baseUrl}\nHead bundle URL: ${options.headUrl}\n` +
      `Report upload URL: ${options.reportUrl}\n\n${options.question}`,
    tools,
    // Three runs, one catalog lookup, the answer, and room to correct a rejected plan.
    maxSteps: 8,
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [repoUrl, branch, commitSha, baseUrl, headUrl, reportUrl, question = "Does this change cost more gas?"] =
    process.argv.slice(2)
  if (!repoUrl || !branch || !commitSha || !baseUrl || !headUrl || !reportUrl) {
    throw new Error(
      "Usage: agent.ts <repo-url> <branch> <commit-sha> <base-bundle-url> <head-bundle-url> <report-upload-url> [question]",
    )
  }
  const { answer, calls } = await gasReviewAgent({ repoUrl, branch, commitSha, baseUrl, headUrl, reportUrl, question })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
