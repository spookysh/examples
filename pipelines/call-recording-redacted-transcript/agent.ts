// A transcript agent: the model probes a call recording, then composes and runs the pipeline itself.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/call-recording-redacted-transcript/agent.ts <recording-url> <upload-url> "What was replaced?"
//
// Set FIXED_PIPELINE=1 to give the model one tool that runs the pipeline exactly as pipeline.ts writes it.
import { spooky } from "@spookysh/sdk"
import { spookyTools, type SpookyAiTool } from "@spookysh/sdk/ai"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"
import { redactedTranscript } from "./pipeline.js"

export const system = `You turn call recordings into redacted transcripts with Spooky.
You never need the audio or the unredacted text, and you never ask for them.

spooky_run runs each step on its own machine. A step is
{"id","tool","action","params","compute"}.
Pass the recording as {"$url":"<recording URL>","filename":"call.mp3",
"mimeType":"audio/mpeg"}. Match the name and type to the file.
Pass one step's output file to the next step as {"$ref":"<step id>.artifact"}.

1. Run one ffmpeg.probe step with compute 1. If audioStreams is empty,
   stop and say why. Keep durationSec for your answer.
2. Run one pipeline of four steps, in this order:
   ffmpeg.extractAudio with the recording as its only parameter, compute 8
   vad.trim {"minSilenceMs":500,"speechPadMs":100}, compute 2
   whisper.transcribe {"outputFormat":"txt"}, compute 32
   pii.redact {"labels":[...],"redactionStyle":"label",
   "includeEntityText":false}, compute 16
   The labels are person, phone number, email, address, date of birth,
   credit card number, bank account number and social security number.
   Add a label only when the user names one.
3. The last step writes the redacted text. Add "saveTo":"<upload URL>" to it
   and return that step only. Never return whisper.transcribe, and never
   run a pipeline that ends before pii.redact.

Whisper transcribes English only. For any other language, say that this
pipeline can't transcribe it.
Call spooky_catalog with {"tools":["ffmpeg","vad","whisper","pii"]} for a
parameter you don't know.
Answer with the recording's duration, entityCount, countsByLabel and the
size of the saved file. If truncated is true, redactedText is only the
start of the transcript: say so, and that the whole text is in the file.
If entityCount is 0, say that nothing was replaced and that a person must
read the text before it is shared. Report numbers from tool results only.`

type Options = { recordingUrl: string; uploadUrl: string; question: string }

// A run can connect to these two hosts and their subdomains, whatever plan the model writes.
const egress = (options: Options) => ({
  allowedDomains: [new URL(options.recordingUrl).hostname, new URL(options.uploadUrl).hostname],
})

export function transcriptAgent(options: Options) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    defaultBudgetUsd: 0.1,
    defaultEgress: egress(options),
    // Result data above this size is cut down before the model reads it.
    defaultMaxInlineBytes: 8192,
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt: `Recording URL: ${options.recordingUrl}\nUpload URL: ${options.uploadUrl}\n\n${options.question}`,
    tools,
  })
}

/** The same job with the pipeline fixed in your code. The model decides when to run it, never what runs. */
export function fixedPipelineAgent(options: Options) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const recording = sp.url(options.recordingUrl, "call.mp3", "audio/mpeg")
  const redact_call_recording: SpookyAiTool = {
    name: "redact_call_recording",
    description:
      "Transcribes the user's call recording, replaces personal information with tags such as " +
      "[PHONE_NUMBER] and returns the redacted text with counts of what was replaced.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async (_args, context) => {
      const pipeline = redactedTranscript(sp, recording, options.uploadUrl)
      const { data, truncated, destination } = await pipeline.exec({
        budget: { maxUsd: 0.1 },
        egress: egress(options),
        maxInlineBytes: 8192,
        signal: context?.abortSignal,
      })
      return { data, truncated, savedBytes: destination?.bytes }
    },
  }
  return runAgent({
    model: modelFromEnv(),
    system:
      "Call redact_call_recording once, then answer from its result. If truncated is true, redactedText " +
      "is only the start of the transcript. If entityCount is 0, say that a person must read the text.",
    prompt: options.question,
    tools: { redact_call_recording },
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [recordingUrl, uploadUrl, question = "Transcribe this call, redact personal details and tell me what was replaced."] =
    process.argv.slice(2)
  if (!recordingUrl || !uploadUrl) throw new Error("Usage: agent.ts <recording-url> <upload-url> [question]")
  const agent = process.env.FIXED_PIPELINE ? fixedPipelineAgent : transcriptAgent
  const { answer, calls } = await agent({ recordingUrl, uploadUrl, question })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
