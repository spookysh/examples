# Solidity gas and contract size check for a pull request

Check a pull request for gas regressions and bytecode growth without a Foundry runner. Git confirms the branch still points at the commit you bundled. Forge runs the tests on the base branch and on the pull request and subtracts gas test by test. solc sizes every contract on both revisions. [Read the walkthrough](https://spooky.sh/blog/catch-solidity-gas-regressions-pull-request-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The three runs as typed functions |
| [run.ts](run.ts) | Runs the check and prints the gas and size changes, the machines, their action time and cost |
| [agent.ts](agent.ts) | A model pins the commit, measures the base branch, then writes and runs the check with `spooky_run` |
| [bundle.ts](bundle.ts) | Writes a checkout's `.sol` files as the JSON bundle that Forge and solc read |
| [pin.plan.json](pin.plan.json), [baseline.plan.json](baseline.plan.json), [check.plan.json](check.plan.json) | The `spooky_run` arguments for each run, generated from `pipeline.ts` |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |

## Run it

Forge and solc read one JSON file per revision: `{"sources":{"src/Vault.sol":"...","test/Vault.t.sol":"..."}}`. Write one for the base branch and one for the pull request. The folders default to `src` and `test`. Name every other folder your imports reach.

```sh
npx tsx pipelines/solidity-gas-regression/bundle.ts <BASE_CHECKOUT> > base.json
npx tsx pipelines/solidity-gas-regression/bundle.ts <HEAD_CHECKOUT> > head.json
```

Upload both files to your storage. You need a Spooky API key, the repository's HTTPS clone URL, the pull request's branch and commit, a download URL for each bundle and a signed upload URL for the gas report.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/solidity-gas-regression/run.ts "<REPO_URL>" "<BRANCH>" "<COMMIT_SHA>" \
  "<BASE_BUNDLE_URL>" "<HEAD_BUNDLE_URL>" "<REPORT_UPLOAD_URL>"
```

The script prints the commit and its subject, then a line of totals: tests passed, tests failed, tests that use more gas and baseline tests left unmatched. It prints a line for each failed test and each test whose gas changed, a line for each contract under `src/` with its runtime size before and after, and a line such as `5 machines, <ms> ms of action time, $<cost>`. Each of the three runs is capped at $0.05.

Pass the optimizer runs you release with as a seventh argument. The default is 200.

To let a model compose the runs, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/solidity-gas-regression/agent.ts "<REPO_URL>" "<BRANCH>" "<COMMIT_SHA>" \
  "<BASE_BUNDLE_URL>" "<HEAD_BUNDLE_URL>" "<REPORT_UPLOAD_URL>" "Does this change cost more gas?"
```

## What it costs

No recording backs these durations. They are planning figures for a repository of about 50 contracts and 100 unit tests. Replace them with the action time that `run.ts` prints for your repository.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `git.inspect` | 8 CU | 5 s | assumed | $0.00013 |
| `forge.test` | 32 CU | 20 s | assumed | $0.0021 |
| `solc.compile` | 8 CU | 5 s | assumed | $0.00013 |
| `forge.compareGas` | 32 CU | 20 s | assumed | $0.0021 |
| `solc.compareBuilds` | 16 CU | 10 s | assumed | $0.00053 |
| **Total** | | **60 s** | | **$0.0051** |

Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs solidity-gas-regression`.

## Limits to know

- Forge runs zero-argument unit tests with solc 0.8.30. Fuzz tests, invariant tests, fork tests, FFI and scripts aren't run.
- A bundle holds 1 to 4,096 `.sol` files and at most 32 MiB. It carries no `foundry.toml` and no remappings, so pass `optimizerRuns`, `evmVersion` and `viaIR` as parameters.
- An inline result lists at most 100 tests. `run.ts` stops if the base branch has more.

## Change it

- For a suite over 100 tests, run `forge.test` on the base bundle on its own with `.stream()`, read every row from the JSON report and build the baseline from that.
- Add `matchTest` to both Forge steps to compare only the tests whose gas you track.
- Pass a fifth argument to `checkHead` to compare a different optimizer setting, or add `evmVersion` and `viaIR` to every step to match your release profile.
- Store the second run's results under the base branch's commit and skip that run for the next pull request. Spooky keeps no files between runs.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files.
