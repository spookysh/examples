# EnergyPlus insulation thickness study in parallel

Run one EnergyPlus epJSON model at several insulation thicknesses in a single run and compare the design-day heating load. Your code writes one variant per thickness, `$.map()` simulates them side by side, and each variant returns its totals. [Read the walkthrough](https://spooky.sh/blog/run-energyplus-parametric-insulation-study-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | `insulationVariants()` builds the variants, and `insulationStudy()` maps one simulation over them |
| [run.ts](run.ts) | Runs the study and prints each variant's load, action time and cost |
| [agent.ts](agent.ts) | A model writes the variants and the map step itself with `spooky_run`, then compares the loads |
| [study.plan.json](study.plan.json) | The `spooky_run` arguments for a four-variant study, generated from `pipeline.ts` with placeholder models |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |
| [fixtures/room.epJSON](fixtures/room.epJSON) | A synthetic 80 m² room with ideal heating and cooling, a 500 W load and one winter design day |

## Run it

You need a Spooky API key. With no arguments the script runs the sample room at 0.05, 0.1, 0.15 and 0.2 m.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/energyplus-insulation-study/run.ts
npx tsx pipelines/energyplus-insulation-study/run.ts "<MODEL.epJSON>" 0.1,0.2,0.3
```

The model needs a `Material` named `Insulation`, a `Version` of 26.2, 1 to 16 zones and 1 to 12 design days. The script prints one line per variant, such as `0.1 m: 36.14 kWh heating (<change>%), 12 kWh electricity, 0 warnings, <ms> ms, $<cost>`, then `4 machines, 24 simulated hours each, longest action <ms> ms, <ms> ms elapsed, $<cost>`. The change is measured against the first thickness in the list. The run is capped at one cent per variant.

The platform's recorded two-run comparison of this room gives 36.14 kWh of sensible heating at 0.1 m and 13.93 kWh at 0.2 m, with 12 kWh of electricity in both. The other two thicknesses have no recording.

To let a model compose the study, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/energyplus-insulation-study/agent.ts "Compare 50, 100, 150 and 200 mm of insulation."
```

The model receives the epJSON in its prompt and writes it back once per variant, so this path suits models of a few kilobytes. The sample is 4,990 bytes minified.

## What it costs

Assumed, not measured. The platform repository holds no recorded EnergyPlus duration. 18 seconds is the duration Spooky's estimate uses for a step of this kind, so the run total equals the `estimatedUsd` of the plan. Replace it with the action time `run.ts` prints for your model.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `energyplus.simulate` × 4 | 8 CU each | 4 × 18 s | assumed | $0.0019 |
| **Total** | | **72 s** | | **$0.0019** |

The four steps run at the same time, so the 72 billed seconds pass in about 18. The worst case is $0.032: every variant running to its 300-second timeout.

Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs energyplus-insulation-study`.

## Change it

- Pass up to 64 thicknesses. A run accepts 64 tool calls and executes up to 32 at once, or fewer if your account's limit is lower.
- Change another value in `insulationVariants()`, such as the heating setpoint in `Schedule:Constant`, and keep everything else fixed.
- For a model over 64 KiB, write each variant to your storage and map over `sp.url()` inputs. The tool reads a model of up to 4 MiB.
- Add a `weather` input to `simulate`, an EPW file of up to 16 MiB, to run the model's `RunPeriod` in place of its design days.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan file.
