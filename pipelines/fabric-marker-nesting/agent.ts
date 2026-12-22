// A yield agent: the model writes one run that nests the order on every roll width, as drawn
// and with quarter turns, then reads the results and reports the fabric each marker takes.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/fabric-marker-nesting/agent.ts "<question>" [pattern.json]
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"
import { readPattern } from "./pattern.js"
import type { Pattern } from "./pipeline.js"

export const system = `You estimate fabric yield for a cutting room by nesting pattern pieces
with Spooky.

A marker is one JSON file: {"stripHeight":<usable roll width>,
"parts":[{"quantity":<copies>,"points":[[x,y],...]}]}. The roll runs
along X and every number is in one unit. Pass a marker as
{"$inlineText":"<the JSON>","filename":"marker.json",
"mimeType":"application/json"}. Copy the parts exactly. Change only
stripHeight, once for each roll width the user asks about.

Nest every variant in one spooky_run call. A map step runs its sub-plan
once for each item, and separate maps run at the same time:
{"id":"directional","kind":"map","onError":"collect",
 "items":[<marker>,<marker>],
 "subPlan":{"steps":[{"id":"sparrow_nest","tool":"sparrow",
  "action":"nest","params":{"input":{"$ref":"$item"},"rotate":false,
  "seed":1,"solveSeconds":3,"workers":2},"compute":16}],
  "return":"sparrow_nest"}}

1. "directional" uses rotate false: each piece keeps the direction it
   was drawn in. Quote this marker for fabric with a grain, a nap or a
   one-way print.
2. Add a second map, "quarterTurns", with rotate true and another step
   id. Quote it only for material with no direction, such as felt or
   non-woven interlining.
3. Give every step the same solveSeconds. Set "return" to the map ids.
4. Before you quote a marker, check its item: ok is true, truncated is
   false, and placements has one entry for every copy in the order.
   If an item failed, say which roll width failed and why.

Call spooky_catalog with {"tools":["sparrow"]} for a parameter you don't
know. For each marker report the roll width, the marker length
(stripLength), the efficiency (utilization as a percentage) and the
fabric area (stripLength times stripHeight). Say that the layout leaves
no clearance between pieces. Report numbers from tool results only.`

export function yieldAgent(options: { pattern: Pattern; question: string }) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    defaultBudgetUsd: 0.1,
    // The model counts placements. A placement is about 80 bytes of JSON, so the default
    // cut at 8,192 bytes would drop rows from a marker of roughly 100 pieces.
    defaultMaxInlineBytes: 64 * 1024,
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt: `Pattern pieces: ${JSON.stringify(options.pattern.parts)}\n\n${options.question}`,
    tools,
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const asked = "The cloth has a nap. How much fabric does this order take on a roll 100 wide, and on one 150 wide?"
  const [question = asked, patternPath] = process.argv.slice(2)
  const { answer, calls } = await yieldAgent({ pattern: readPattern(patternPath), question })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
