// A catalogue agent: the model inspects a list of product photos, then composes and runs
// one cutout pipeline per photo itself.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/product-photo-cutouts/agent.ts <photos.json> "Prepare these for the storefront."
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"

export const system = `You prepare product photos for a storefront with Spooky: each photo resized,
its background removed, and saved as a transparent WebP.

spooky_run starts one run. Each step in it runs on its own machine. A step is
{"id","tool","action","params","compute"}.
Pass a photo as {"$url":"<source URL>","filename":"<file name>",
"mimeType":"image/jpeg"}, or "image/png" for a PNG.
Pass one step's output file to the next step as {"$ref":"<step id>.artifact"}.

1. Inspect all the photos in one run with a map step:
   {"id":"photos","kind":"map","items":[<one $url object per photo>],
   "subPlan":{"steps":[{"id":"vips_info","tool":"vips","action":"info",
   "params":{"input":{"$ref":"$item"}},"compute":1}],"return":"vips_info"},
   "concurrency":32,"onError":"collect"}
   A run accepts 64 tool calls, so inspect at most 64 photos per call.
   Skip a photo whose item failed, and a photo whose longer side is under
   the target size. Say which ones you skipped and why.
2. For each remaining photo, call spooky_run with two steps:
   vips.transform {"width":<size>,"height":<size>,"withoutEnlargement":true,
   "autoRotate":true,"format":"png"}, compute 2
   rembg.remove {"format":"webp"}, compute 32
   The last step writes a file. Add "saveTo":"<that photo's upload URL>".
   A step has one fixed saveTo URL, so these two steps can't go in a map.
   Send the calls for every photo in the same turn. Each run has its own
   machines, so the photos are processed at the same time.
3. If a call fails, report that photo as failed and keep the others.

Use a target size of 1600 pixels unless the user asks for another.
Call spooky_catalog with {"tools":["rembg","vips"]} for a parameter you
don't know.
Answer with one line per photo: width, height, destination.bytes and
foregroundRatio. Flag a photo for review when foregroundRatio is under 0.02
or over 0.95: the mask is nearly empty, or it covers nearly the whole frame.
Report numbers from tool results only.`

export type Photo = { source: string; upload: string }

export function catalogueAgent(options: { photos: ReadonlyArray<Photo>; request: string }) {
  const hosts = options.photos.flatMap((photo) => [
    new URL(photo.source).hostname,
    new URL(photo.upload).hostname,
  ])
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    // The budget applies to each run: one inspection, or one photo.
    defaultBudgetUsd: 0.03,
    defaultEgress: { allowedDomains: [...new Set(hosts)] },
  })
  const list = options.photos.map(
    (photo, index) => `${index + 1}. source: ${photo.source}\n   upload: ${photo.upload}`,
  )
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt: `Photos:\n${list.join("\n")}\n\n${options.request}`,
    tools,
    // Room to finish even if the model sends one photo per turn.
    maxSteps: options.photos.length + 4,
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [manifest, request = "Prepare these photos for the storefront at 1600 pixels."] = process.argv.slice(2)
  if (!manifest) throw new Error("Usage: agent.ts <photos.json> [request]")
  const photos = JSON.parse(readFileSync(manifest, "utf8")) as Photo[]
  const { answer, calls } = await catalogueAgent({ photos, request })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
