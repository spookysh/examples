// Processes a list of photos directly, without a model, and prints what the batch cost.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/product-photo-cutouts/run.ts <photos.json> [longer side in pixels]
import { readFileSync } from "node:fs"
import { isSpookyError, spooky } from "@spookysh/sdk"
import { cutout, inspectPhotos, photoAt } from "./pipeline.js"

/** A signed download, and a signed upload that accepts image/webp. See photos.example.json. */
type Photo = { source: string; upload: string }
type Cutout = Awaited<ReturnType<ReturnType<typeof cutout>["exec"]>>

const [manifest, longerSide = "1600"] = process.argv.slice(2)
if (!manifest) throw new Error("Usage: run.ts <photos.json> [longer side]")
const photos = JSON.parse(readFileSync(manifest, "utf8")) as Photo[]
const size = Number(longerSide)
const name = (photo: Photo) => new URL(photo.source).pathname.split("/").pop()

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY, budget: { maxUsd: 0.03 } })
const started = Date.now()
let machines = 0
let costUsd = 0

// One run reads every header. A run accepts 64 tool calls, so send 64 photos at a time.
const ready: Photo[] = []
for (let at = 0; at < photos.length; at += 64) {
  const group = photos.slice(at, at + 64)
  const inputs = group.map((photo) => photoAt(sp, photo.source))
  const { photos: headers } = await sp.pipeline(inspectPhotos(sp, inputs))
  for (const item of headers.items) {
    const photo = group[item.index]!
    if (!item.ok) {
      console.log(`${name(photo)}: skipped, ${item.error.code}`)
      continue
    }
    const { width, height, format } = item.result.data
    machines += 1
    costUsd += item.result.meta.costUsd
    if (Math.max(width, height) >= size) ready.push(photo)
    else console.log(`${name(photo)}: skipped, ${width} × ${height} ${format} is under ${size} px`)
  }
}

// A step's saveTo is one fixed URL, so a map can't give each photo its own destination.
// Start one run per photo and keep 16 of them in flight.
let next = 0
let delivered = 0
const worker = async () => {
  while (next < ready.length) {
    const photo = ready[next++]!
    try {
      // runPlan() reports the whole run. .exec() would report the final step only.
      const pipeline = cutout(sp, photoAt(sp, photo.source), photo.upload, size)
      const run = await sp.runPlan(pipeline.toPlan({ budget: { maxUsd: 0.03 } }))
      // toPlan() names a chain's final step "result".
      const { data, destination } = run.outputs?.result as Cutout
      machines += run.vmCount ?? 0
      costUsd += run.costUsd ?? 0
      delivered += 1
      // A mask that is nearly empty, or covers nearly the whole frame, needs a person.
      const review = data.foregroundRatio < 0.02 || data.foregroundRatio > 0.95 ? ", review" : ""
      const subject = (data.foregroundRatio * 100).toFixed(1)
      console.log(
        `${name(photo)}: ${data.width} × ${data.height} WebP, ${destination?.bytes} bytes, subject ${subject}%${review}`,
      )
    } catch (error) {
      if (!isSpookyError(error)) throw error
      console.log(`${name(photo)}: failed, ${error.code}`)
    }
  }
}
await Promise.all(Array.from({ length: 16 }, worker))

const seconds = ((Date.now() - started) / 1000).toFixed(1)
console.log(`${delivered} of ${photos.length} photos, ${machines} machines, ${seconds} s, $${costUsd.toFixed(6)}`)
