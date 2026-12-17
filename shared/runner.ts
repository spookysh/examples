// This code runs inside the selected sandbox. File descriptor 3 carries data, never executable code.
import { readFileSync } from "node:fs"
import { ask, type ModelConfig, type Turn } from "./agent.js"
import { bindFile, type ContextConfig, type Format } from "./files.js"

export interface Job {
  env: ModelConfig & ContextConfig
  format: Format
  bytes: string
  questions: string[]
}

async function main() {
  const { env, format, bytes, questions }: Job = JSON.parse(readFileSync(3, "utf8"))
  const data = Buffer.from(bytes, "base64")
  const run = bindFile(env, format, new Blob([new Uint8Array(data)]).stream(), AbortSignal.timeout(180_000))

  const turns: Turn[] = []
  for (const question of questions) {
    const turn = await ask(env, turns, question, turns.length ? undefined : { format, run })
    turns.push(turn)
    console.log(JSON.stringify(turn))
  }
}

main().catch(() => {
  console.error("Agent failed. Check the input, model and Spooky configuration.")
  process.exitCode = 1
})
