import type { SpookyClient, SpookyInput } from "@spookysh/sdk"

// Each function returns a pipeline. Nothing is provisioned until you call .exec().
// The recording is English speech in any audio or video format FFmpeg reads.

/** What gets replaced. A custom list replaces the tool's ten default labels. */
export const callLabels = [
  "person",
  "phone number",
  "email",
  "address",
  "date of birth",
  "credit card number",
  "bank account number",
  "social security number",
]

/** Reads the duration and the audio tracks. Run it first. */
export const probeRecording = (sp: SpookyClient, recording: SpookyInput) =>
  sp.ffmpeg.probe({ input: recording }).compute(1) // 2 shared vCPUs, 512 MB

/** The redacted transcript, written to your storage as a text file. */
export const redactedTranscript = (sp: SpookyClient, recording: SpookyInput, putUrl: string) =>
  sp.ffmpeg
    .extractAudio({ input: recording }) // 16 kHz mono 16-bit WAV by default
    .compute(8) // 1 vCPU, 2 GB
    .pipe((audio) => sp.vad.trim({ input: audio, minSilenceMs: 500, speechPadMs: 100 }))
    .compute(2) // 4 shared vCPUs, 1 GB: pauses are cut before the largest step
    // Plain text. pii.redact scans JSON literally and can break its syntax.
    .pipe((speech) => sp.whisper.transcribe({ input: speech, outputFormat: "txt" }))
    .compute(32) // 4 vCPUs, 8 GB
    .pipe((transcript) =>
      sp.pii.redact({
        input: transcript,
        labels: callLabels,
        redactionStyle: "label", // tags such as [PHONE_NUMBER]
        includeEntityText: false, // the default returns every matched original
      }),
    )
    .compute(16) // 2 vCPUs, 4 GB
    .saveTo(putUrl)
