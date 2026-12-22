// A terrain agent: the model inspects a LiDAR survey, then composes and runs the pipeline itself.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/lidar-dem-slope-map/agent.ts <survey-url> <upload-url> "How steep is this site?"
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"

export const system = `You turn classified LiDAR surveys into terrain rasters with Spooky.

spooky_run runs each step on its own machine. A step is
{"id","tool","action","params","compute"}.
Pass the survey as {"$url":"<survey URL>","filename":"survey.laz",
"mimeType":"application/vnd.laszip"}.
Pass one step's output file to the next step as {"$ref":"<step id>.artifact"}.

1. Run one pdal.inspect step with compute 8. If class 2 (ground) is missing
   or crs is null, stop and say why.
2. Run one pipeline of three steps:
   pdal.filter {"classification":2}, compute 32
   pdal.rasterize {"resolution":<cell size>,"statistic":"mean"}, compute 16
   gdal.slope {"unit":"degrees"} for slope, or
   gdal.toCog {"resampling":"average"} for elevation, compute 8
   Use a 1 metre cell unless the user asks for another.
   Keep width times height under 16,777,216 cells.
3. The last step writes a file. Add "saveTo":"<upload URL>" to it.

Call spooky_catalog with {"tools":["pdal","gdal"]} for a parameter you don't know.
Answer with the grid size, cell size and CRS, and for slope the minimum and
maximum. Report numbers from tool results only.`

export function terrainAgent(options: { surveyUrl: string; uploadUrl: string; question: string }) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    defaultBudgetUsd: 0.1,
    defaultEgress: {
      allowedDomains: [new URL(options.surveyUrl).hostname, new URL(options.uploadUrl).hostname],
    },
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt: `Survey URL: ${options.surveyUrl}\nUpload URL: ${options.uploadUrl}\n\n${options.question}`,
    tools,
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [surveyUrl, uploadUrl, question = "Make a slope map in degrees and tell me the steepest slope."] =
    process.argv.slice(2)
  if (!surveyUrl || !uploadUrl) throw new Error("Usage: agent.ts <survey-url> <upload-url> [question]")
  const { answer, calls } = await terrainAgent({ surveyUrl, uploadUrl, question })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
