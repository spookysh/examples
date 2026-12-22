# Delivery routes with time windows and a driver sheet

Plan tomorrow's stops for a small fleet and print a sheet for each driver. OR-Tools solves the shift for two fleet sizes at the same time, the code reads each status, and Typst sets the chosen plan as a PDF in your storage. [Read the walkthrough](https://spooky.sh/blog/plan-delivery-routes-time-windows-or-tools-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The route, fleet comparison and driver sheet pipelines as typed functions, and the sheet's Typst template |
| [run.ts](run.ts) | Solves both fleets, checks the plan, writes the PDF and prints each step's wall time and cost |
| [agent.ts](agent.ts) | A model solves the fleets, reads the statuses and writes the sheet step with `spooky_run` |
| [compare.plan.json](compare.plan.json), [routes.plan.json](routes.plan.json), [sheet.plan.json](sheet.plan.json) | The `spooky_run` arguments for each pipeline, generated from `pipeline.ts` |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |
| [fixtures/shift.json](fixtures/shift.json), [fixtures/stops.json](fixtures/stops.json) | A synthetic shift: a depot, three customers with a total demand of five, and their names and addresses |

## Run it

You need a Spooky API key and a signed upload URL for the PDF. Without more arguments the script plans the shift in `fixtures/`.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/delivery-route-planning/run.ts "<UPLOAD_URL>"
```

The script prints one line per fleet, such as `twoVans: <status>, <seconds> s driving, <ms> ms, $<cost>`. It then prints the fleet it chose with its route count, the sheet's page count and size, and `1 machine, <ms> ms, $<cost>` for the Typst step. Each run is capped at $0.05.

To plan your own shift, pass the date and two files: `run.ts "<UPLOAD_URL>" 2026-12-23 shift.json stops.json`.

- `shift.json` holds `travelSeconds`, `demand` and the optional `serviceSeconds` and `windows`, and no other keys. Node 0 is the depot. Times are seconds from the shift start. You supply the travel-time matrix: the action has no mapping service.
- `stops.json` is an array with one `{"name","address"}` object per node, in the same order.

To let a model compose the runs, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional. The agent reads both files from URLs.

```sh
npx tsx pipelines/delivery-route-planning/agent.ts "<SHIFT_URL>" "<STOPS_URL>" "<UPLOAD_URL>" "Could one van do it alone?"
```

## What it costs

Every duration is assumed. The repository holds no recording of these two actions on hosted machines. The solver figure is the two-second search limit plus a second to read the matrix. Replace each figure with the wall time that `run.ts` prints.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `or-tools.route` × 2 | 8 CU each | 2 × 3 s | assumed | $0.00016 |
| `typst.compile` | 2 CU | 1 s | assumed | $0.000007 |
| **Total** | | **7 s** | | **$0.00017** |

Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs delivery-route-planning`.

## Change it

- Add a fleet to `fleets` in `run.ts`, such as `oneLargeVan: [5]`. Each entry becomes one more branch of the same run. Five branches fit the $0.05 budget.
- Raise `solveSeconds`, up to 60, when a large shift comes back as `timeout`. Use the same value for every fleet you compare.
- Edit `driverSheetTemplate` in `pipeline.ts` to add a column. The template reads `plan.json`, `shift.json` and `stops.json` by name.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files.
