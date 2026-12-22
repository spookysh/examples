import type { SpookyClient, SpookyInput } from "@spookysh/sdk"

// Each function returns a pipeline. Nothing is provisioned until you call .exec().
// The survey needs ground points classified as 2 and an embedded CRS in metres.

/** Reads the point count, class counts and coordinate system. Run it first. */
export const inspectSurvey = (sp: SpookyClient, survey: SpookyInput) =>
  sp.pdal.inspect({ input: survey }).compute(8) // 1 vCPU, 2 GB

/** Slope on a bare-earth grid, written to your storage as a GeoTIFF. */
export const slopeMap = (sp: SpookyClient, survey: SpookyInput, putUrl: string, cellSize = 1) =>
  sp.pdal
    .filter({ input: survey, classification: 2 })
    .compute(32) // 4 vCPUs, 8 GB: scanning the cloud is the heavy step
    .pipe((ground) => sp.pdal.rasterize({ input: ground, resolution: cellSize, statistic: "mean" }))
    .compute(16) // 2 vCPUs, 4 GB
    .pipe((grid) => sp.gdal.slope({ input: grid, unit: "degrees" }))
    .compute(8) // 1 vCPU, 2 GB
    .saveTo(putUrl)

/** Bare-earth elevation as a Cloud Optimized GeoTIFF that a web map can read. */
export const bareEarthDem = (sp: SpookyClient, survey: SpookyInput, putUrl: string, cellSize = 1) =>
  sp.pdal
    .filter({ input: survey, classification: 2 })
    .compute(32)
    .pipe((ground) => sp.pdal.rasterize({ input: ground, resolution: cellSize, statistic: "mean" }))
    .compute(16)
    .pipe((grid) => sp.gdal.toCog({ input: grid, resampling: "average" }))
    .compute(8)
    .saveTo(putUrl)
