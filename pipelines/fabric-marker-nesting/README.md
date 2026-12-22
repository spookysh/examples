# Fabric yield from nested pattern pieces

Nest an order's pattern pieces on a roll and read the marker length and the material utilisation before anything is cut. One run compares every roll width you name, with pieces kept as drawn and with quarter turns allowed. Sparrow 0.3.0 does each search on its own machine, and Typst can draw the marker you choose as a one-page PDF. [Read the walkthrough](https://spooky.sh/blog/estimate-fabric-yield-nesting-pattern-pieces-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The three pipelines as typed functions: one marker, the comparison, and the marker sheet |
| [sheet.ts](sheet.ts) | The Typst source of the marker sheet |
| [pattern.ts](pattern.ts) | Reads a pattern file, or the fixture when no path is given |
| [run.ts](run.ts) | Runs the comparison and prints each marker's length, efficiency and action time, and the run's cost |
| [agent.ts](agent.ts) | A model writes the comparison as one `spooky_run` call, checks each result and reports the yield |
| [compare.plan.json](compare.plan.json), [marker.plan.json](marker.plan.json), [plot.plan.json](plot.plan.json) | The `spooky_run` arguments for each pipeline, generated from `pipeline.ts` |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |
| [fixtures/pattern.json](fixtures/pattern.json) | Three L-shaped panels and two triangles covering 6,300 square units, copied from the platform's test fixtures |

## The pattern file

A pattern is JSON with a `parts` array. Each part has a whole `quantity` and its outline as `points`, in order, without repeating the first point.

```json
{
  "stripHeight": 100,
  "parts": [
    { "quantity": 3, "points": [[0,0],[40,0],[40,30],[20,30],[20,50],[0,50]] },
    { "quantity": 2, "points": [[0,0],[50,0],[20,30]] }
  ]
}
```

The roll's length runs along X and its width along Y, so draw each piece with its grain line along X. Use one unit for everything. `run.ts` ignores a `stripHeight` in the file and writes one marker per roll width you pass.

## Run it

You need a Spooky API key. With no arguments, the script nests the fixture on rolls 100 and 150 units wide. The markers travel inside the plan, so there is nothing to upload.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/fabric-marker-nesting/run.ts
```

To nest your own order, pass the pattern file and the usable roll widths.

```sh
npx tsx pipelines/fabric-marker-nesting/run.ts order.json 1400,1500
```

The script prints a table with one row per marker: `grain` (`directional` or `quarterTurns`), `rollWidth`, `markerLength`, `efficiency` and `actionMs`. The last line reads `4 machines, <ms> ms end to end, $<cost>`. It stops with `Incomplete marker` if a result doesn't hold every piece of the order. A marker that can't be nested, such as a roll narrower than a piece, is printed with its error code and the others still run. The run is capped at $0.10.

To draw the most efficient directional marker, add a signed upload URL for the PDF as the third argument.

```sh
npx tsx pipelines/fabric-marker-nesting/run.ts order.json 1400,1500 "<UPLOAD_URL>"
```

To let a model compose the run, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/fabric-marker-nesting/agent.ts "The cloth has a nap. What does this order take on a 100 roll and a 150 roll?"
```

## What it costs

The platform repository holds no recording of a hosted Sparrow or Typst run, so every duration is assumed. Each search is given 3 seconds, and one more second is assumed for start-up and the overlap check. The sheet is assumed to take one second. Replace them in `example.ts` with the `actionMs` column that `run.ts` prints.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `sparrow.nest` × 4 | 16 CU each | 4 × 4 s | assumed | $0.00085 |
| `typst.compile` | 8 CU | 1 s | assumed | $0.000027 |
| **Total** | | **17 s** | | **$0.00088** |

The worst case isn't assumed. A search stops at its 300-second timeout, so one marker on 16 compute units reserves at most $0.016, and the four-marker comparison $0.064.

Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs fabric-marker-nesting`.

## Change it

- Pass `seed` to `nestMarker` and add a map per seed. A timed search can differ from one start to the next, so keep `solveSeconds` the same and compare the shortest markers.
- Raise `solveSeconds`, up to 60, for an order with many pieces. Six searches fit the $0.10 budget. For more, raise the budget or add `.timeout()` to the step so that each search reserves less.
- For a pattern over 64 KiB, which is the most that travels inside a plan, upload one marker file per roll width and pass `sp.url()` inputs to `compareMarkers`.
- Add `.saveTo(url)` to `nestMarker` to write the full layout to your storage as JSON.

The layout has no clearance between pieces. Draw seam allowance and any buffer into the polygons.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files.
