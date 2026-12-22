// An IFC review agent: a language model inspects two issues, then composes and runs the review itself.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/ifc-revision-review/agent.ts <previous-url> <revised-url> <ids-url> <glb-upload-url> \
//     "What changed in this issue?"
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"

export const system = `You review revised IFC building models with Spooky's ifcopenshell tool.

spooky_run runs each step on its own machine. A step is
{"id","tool","action","params","compute"}. Steps that don't reference each
other run at the same time. List every step id in "return". Without it you
get the last step only.
Pass a model as {"$url":"<model URL>","filename":"revised.ifc",
"mimeType":"application/x-step"} and the IDS as {"$url":"<IDS URL>",
"filename":"requirements.ids","mimeType":"application/xml"}.

1. Run two inspect steps in one call, "previous" and "revised", compute 8.
   If their schema values differ, stop and say so. diff needs one schema.
2. Run the review as one call of four steps:
   "changes": diff {"input":<previous>,"other":<revised>,
     "checks":["attributes","geometry","properties"],"previewLimit":20},
     compute 16
   "before": validateIds {"input":<previous>,"other":<IDS>,
     "previewLimit":20}, compute 8
   "after": validateIds {"input":<revised>,"other":<IDS>,
     "previewLimit":20}, compute 8
   "preview": toGlb {"input":<revised>}, compute 32. It writes a file, so
     add "saveTo":"<upload URL>" to the step.
3. A failed row in "after" with no matching row in "before" is new in this
   revision. A failed row in "before" that is gone from "after" was fixed.

Call spooky_catalog with {"tools":["ifcopenshell"]} for a parameter you
don't know.
Answer with the added, deleted and changed counts, the GlobalId and the
changes of each row, the IDS result before and after, and each new or fixed
failure with its reason. Counts cover the whole report. Rows are the first
20. Report numbers and GlobalIds from tool results only.`

export function reviewAgent(options: {
  previousUrl: string
  revisedUrl: string
  idsUrl: string
  uploadUrl: string
  question: string
}) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const urls = [options.previousUrl, options.revisedUrl, options.idsUrl, options.uploadUrl]
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    defaultBudgetUsd: 0.1,
    // The steps read three files and write one. They can reach nothing else.
    defaultEgress: { allowedDomains: [...new Set(urls.map((url) => new URL(url).hostname))] },
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt:
      `Previous issue: ${options.previousUrl}\nRevised issue: ${options.revisedUrl}\n` +
      `IDS: ${options.idsUrl}\nUpload URL: ${options.uploadUrl}\n\n${options.question}`,
    tools,
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [
    previousUrl,
    revisedUrl,
    idsUrl,
    uploadUrl,
    question = "What changed in this issue, and does it still meet the IDS?",
  ] = process.argv.slice(2)
  if (!previousUrl || !revisedUrl || !idsUrl || !uploadUrl)
    throw new Error("Usage: agent.ts <previous-url> <revised-url> <ids-url> <glb-upload-url> [question]")
  const { answer, calls } = await reviewAgent({ previousUrl, revisedUrl, idsUrl, uploadUrl, question })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
