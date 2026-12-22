import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { probeRecording, redactedTranscript } from "./pipeline.js"

// Placeholders that stand in for a signed download and a signed upload.
const recording = (sp: SpookyClient) =>
  sp.url("https://storage.example.com/calls/call-0142.mp3", "call-0142.mp3", "audio/mpeg")
const upload = "https://storage.example.com/transcripts/call-0142.txt?X-Amz-Signature=<SIGNATURE>"

const example: PipelineExample = {
  slug: "call-recording-redacted-transcript",
  title: "Call recording to redacted transcript",
  post: "https://spooky.sh/blog/transcribe-call-recordings-redact-pii-ai-agent",
  plans: {
    probe: (sp) => probeRecording(sp, recording(sp)),
    transcript: (sp) => redactedTranscript(sp, recording(sp), upload),
  },
  // The transcript plan's worst case is $0.0508: every step running to its timeout.
  budgetUsd: 0.1,
  costs: {
    // Planning figures for one six-minute support call. No recording in this repository backs them.
    // Replace each with the wall time your own run reports: `meta.wallTimeMs`, or the line run.ts prints.
    steps: [
      { step: "ffmpeg.extractAudio", computeUnits: 8, seconds: 3, basis: "assumed", note: "decodes 6 minutes of MP3" },
      { step: "vad.trim", computeUnits: 2, seconds: 5, basis: "assumed", note: "scores 11,250 frames of 32 ms" },
      { step: "whisper.transcribe", computeUnits: 32, seconds: 30, basis: "assumed", note: "up to 6 minutes of speech" },
      { step: "pii.redact", computeUnits: 16, seconds: 10, basis: "assumed", note: "about 900 words in 220-word windows" },
    ],
    // One machine has to fit the Whisper step, and it stays up while the model works.
    // Six turns: the four tools, one probe and one command to upload the result.
    sandbox: { vcpus: 4, memoryGib: 8, setupSeconds: 45, modelTurns: 6, secondsPerTurn: 5 },
  },
}

export default example
