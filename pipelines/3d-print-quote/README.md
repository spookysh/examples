# STL to print time, filament mass and a priced quote

Estimate print time and filament for one STL under every combination of material, layer height and infill, then price each row with your shop's rates. CuraEngine slices the part once for each layer height and infill pair, and your own code does the pricing. [Read the walkthrough](https://spooky.sh/blog/estimate-3d-print-time-filament-from-stl-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The profile grid, the two pipelines as typed functions and the pricing function |
| [run.ts](run.ts) | Runs the estimates, prices them and prints the machines, wall time and cost |
| [agent.ts](agent.ts) | A model chooses the profiles, then writes and runs the pipeline with `spooky_run` |
| [quote.plan.json](quote.plan.json), [estimates.plan.json](estimates.plan.json), [byLayer.plan.json](byLayer.plan.json) | The `spooky_run` arguments for each pipeline, generated from `pipeline.ts` |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |
| [fixtures/cube.stl](fixtures/cube.stl) | A 20 mm cube, 1,297 bytes |

## Run it

You need a Spooky API key. Without an argument, the script quotes the 20 mm cube in `fixtures/`.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/3d-print-quote/run.ts
```

To quote your own part, pass a URL the STL can be downloaded from. The part must be a single STL in millimetres.

```sh
npx tsx pipelines/3d-print-quote/run.ts "<STL_URL>"
```

The script prints `36 estimates from 12 slices`, then the cheapest profile of each material as `<material>: $<price> at <layer> mm and <infill>% infill, <hours> h, <grams> g`, then a line such as `1 machines, slowest step <ms> ms, $<cost>`. The run is capped at $0.10.

Add `--by-layer` to run one step per layer height at the same time. The last line then reports three machines, the wall time of the slowest and the sum of the three costs.

To let a model compose the pipeline, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/3d-print-quote/agent.ts "<STL_URL>" "What's the cheapest way to print this in PETG?"
```

The prices use the example rates in `pipeline.ts`: $3 per machine hour, and $22, $26 and $30 per kilogram of PLA, PETG and ABS. Replace them with your own.

## What it costs

The slicing time is the recording behind the 3D print example on spooky.sh: a 96 mm pen cup (964,884 bytes of STL) with 36 profiles took 44,451 ms for 12 slices, run locally on four vCPUs. The figure excludes machine startup and transfers. Hosted timings differ.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `cura-engine.estimateBatch` | 32 CU | 44.5 s | measured | $0.0047 |
| **Total** | | **44.5 s** | | **$0.0047** |

Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs 3d-print-quote`.

## Change it

- Pass your own materials, layer heights and infills to `profileGrid()`. One step takes up to 36 profiles, with layers from 0.08 to 0.32 mm and infill as a whole percentage.
- Give `priceEstimates()` your own `ShopRates`, or add a setup fee and a margin to it.
- For a grid of more than 36 profiles, use `estimatesByLayer()`. It sends one step per layer height, and each step takes up to 36 profiles of its own.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files.
