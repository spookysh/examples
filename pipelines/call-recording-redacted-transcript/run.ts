// Runs the pipeline directly, without a model, and prints what the run cost.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/call-recording-redacted-transcript/run.ts <recording-url> <upload-url>
import { spooky, type PiiRedactData } from "@spookysh/sdk"
import { probeRecording, redactedTranscript } from "./pipeline.js"

const [recordingUrl, uploadUrl] = process.argv.slice(2)
if (!recordingUrl || !uploadUrl) throw new Error("Usage: run.ts <recording-url> <upload-url>")

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY, budget: { maxUsd: 0.1 } })
// For a WAV, M4A or MP4 recording, change the name and type to match the file.
const recording = sp.url(recordingUrl, "call.mp3", "audio/mpeg")

const probe = await probeRecording(sp, recording).exec()
if (probe.data.audioStreams.length === 0) throw new Error("The recording has no audio track")
console.log(`${probe.data.durationSec} s, ${probe.data.audioStreams.length} audio track(s)`)

// runPlan() reports the whole run. .exec() would report the final step only.
const pipeline = redactedTranscript(sp, recording, uploadUrl)
const run = await sp.runPlan(pipeline.toPlan({ budget: { maxUsd: 0.1 } }))
// The plan returns the last step only: counts, positions and the redacted text.
// toPlan() gives a pipeline's final step the ID "result".
const redaction = run.outputs?.result as {
  data: PiiRedactData
  destination?: { filename: string; bytes: number }
}
console.log(`${redaction.data.entityCount} spans replaced`, redaction.data.countsByLabel)
if (redaction.data.entityCount === 0) {
  console.warn("Nothing was replaced, so the file holds the whole transcript. Read it before you share it.")
}
console.log(`${redaction.destination?.bytes} bytes written as ${redaction.destination?.filename}`)
console.log(`${run.vmCount} machines, ${run.wallTimeMs} ms, $${run.costUsd}`)
