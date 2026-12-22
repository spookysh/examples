// A dispatch agent: the model solves the shift for each fleet, reads the statuses,
// then writes and runs the step that prints the driver sheet.
//
//   export SPOOKY_API_KEY=... OPENAI_API_KEY=...
//   npx tsx pipelines/delivery-route-planning/agent.ts <shift-url> <stops-url> <upload-url> "Could one van do it?"
import { spooky } from "@spookysh/sdk"
import { spookyTools } from "@spookysh/sdk/ai"
import { fileURLToPath } from "node:url"
import { modelFromEnv, runAgent } from "../shared/agent.js"
import { driverSheetTemplate } from "./pipeline.js"

export const system = `You plan delivery routes for a small fleet with Spooky and print the
driver sheet.

spooky_run runs each step on its own machine. A step is
{"id","tool","action","params","compute"}. Steps that don't refer to
each other run at the same time.
Pass a file at a URL as {"$url":"<URL>","filename":"shift.json",
"mimeType":"application/json"}.
Pass JSON you hold as {"$inlineText":"<JSON>","filename":"plan.json",
"mimeType":"application/json"}.

1. Run one or-tools.route step per fleet, all in one spooky_run call:
   {"input":<shift file>,"capacities":[<units per van>],"solveSeconds":2},
   compute 8. capacities has one entry per van. Use the same solveSeconds
   for every fleet, and list every step id in "return".
2. Read each status before its routes.
   "feasible": routes and totalTravelSeconds are a usable plan. It may
   not be the shortest one.
   "infeasible": proven impossible for that fleet. Say so.
   "timeout" or "noSolution": not settled. Run that fleet once more with
   solveSeconds 30. If it still isn't feasible, report it as unresolved.
   Never call it impossible.
3. Choose the smallest feasible fleet unless the user names one. Check
   that every node except 0 appears once and that each load fits its van.
   If no fleet is feasible, stop and say why.
4. Run one typst.compile step, compute 2, with
   "template": the template below, unchanged
   "dataInputs": {"plan.json": the chosen result as $inlineText,
   "shift.json": the shift file, "stops.json": the stops file}
   "sysInputs": {"date":"<YYYY-MM-DD>","shiftStart":"<HH:MM>"}
   The step writes a PDF. Add "saveTo":"<upload URL>" to it.

Call spooky_catalog with {"tools":["or-tools","typst"]} for a parameter
you don't know. Answer with each fleet's status and driving time, the
fleet you chose and why, each van's stops in order with their start
times, and the sheet's page count. Report numbers from tool results only.

Template:
${driverSheetTemplate}`

export function dispatchAgent(options: { shiftUrl: string; stopsUrl: string; uploadUrl: string; question: string }) {
  const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY })
  const tools = spookyTools(sp, {
    // The model can lower these limits. It can't raise them.
    defaultBudgetUsd: 0.05,
    defaultEgress: {
      allowedDomains: [options.shiftUrl, options.stopsUrl, options.uploadUrl].map((url) => new URL(url).hostname),
    },
  })
  return runAgent({
    model: modelFromEnv(),
    system,
    prompt:
      `Shift URL: ${options.shiftUrl}\nStops URL: ${options.stopsUrl}\nUpload URL: ${options.uploadUrl}\n\n` +
      options.question,
    tools,
    // Two runs, a possible longer search, a catalog lookup and the answer.
    maxSteps: 8,
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [
    shiftUrl,
    stopsUrl,
    uploadUrl,
    question = "Tomorrow is 2026-12-23 and the shift starts at 08:00. We have two vans that hold 3 crates each. " +
      "Could one van do it alone? Print the driver sheet for the smallest fleet that works.",
  ] = process.argv.slice(2)
  if (!shiftUrl || !stopsUrl || !uploadUrl) {
    throw new Error("Usage: agent.ts <shift-url> <stops-url> <upload-url> [question]")
  }
  const { answer, calls } = await dispatchAgent({ shiftUrl, stopsUrl, uploadUrl, question })
  for (const call of calls) console.error(call.ok ? "ran" : "failed", call.name)
  console.log(answer)
}
