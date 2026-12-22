import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { checkHead, measureBase, pinCommit, type PullRequest } from "./pipeline.js"

// Placeholders that stand in for a repository, two signed downloads and a signed upload.
const pullRequest = (sp: SpookyClient): PullRequest => ({
  repoUrl: "https://git.example.com/acme/vault.git",
  headRef: "cheaper-withdraw",
  headSha: "9f2c41d7a0b35e6c8d14f7a2b6e09c3d5a71e8f4",
  base: sp.url("https://storage.example.com/bundles/base.json", "base.json", "application/json"),
  head: sp.url("https://storage.example.com/bundles/head.json", "head.json", "application/json"),
  optimizerRuns: 200,
})
// Two placeholder rows in the shape forge.test returns. A real baseline comes from the second run.
const baseline = [
  { id: "test/Vault.t.sol:VaultTest:testDeposit()", gasUsed: 52000 },
  { id: "test/Vault.t.sol:VaultTest:testWithdraw()", gasUsed: 41000 },
]
const reportUrl = "https://storage.example.com/reports/gas.json?X-Amz-Signature=<SIGNATURE>"

const example: PipelineExample = {
  slug: "solidity-gas-regression",
  title: "Solidity gas and contract size check for a pull request",
  post: "https://spooky.sh/blog/catch-solidity-gas-regressions-pull-request-ai-agent",
  plans: {
    pin: (sp) => pinCommit(sp, pullRequest(sp)),
    baseline: (sp) => measureBase(sp, pullRequest(sp)),
    check: (sp) => checkHead(sp, pullRequest(sp), baseline, reportUrl),
  },
  // Each of the three runs gets this ceiling. The largest can reserve $0.048.
  budgetUsd: 0.05,
  costs: {
    // No recording backs these durations. They are planning figures for a repository of about
    // 50 contracts and 100 unit tests. Replace them with the `meta.wallTimeMs` of your own steps.
    steps: [
      { step: "git.inspect", computeUnits: 8, seconds: 5, basis: "assumed" },
      { step: "forge.test", computeUnits: 32, seconds: 20, basis: "assumed" },
      { step: "solc.compile", computeUnits: 8, seconds: 5, basis: "assumed" },
      { step: "forge.compareGas", computeUnits: 32, seconds: 20, basis: "assumed" },
      { step: "solc.compareBuilds", computeUnits: 16, seconds: 10, basis: "assumed" },
    ],
    // One machine has to fit Forge, and it stays up while the model works: five tool
    // commands, plus one each to fetch the base branch and the pull request.
    sandbox: { vcpus: 4, memoryGib: 8, setupSeconds: 45, modelTurns: 7, secondsPerTurn: 5 },
  },
}

export default example
