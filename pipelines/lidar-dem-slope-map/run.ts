// Runs the pipeline directly, without a model, and prints what the run cost.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/lidar-dem-slope-map/run.ts <survey-url> <upload-url> [cell size in metres]
import { spooky } from "@spookysh/sdk"
import { inspectSurvey, slopeMap } from "./pipeline.js"

const [surveyUrl, uploadUrl, cellSize = "1"] = process.argv.slice(2)
if (!surveyUrl || !uploadUrl) throw new Error("Usage: run.ts <survey-url> <upload-url> [cell size]")

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY, budget: { maxUsd: 0.1 } })
const survey = sp.url(surveyUrl, "survey.laz", "application/vnd.laszip")

const scan = await inspectSurvey(sp, survey).exec()
const ground = scan.data.classes.find((c) => c.classification === 2)
if (!ground || !scan.data.crs) throw new Error("The survey needs ground points (class 2) and an embedded CRS")
console.log(`${scan.data.pointCount} points, ${ground.pointCount} ground, ${scan.data.crs}`)

// runPlan() reports the whole run. .exec() would report the final step only.
const pipeline = slopeMap(sp, survey, uploadUrl, Number(cellSize))
const run = await sp.runPlan(pipeline.toPlan({ budget: { maxUsd: 0.1 } }))
console.log(run.outputs)
console.log(`${run.vmCount} machines, ${run.wallTimeMs} ms, $${run.costUsd}`)
