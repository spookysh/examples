import { z } from "zod"
import { runPipeline, type Operation, type ContextConfig } from "./spooky.js"
export type { ContextConfig } from "./spooky.js"

export const formats = {
  wav: "audio/wav",
  mp4: "video/mp4",
  pdf: "application/pdf",
  rtf: "application/rtf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

export type Format = keyof typeof formats
export type Action = "transcribe" | "inspectVideo" | "readPage"
export type Trace = { pipeline: string[]; transport: string }
type Result = { trace: Trace; evidence: Record<string, string | number> }
export type RunTool = (action: Action, page: number) => Promise<Result | null>

export function actionsFor(format: Format): Action[] {
  if (format === "mp4") return ["transcribe", "inspectVideo"]
  return format === "wav" ? ["transcribe"] : ["readPage"]
}

// Only these fixed operations are exposed. The model can choose the action and page.
function pipeline(action: Action, format: Format, page: number): Operation[] {
  if (action === "inspectVideo") return [{ orb: "ffmpeg", action: "probe" }]
  if (action === "transcribe")
    return [
      { orb: "ffmpeg", action: "extractAudio", params: { sampleRate: 16000, channels: 1 } },
      { orb: "whisper", action: "transcribe", params: { language: "en" } },
    ]
  const steps: Operation[] = [
    { orb: "pdf", action: "renderPage", params: { page, dpi: 200 } },
    { orb: "ocr", action: "recognize", params: { language: "eng" } },
  ]
  if (format !== "pdf") steps.unshift({ orb: "libreoffice", action: "convert", params: { to: "pdf" } })
  return steps
}

const names: Record<string, string> = {
  ffmpeg: "FFmpeg",
  whisper: "Whisper",
  libreoffice: "LibreOffice",
  pdf: "PDF",
  ocr: "OCR",
}
const video = z.object({
  durationSec: z.number(),
  width: z.number(),
  height: z.number(),
  fps: z.number(),
  codec: z.string(),
})

export function bindFile(
  env: ContextConfig,
  format: Format,
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): RunTool {
  let used = false
  return async (action, page): Promise<Result | null> => {
    if (used || !actionsFor(format).includes(action) || !Number.isInteger(page) || page < 1 || page > 50)
      return null
    used = true
    const steps = pipeline(action, format, page)
    const file = { filename: "attachment." + format, mimeType: formats[format] }
    try {
      const { data, meta } = await runPipeline(env, file, body, steps, signal)
      const trace = { pipeline: steps.map((s) => names[s.orb]!), transport: meta.transport }
      if (action === "transcribe")
        return {
          trace,
          evidence: {
            text: z.string().parse(data.text).slice(0, 6000),
            wordCount: z.number().parse(data.wordCount),
          },
        }
      if (action === "readPage")
        return { trace, evidence: { page, excerpt: z.string().parse(data.previewText).slice(0, 6000) } }
      return { trace, evidence: video.parse(data) }
    } catch {
      // Do not forward raw service errors, credentials or file contents to the model.
      return null
    }
  }
}
