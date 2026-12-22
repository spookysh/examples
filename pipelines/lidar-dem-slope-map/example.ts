import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { bareEarthDem, inspectSurvey, slopeMap } from "./pipeline.js"

// Placeholders that stand in for a signed download and a signed upload.
const survey = (sp: SpookyClient) =>
  sp.url("https://storage.example.com/surveys/tile.laz", "tile.laz", "application/vnd.laszip")
const upload = (name: string) => "https://storage.example.com/terrain/" + name + "?X-Amz-Signature=<SIGNATURE>"

const example: PipelineExample = {
  slug: "lidar-dem-slope-map",
  title: "LAZ survey to bare-earth DEM and slope map",
  post: "https://spooky.sh/blog/convert-laz-lidar-to-dem-slope-map-ai-agent",
  plans: {
    inspect: (sp) => inspectSurvey(sp, survey(sp)),
    dem: (sp) => bareEarthDem(sp, survey(sp), upload("dem.tif")),
    slope: (sp) => slopeMap(sp, survey(sp), upload("slope.tif")),
  },
  budgetUsd: 0.1,
  costs: {
    // Recorded on USGS 3DEP tile CA_YosemiteNP_2019_D19 11SKB7680: 537,585,001 bytes and 129,644,279
    // points, of which 7,148,612 are ground. The tools ran in local containers limited to each step's
    // CPU count. Hosted timings differ. Record your own with `meta.wallTimeMs`.
    steps: [
      { step: "pdal.filter", computeUnits: 32, seconds: 43.2, basis: "measured", note: "4 CPUs, 537 MB LAZ" },
      { step: "pdal.rasterize", computeUnits: 16, seconds: 4.1, basis: "measured", note: "2 CPUs, 1000 × 1000 grid" },
      { step: "gdal.toCog", computeUnits: 8, seconds: 0.5, basis: "measured", note: "1 CPU" },
    ],
    // One machine has to fit the filter step, and it stays up while the model works.
    sandbox: { vcpus: 4, memoryGib: 8, setupSeconds: 45, modelTurns: 5, secondsPerTurn: 5 },
  },
}

export default example
