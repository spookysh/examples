import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { promisify } from "node:util"
import { startPreview, startWorker } from "../tools/demo.js"
import handler from "../api/brief.js"

test("Worker streams a file and the agent recovers its own six-turn history", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "briefing-"))
  const service = await startPreview(true)
  let worker = await startWorker(service.vars, directory)
  t.after(async () => {
    await worker.stop()
    await service.close()
    await rm(directory, { force: true, recursive: true })
  })
  const auth = { authorization: "Bearer " + service.vars.AGENT_TOKEN, "x-thread-id": randomUUID() }
  const call = (init: RequestInit = {}) =>
    fetch("http://127.0.0.1:" + worker.port + "/api/chat", { headers: auth, ...init })
  async function ask(question: string, format?: string) {
    return call({
      method: "POST",
      headers: {
        ...auth,
        "x-question": encodeURIComponent(question),
        ...(format ? { "x-file-format": format } : {}),
      },
      body: format ? "private-file-marker".repeat(5000) : undefined,
    })
  }
  assert.equal((await call({ headers: {} })).status, 401)
  assert.equal((await ask("Oops", "exe")).status, 415)
  assert.equal(service.calls.length, 0)
  const first = await ask("What happened?", "rtf")
  assert.equal(first.status, 200)
  const { turns } = await first.json()
  assert.match(turns[0].answer, /12,371/)
  assert.deepEqual(turns[0].trace.pipeline, ["LibreOffice", "PDF", "OCR"])
  assert.equal(service.calls.length, 2)
  assert.equal(service.calls[0]!.parallel_tool_calls, false)
  assert.equal(service.calls[1]!.messages.at(-1)?.role, "tool")
  assert(!JSON.stringify(service.calls).includes("private-file-marker"))

  await worker.stop()
  worker = await startWorker(service.vars, directory)
  const other = await call({ headers: { ...auth, "x-thread-id": randomUUID() } })
  assert.deepEqual((await other.json()).turns, [])
  const follow = await ask("Repeat that number")
  assert.match((await follow.json()).turns.at(-1).answer, /12,371/)
  assert.equal(service.context.calls.length, 1)
  assert(!service.calls.at(-1)?.messages.some((m) => m.role === "tool"))

  for (const [format, question, expected] of [
    ["mp4", "What resolution?", ["ffmpeg.probe"]],
    ["mp4", "Transcribe", ["ffmpeg.extractAudio", "whisper.transcribe"]],
    ["wav", "What did they say?", ["ffmpeg.extractAudio", "whisper.transcribe"]],
    ["pdf", "Read page 2", ["pdf.renderPage", "ocr.recognize"]],
    ["docx", "Read page 1", ["libreoffice.convert", "pdf.renderPage", "ocr.recognize"]],
  ] as const) {
    const res = await ask(question, format)
    assert.equal(res.status, 200)
    await res.json()
    assert.deepEqual(service.context.calls.at(-1)?.steps, expected)
  }
  assert.equal((await (await call()).json()).turns.length, 6)
  assert.equal((await call({ method: "DELETE" })).status, 200)
  assert.deepEqual((await (await call()).json()).turns, [])
})

test("sandbox commands run the actual bundle through local CLI stand-ins", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "spooky-sandbox-"))
  const service = await startPreview()
  t.after(async () => {
    await service.close()
    await rm(directory, { force: true, recursive: true })
  })
  for (const [host, command, args] of [
    ["sprites", "sprite", "exec -s demo --stdin -- bash -s"],
    ["boat", "boat", "ssh demo -- bash -s"],
    ["daytona", "daytona", "sandbox exec demo -- bash -s"],
    ["vercel", "sandbox", "exec --stdin demo -- bash -s"],
  ] as const) {
    await writeFile(
      join(directory, command),
      '#!/bin/bash\n[[ "$*" == "' + args + '" ]] || exit 2\nexec bash -s\n',
      { mode: 0o700 },
    )
    const question = "What happened? $(exit 7)\nSPOOKY_JOB"
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        "--import",
        "tsx",
        "tools/sandbox.ts",
        host,
        "demo",
        "fixtures/incident.rtf",
        question,
        "Repeat the answer.",
      ],
      { env: { ...service.vars, PATH: directory + ":" + process.env.PATH }, timeout: 30000 },
    )
    const output = stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
    assert.equal(output[0].question, question)
    assert.deepEqual(output[0].trace.pipeline, ["LibreOffice", "PDF", "OCR"])
    assert.match(output[1].answer, /12,371/)
    assert(!stdout.includes(service.vars.SPOOKY_API_KEY))
  }
  assert.equal(service.context.calls.length, 4)
})

test("Vercel Function accepts one file per request and rejects missing auth and oversized files", async (t) => {
  const service = await startPreview(true)
  const original = process.env
  process.env = { ...original, ...service.vars }
  t.after(async () => {
    process.env = original
    await service.close()
  })
  const url = "https://example.com/api/brief"
  const headers = {
    authorization: "Bearer " + service.vars.AGENT_TOKEN,
    "x-file-format": "mp4",
    "x-question": "What codec?",
  }
  const send = (size: string) =>
    handler.fetch(
      new Request(url, { method: "POST", headers: { ...headers, "content-length": size }, body: "file" }),
    )
  assert.equal((await handler.fetch(new Request(url))).status, 401)
  assert.equal((await send("5000000")).status, 413)
  assert.equal(service.calls.length, 0)
  for (let i = 0; i < 2; i++) {
    const result = await send("4")
    assert.equal(result.status, 200)
    assert.match((await result.json()).answer, /prores/)
    assert.equal(service.calls[i * 2]!.messages.filter((m) => m.role === "user").length, 1)
  }
})
