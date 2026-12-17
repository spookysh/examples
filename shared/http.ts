import { bindFile, formats, type ContextConfig, type Format } from "./files.js"

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } })
export const fail = (error: string, status: number) => json({ error }, status)

// A raw body lets the Worker hand off an unread stream once the model selects a tool.
export function readTurn(request: Request, env: ContextConfig, maxMiB: number) {
  const { headers, body } = request
  let question: string
  try {
    question = decodeURIComponent(headers.get("x-question") ?? "").trim()
  } catch {
    return fail("Invalid question encoding.", 400)
  }
  if (!question || question.length > 1500) return fail("Send a question of 1 to 1,500 characters.", 400)
  const format = headers.get("x-file-format") as Format | null
  const length = Number(headers.get("content-length"))
  if (format === null && length === 0) return { question }
  if (!format || !Object.hasOwn(formats, format)) return fail("Attach an MP4, WAV, PDF, RTF or DOCX.", 415)
  if (!body || !Number.isSafeInteger(length) || length <= 0)
    return fail("Send a nonempty file with Content-Length.", 400)
  if (length > maxMiB * 1024 * 1024) return fail("File exceeds " + maxMiB + " MiB.", 413)
  const run = bindFile(env, format, body, request.signal)
  return { question, attachment: { format, run } }
}
