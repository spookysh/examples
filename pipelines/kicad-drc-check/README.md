# KiCad board DRC without installing KiCad

Run KiCad's design rule check on one `.kicad_pcb` file or on a batch of revisions, and read back the violations and unconnected items with their positions in millimetres. Each board is checked on its own machine by KiCad CLI 9.0.2. [Read the walkthrough](https://spooky.sh/blog/check-kicad-board-drc-without-installing-kicad-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The three pipelines as typed functions: one board, a batch, and one board with the full report saved |
| [run.ts](run.ts) | Checks the fixture or your board URLs and prints each board's counts, findings and cost |
| [agent.ts](agent.ts) | A model picks the severity, checks every board in one `spooky_run` call and explains the findings |
| [batch.plan.json](batch.plan.json), [check.plan.json](check.plan.json), [report.plan.json](report.plan.json) | The `spooky_run` arguments for each pipeline, generated from `pipeline.ts` |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |
| [fixtures/board.kicad_pcb](fixtures/board.kicad_pcb) | A 442-byte board with two tracks, copied from the platform's test fixtures |

## Run it

You need a Spooky API key. With no arguments, the script checks the bundled fixture.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/kicad-drc-check/run.ts
```

To check your own boards, pass one URL per board. Each must be downloadable by the step's machine, such as a signed URL from your storage. They're checked in one run, eight at a time.

```sh
npx tsx pipelines/kicad-drc-check/run.ts "<BOARD_URL>" "<BOARD_URL>"
SEVERITY=error npx tsx pipelines/kicad-drc-check/run.ts "<BOARD_URL>"
```

The script prints one line per board such as `<name>: <n> errors, <n> warnings, <n> unconnected`, then each previewed finding with its rule, message and item positions, and a last line such as `4 machines, slowest check <ms> ms, $<cost>`. It exits with status 1 if a board has errors or can't be read. The budget is $0.01 per board.

To let a model compose the pipeline, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/kicad-drc-check/agent.ts "Which revisions can go to fabrication?" "<BOARD_URL>" "<BOARD_URL>"
```

## What it costs

The platform repository holds no recording of a hosted KiCad run, so the durations are assumed. Eighteen seconds per board is the figure `sp.estimate()` uses for this action: it prices the four-board plan at $0.00192. Replace it in `example.ts` with the `meta.wallTimeMs` of your own boards.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `kicad.checkBoard` × 4 | 8 CU each | 4 × 18 s | assumed | $0.0019 |
| **Total** | | **72 s** | | **$0.0019** |

The worst case isn't assumed. A check stops at its 300-second timeout, so one board on 8 compute units reserves at most $0.008.

Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs kicad-drc-check`.

## Change it

- Raise `previewLimit` in `checkBatch`, up to 100, to see more findings per board. The counts always cover the whole report.
- Use `fullReport` to write every finding of one board to a signed upload URL as JSON.
- Move a dense board to `.compute(16)` if `meta.peakMemoryMb` comes close to 2,048.
- Add `.timeout(60_000)` to the step to reserve a fifth as much per board.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files.

## What it doesn't check

The action reads one standalone board file. Project settings, custom rule files, library tables, schematic parity and fabrication exports are outside it. Run a full project check before you release a board.
