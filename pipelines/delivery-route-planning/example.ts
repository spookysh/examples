import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { compareFleets, driverSheet, planRoutes } from "./pipeline.js"

// Placeholders that stand in for signed downloads and a signed upload.
const file = (sp: SpookyClient, name: string) =>
  sp.url("https://storage.example.com/dispatch/" + name, name, "application/json")
const upload = "https://storage.example.com/dispatch/driver-sheet.pdf?X-Amz-Signature=<SIGNATURE>"

// A schedule written by hand for fixtures/shift.json. It stands in for the result of the first
// run so that the sheet plan can be built offline. It isn't solver output: a real run supplies its own.
const handWrittenSchedule = {
  status: "feasible",
  totalTravelSeconds: 1870,
  routes: [
    {
      vehicle: 0,
      load: 3,
      stops: [
        { node: 0, arrivalSeconds: 0 },
        { node: 1, arrivalSeconds: 300 },
        { node: 2, arrivalSeconds: 900 },
        { node: 0, arrivalSeconds: 1410 },
      ],
    },
    {
      vehicle: 1,
      load: 2,
      stops: [
        { node: 0, arrivalSeconds: 0 },
        { node: 3, arrivalSeconds: 500 },
        { node: 0, arrivalSeconds: 1060 },
      ],
    },
  ],
}

const example: PipelineExample = {
  slug: "delivery-route-planning",
  title: "Delivery routes with time windows and a driver sheet",
  post: "https://spooky.sh/blog/plan-delivery-routes-time-windows-or-tools-ai-agent",
  plans: {
    routes: (sp) => planRoutes(sp, file(sp, "shift.json"), [3, 3]),
    compare: (sp) => compareFleets(sp, file(sp, "shift.json"), { twoVans: [3, 3], oneVan: [3] }),
    sheet: (sp) =>
      driverSheet(
        sp,
        {
          plan: sp.json(handWrittenSchedule, "plan.json"),
          shift: file(sp, "shift.json"),
          stops: file(sp, "stops.json"),
        },
        upload,
        "2026-12-23",
      ),
  },
  budgetUsd: 0.05,
  costs: {
    // The repository holds no recording of these actions on hosted machines, so every duration
    // is a planning figure. Replace them with the `meta.wallTimeMs` values that run.ts prints.
    steps: [
      // The search stops at solveSeconds, which is 2 here. The third second is for reading the matrix.
      { step: "or-tools.route", computeUnits: 8, seconds: 3, basis: "assumed", note: "two vans, solveSeconds 2" },
      { step: "or-tools.route", computeUnits: 8, seconds: 3, basis: "assumed", note: "one van, solveSeconds 2" },
      { step: "typst.compile", computeUnits: 2, seconds: 1, basis: "assumed", note: "two pages of tables" },
    ],
    // One machine has to fit the solver, and it stays up while the model works: two solves, one
    // compile, and two more commands to install the tools and upload the PDF.
    sandbox: { vcpus: 1, memoryGib: 2, setupSeconds: 45, modelTurns: 5, secondsPerTurn: 5 },
  },
}

export default example
