// Checks boards directly, without a model, and prints what the run cost.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/kicad-drc-check/run.ts                                the bundled fixture
//   npx tsx pipelines/kicad-drc-check/run.ts <board-url> [<board-url> ...]  your boards, in one run
//   SEVERITY=error npx tsx pipelines/kicad-drc-check/run.ts <board-url>     errors only
import { readFileSync } from "node:fs"
import { spooky, type KicadCheckBoardData } from "@spookysh/sdk"
import { checkBatch, checkBoard } from "./pipeline.js"

const urls = process.argv.slice(2)
const severity = (["all", "error", "warning"] as const).find((value) => value === (process.env.SEVERITY ?? "all"))
if (!severity) throw new Error("SEVERITY must be all, error or warning")
if (urls.length > 64) throw new Error("A run accepts 64 tool calls, so check at most 64 boards at once")

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })

function print(name: string, data: KicadCheckBoardData) {
  console.log(`${name}: ${data.errors} errors, ${data.warnings} warnings, ${data.unconnected} unconnected`)
  for (const finding of data.results) {
    const where = finding.items
      .map((part) => (part.xMm === null ? part.description : `${part.description} at ${part.xMm}, ${part.yMm} mm`))
      .join("; ")
    console.log(`  ${finding.severity} ${finding.rule}: ${finding.message}. ${where}`)
  }
  if (data.total > data.results.length) console.log(`  and ${data.total - data.results.length} more`)
}

if (urls.length === 0) {
  // No arguments: check the 442-byte fixture. A file this small travels inside the plan.
  const fixture = readFileSync(new URL("./fixtures/board.kicad_pcb", import.meta.url), "utf8")
  const board = sp.text(fixture, "board.kicad_pcb", "application/x-kicad-pcb")
  const { data, meta } = await checkBoard(sp, board, severity).exec({ budget: { maxUsd: 0.01 } })
  print("board.kicad_pcb", data)
  console.log(`1 machine, ${meta.wallTimeMs} ms, $${meta.costUsd}`)
  if (data.errors > 0) process.exitCode = 1
} else {
  const names = urls.map((url) => decodeURIComponent(new URL(url).pathname.split("/").pop() || "board.kicad_pcb"))
  const boards = urls.map((url, index) => sp.url(url, names[index], "application/x-kicad-pcb"))
  // A budget has to cover the worst case. Each board reserves 8 CU for the tool's
  // 300-second timeout, which is $0.008.
  const budget = { maxUsd: Number((boards.length * 0.01).toFixed(2)) }
  const { boards: batch } = await sp.pipeline(checkBatch(sp, boards, severity), { budget })

  let blocked = 0
  let costUsd = 0
  let slowestMs = 0
  for (const item of batch.items) {
    const name = names[item.index] ?? "board " + item.index
    if (!item.ok) {
      blocked++
      console.log(`${name}: not checked, ${item.error.code}: ${item.error.message}`)
      continue
    }
    const { data, meta } = item.result
    print(name, data)
    if (data.errors > 0) blocked++
    costUsd += meta.costUsd
    slowestMs = Math.max(slowestMs, meta.wallTimeMs)
  }
  console.log(`${batch.items.length} machines, slowest check ${slowestMs} ms, $${costUsd.toFixed(6)}`)
  // The counts cover the full report, so gate a merge or an intake queue on them.
  if (blocked > 0) process.exitCode = 1
}
