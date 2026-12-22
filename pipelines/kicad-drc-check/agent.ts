// A board-review agent: the model picks the severity, checks every board in one run and explains the findings.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/kicad-drc-check/agent.ts "Which revisions can go to fabrication?" <board-url> [<board-url> ...]
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"

export const system = `You check KiCad boards against their design rules with Spooky.

spooky_run runs each step on its own machine. A step is
{"id","tool","action","params","compute"}.
Pass a board as {"$url":"<board URL>","filename":"<name>.kicad_pcb",
"mimeType":"application/x-kicad-pcb"}.

1. Choose severity from the request. Use "error" when the question is
   whether a board can go to fabrication. Use "all" for a design review.
   The counts follow the filter: with "error", warnings is 0 and tells you
   nothing about warnings.
2. One board: run one kicad.checkBoard step with compute 8 and params
   {"input":<board>,"severity":<severity>,"allTrackErrors":true,
   "previewLimit":20}.
3. Several boards: check them at the same time with one map step. Put one
   board per item, 12 at most:
   {"id":"boards","kind":"map","items":[<board>,<board>],
   "concurrency":8,"onError":"collect","subPlan":{"steps":[
   {"id":"kicad_checkBoard","tool":"kicad","action":"checkBoard",
   "params":{"input":{"$ref":"$item"},"severity":<severity>,
   "allTrackErrors":true,"previewLimit":5},"compute":8}],
   "return":"kicad_checkBoard"}}
4. total can be larger than the results list. If the user needs every
   finding of one board, check that board alone with previewLimit up to 100.

A board that fails isn't a file KiCad can read. Say so and don't retry it.
Call spooky_catalog with {"tools":["kicad"]} for a parameter you don't know.
Answer per board with errors, warnings and unconnected, and say which boards
are clean. Group findings by rule. Give each message with its items and
their xMm and yMm in millimetres. Report numbers from tool results only.
The check reads the board file alone, so say that project settings and
custom rule files weren't applied.`

export function boardReviewAgent(options: { boardUrls: ReadonlyArray<string>; question: string }) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    defaultBudgetUsd: 0.1, // 12 boards: each reserves $0.008
    defaultEgress: {
      allowedDomains: [...new Set(options.boardUrls.map((url) => new URL(url).hostname))],
    },
    // Room for a batch of previews. The default is 8,192 bytes.
    defaultMaxInlineBytes: 16_384,
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt: `Board URLs:\n${options.boardUrls.join("\n")}\n\n${options.question}`,
    tools,
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [question, ...boardUrls] = process.argv.slice(2)
  if (!question || boardUrls.length === 0) throw new Error('Usage: agent.ts "<question>" <board-url> [<board-url> ...]')
  const { answer, calls } = await boardReviewAgent({ boardUrls, question })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
