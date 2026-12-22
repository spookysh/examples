# LAZ survey to bare-earth DEM and slope map

Turn a classified LiDAR tile into a slope raster or a Cloud Optimized GeoTIFF of bare-earth elevation. PDAL selects and grids the ground returns, and GDAL writes the result to your storage. [Read the walkthrough](https://spooky.sh/blog/convert-laz-lidar-to-dem-slope-map-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The three pipelines as typed functions |
| [run.ts](run.ts) | Runs the slope pipeline and prints the run's machines, wall time and cost |
| [agent.ts](agent.ts) | A model inspects the survey, then writes and runs the pipeline with `spooky_run` |
| [slope.plan.json](slope.plan.json), [dem.plan.json](dem.plan.json), [inspect.plan.json](inspect.plan.json) | The `spooky_run` arguments for each pipeline, generated from `pipeline.ts` |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |

## Run it

You need a Spooky API key, a URL the survey can be downloaded from and a signed upload URL for the result. The survey must have ground points classified as 2 and an embedded CRS in metres.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/lidar-dem-slope-map/run.ts "<SURVEY_URL>" "<UPLOAD_URL>"
```

The script prints the point and ground counts, the slope result with its `minimum` and `maximum`, and a line such as `3 machines, <ms> ms, $<cost>` for the whole run. The run is capped at $0.10.

To let a model compose the pipeline, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/lidar-dem-slope-map/agent.ts "<SURVEY_URL>" "<UPLOAD_URL>" "How steep is this site?"
```

## What it costs

Measured on USGS 3DEP tile `11SKB7680` of the 2019 Yosemite survey (537 MB, 129,644,279 points) with the same tools in local containers limited to each step's CPU count. Hosted timings differ.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `pdal.filter` | 32 CU | 43.2 s | measured | $0.0046 |
| `pdal.rasterize` | 16 CU | 4.1 s | measured | $0.00022 |
| `gdal.toCog` | 8 CU | 0.5 s | measured | $0.000013 |
| **Total** | | **47.8 s** | | **$0.0048** |

Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs lidar-dem-slope-map`.

## Change it

- Pass a cell size as the third argument to `run.ts`. A grid can have up to 16,777,216 cells.
- Swap `gdal.slope` for `gdal.toCog` to publish elevation, as `bareEarthDem` does.
- Add `minZ` or `maxZ` to `pdal.filter` to drop outliers.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files.
