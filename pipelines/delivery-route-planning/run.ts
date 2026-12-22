// Plans the shift for two fleets, checks the result and writes the driver sheet, without a model.
//
//   export SPOOKY_API_KEY=...
//   npx tsx pipelines/delivery-route-planning/run.ts <upload-url> [date] [shift.json] [stops.json]
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { spooky } from "@spookysh/sdk"
import { compareFleets, driverSheet } from "./pipeline.js"

const fixture = (name: string) => fileURLToPath(new URL("./fixtures/" + name, import.meta.url))
const [uploadUrl, shiftDate = "2026-12-23", shiftPath = fixture("shift.json"), stopsPath = fixture("stops.json")] =
  process.argv.slice(2)
if (!uploadUrl) throw new Error("Usage: run.ts <upload-url> [date] [shift.json] [stops.json]")

const sp = spooky({ apiKey: process.env.SPOOKY_API_KEY, budget: { maxUsd: 0.05 } })
const shiftData: { demand: number[] } = JSON.parse(readFileSync(shiftPath, "utf8"))
const shift = sp.json(shiftData, "shift.json")
const stops = sp.json(JSON.parse(readFileSync(stopsPath, "utf8")), "stops.json")

// Both fleets are solved at the same time, each on its own machine.
const fleets = { twoVans: [3, 3], oneVan: [3] }
const solved = await sp.pipeline(compareFleets(sp, shift, fleets))
for (const [name, { data, meta }] of Object.entries(solved)) {
  console.log(`${name}: ${data.status}, ${data.totalTravelSeconds} s driving, ${meta.wallTimeMs} ms, $${meta.costUsd}`)
}

// Read the status before the routes. Only "infeasible" proves that a fleet can't serve the
// shift. "timeout" and "noSolution" mean the search didn't settle it.
const fleet = solved.oneVan.data.status === "feasible" ? "oneVan" : "twoVans"
const plan = solved[fleet].data
if (plan.status !== "feasible") throw new Error(`No schedule for either fleet: ${plan.status}`)

// Every customer is visited once, and no van carries more than it holds.
const visits = plan.routes.flatMap((route) => route.stops.slice(1, -1).map((stop) => stop.node))
const everyStopOnce = visits.length === shiftData.demand.length - 1 && new Set(visits).size === visits.length
const loadsFit = plan.routes.every((route) => route.load <= (fleets[fleet][route.vehicle] ?? 0))
if (!everyStopOnce || !loadsFit) throw new Error("The schedule doesn't match the shift")

const files = { plan: sp.json(plan, "plan.json"), shift, stops }
const sheet = await driverSheet(sp, files, uploadUrl, shiftDate).exec()
console.log(`${fleet}: ${plan.routes.length} routes, ${sheet.data.pageCount} pages, ${sheet.destination?.bytes} bytes`)
console.log(`1 machine, ${sheet.meta.wallTimeMs} ms, $${sheet.meta.costUsd}`)
