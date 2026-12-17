import { spawn } from "node:child_process"
import { readFile, stat } from "node:fs/promises"
import { extname } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { formats, type Format } from "../shared/files.js"
import type { Job } from "../shared/runner.js"

import { sprites } from "../agents/fly-sprites/command.js"
import { boat } from "../agents/boat/command.js"
import { daytona } from "../agents/daytona/command.js"
import { vercel } from "../agents/vercel-sandbox/command.js"
export const hosts = {
  sprites,
  boat,
  daytona,
  vercel,
  local: () => ["bash", "-s"],
}

// Bundle the agent and HTTP client locally. Keep credentials out of the command line,
// and pass the job to Node on a separate descriptor using a quoted here document.
export async function buildScript(job: Job) {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("../shared/runner.ts", import.meta.url))],
    platform: "node",
    target: "node22",
    bundle: true,
    format: "cjs",
    write: false,
    minify: true,
  })
  return [
    "set -eu",
    "umask 077",
    "node --input-type=commonjs - 3<<'SPOOKY_JOB' <<'SPOOKY_CODE'",
    JSON.stringify(job),
    "SPOOKY_JOB",
    bundle.outputFiles[0]!.text,
    "SPOOKY_CODE",
    "",
  ].join("\n")
}

export async function launch(
  host: string,
  id: string,
  path: string,
  questions: string[],
  settings: Record<string, string | undefined> = process.env,
) {
  if (
    !Object.hasOwn(hosts, host) ||
    !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(id) ||
    !path ||
    !questions.length ||
    questions.length > 6 ||
    questions.some((q) => !q.trim() || q.length > 1500)
  )
    throw new Error(
      "Usage: npm run agent -- <sprites|boat|daytona|vercel|local> <sandbox-id> <file> <question> [follow-up ...]",
    )
  const format = extname(path).slice(1).toLowerCase() as Format
  if (!Object.hasOwn(formats, format)) throw new Error("Use an MP4, WAV, DOCX, RTF or PDF.")
  const info = await stat(path)
  if (!info.isFile() || info.size === 0 || info.size > 16 * 1024 * 1024)
    throw new Error("Use a file between 1 byte and 16 MiB.")
  const { OPENAI_API_KEY, OPENAI_BASE_URL, MODEL, SPOOKY_API_KEY, SPOOKY_BASE_URL, SPOOKY_REGION } = settings
  if (!OPENAI_API_KEY || !SPOOKY_API_KEY || !SPOOKY_BASE_URL)
    throw new Error("Set OPENAI_API_KEY, SPOOKY_API_KEY and SPOOKY_BASE_URL.")
  const env = { OPENAI_API_KEY, OPENAI_BASE_URL, MODEL, SPOOKY_API_KEY, SPOOKY_BASE_URL, SPOOKY_REGION }
  const script = await buildScript({
    env,
    format,
    bytes: (await readFile(path)).toString("base64"),
    questions,
  })
  const [command, ...args] = hosts[host as keyof typeof hosts](id)
  const child = spawn(command!, args, { stdio: ["pipe", "inherit", "inherit"] })
  await new Promise<void>((resolve, reject) => {
    child.once("error", reject)
    child.stdin.once("error", reject)
    child.once("close", (code) =>
      code === 0 ? resolve() : reject(new Error(command + " exited with status " + code)),
    )
    child.stdin.end(script)
  })
}

if (import.meta.main) {
  const [host, id, path, ...questions] = process.argv.slice(2)
  launch(host!, id!, path!, questions).catch((err) => {
    console.error(err.message)
    process.exitCode = 1
  })
}
