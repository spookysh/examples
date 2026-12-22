import type { SpookyClient, SpookyInput } from "@spookysh/sdk"

// Nothing here starts a machine. pinCommit returns a step to .exec(). The other two return
// the branches of one run for sp.pipeline(), which runs them at the same time.
//
// A bundle is one JSON file with a revision's contracts and tests:
// {"sources":{"src/Vault.sol":"...","test/Vault.t.sol":"..."}}. bundle.ts writes one.

export interface PullRequest {
  /** HTTPS clone URL of the repository. */
  repoUrl: string
  /** The pull request's branch, and the commit its bundle was built from. */
  headRef: string
  headSha: string
  /** Bundles of the base branch and of the pull request. */
  base: SpookyInput
  head: SpookyInput
  /** The optimizer runs you release with. Without it, forge and solc leave the optimizer off. */
  optimizerRuns: number
}

/** One row per passing test on the base branch, in the shape forge.compareGas takes. */
export type GasBaseline = ReadonlyArray<{ id: string; gasUsed: number }>

/** Run 1. Fails unless the branch still points at the commit that was bundled. */
export const pinCommit = (sp: SpookyClient, pr: PullRequest) =>
  sp.git
    .inspect({ repoUrl: pr.repoUrl, ref: pr.headRef, expectedCommitSha: pr.headSha, extensionLimit: 0 })
    .compute(8) // 1 vCPU, 2 GB: a shallow clone with no checkout

/** Run 2. The base branch: gas per test, and the size of every contract. */
export const measureBase = (sp: SpookyClient, pr: PullRequest) => () => ({
  baseline: sp.forge
    .test({ input: pr.base, optimizerRuns: pr.optimizerRuns, previewLimit: 100 })
    .compute(32), // 4 vCPUs, 8 GB: compiles the project and runs every test
  baseSize: sp.solc
    .compile({ input: pr.base, optimizerRuns: pr.optimizerRuns, previewLimit: 100 })
    .compute(8), // 1 vCPU, 2 GB: one compiler run
})

/** Run 3. The pull request: gas against the baseline, and size under two optimizer settings. */
export const checkHead = (
  sp: SpookyClient,
  pr: PullRequest,
  baseline: GasBaseline,
  reportUrl: string,
  compareRuns = 10_000,
) => () => ({
  gas: sp.forge
    .compareGas({ input: pr.head, optimizerRuns: pr.optimizerRuns, baseline, previewLimit: 100 })
    .compute(32) // the same size as the baseline, so only the code differs
    .saveTo(reportUrl), // the report with every test, past the 100-row preview
  headSizes: sp.solc
    .compareBuilds({ input: pr.head, optimizerRuns: [pr.optimizerRuns, compareRuns], previewLimit: 100 })
    .compute(16), // 2 vCPUs, 4 GB: the two settings compile side by side
})
