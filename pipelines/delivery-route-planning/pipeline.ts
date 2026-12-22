import type { SpookyClient, SpookyInput } from "@spookysh/sdk"

// Each function returns a pipeline. Nothing is provisioned until you run it.
// The shift file is the solver's input: travelSeconds (a square matrix with the depot at
// index 0), demand, and the optional serviceSeconds and windows. Times count from the shift start.

/** Routes for one fleet. `capacities` has one entry per van, in the units of `demand`. */
export const planRoutes = (sp: SpookyClient, shift: SpookyInput, capacities: number[], solveSeconds = 2) =>
  sp.orTools
    .route({ input: shift, capacities, solveSeconds })
    .compute(8) // 1 dedicated vCPU, 2 GB: a search with a time limit shouldn't share its core

/** The same shift for several fleets, as branches of one run. Pass the result to sp.pipeline(). */
export const compareFleets =
  <Name extends string>(sp: SpookyClient, shift: SpookyInput, fleets: Record<Name, number[]>, solveSeconds = 2) =>
  () =>
    Object.fromEntries(
      Object.entries<number[]>(fleets).map(([name, capacities]) => [
        name,
        // Hold the search time constant, or the comparison measures the search and not the fleet.
        planRoutes(sp, shift, capacities, solveSeconds),
      ]),
    ) as Record<Name, ReturnType<typeof planRoutes>>

/** One page per van. It reads three files by name and takes the date and start time as strings. */
export const driverSheetTemplate = `#set page(paper: "a4", margin: 18mm)
#set text(size: 11pt)
#let plan = json("plan.json")
#let shift = json("shift.json")
#let stops = json("stops.json")
#let start = sys.inputs.shiftStart.split(":").map(int)
#let pad(n) = if n < 10 { "0" + str(n) } else { str(n) }
#let clock(seconds) = {
  let minutes = start.at(0) * 60 + start.at(1) + calc.quo(seconds, 60)
  pad(calc.quo(minutes, 60)) + ":" + pad(calc.rem(minutes, 60))
}
#for (index, route) in plan.routes.enumerate() {
  if index > 0 { pagebreak() }
  heading[Van #(route.vehicle + 1), #sys.inputs.date]
  [Load #route.load units, #(route.stops.len() - 2) stops.]
  table(
    columns: (auto, 1fr, 2fr, auto, auto),
    table.header[*Start*][*Stop*][*Address*][*Units*][*Done*],
    ..route.stops.map(stop => (
      clock(stop.arrivalSeconds),
      stops.at(stop.node).name,
      stops.at(stop.node).address,
      str(shift.demand.at(stop.node)),
      [],
    )).flatten(),
  )
}
`

export interface SheetFiles {
  /** The result data of a feasible route step. */
  readonly plan: SpookyInput
  /** The shift file the routes were planned from. */
  readonly shift: SpookyInput
  /** One {"name","address"} object per node, in the order of the matrix. */
  readonly stops: SpookyInput
}

/** The driver sheet as a PDF, written to your storage. */
export const driverSheet = (
  sp: SpookyClient,
  files: SheetFiles,
  putUrl: string,
  shiftDate: string,
  shiftStart = "08:00",
) =>
  sp.typst
    .compile({
      template: driverSheetTemplate,
      dataInputs: { "plan.json": files.plan, "shift.json": files.shift, "stops.json": files.stops },
      sysInputs: { date: shiftDate, shiftStart },
    })
    .compute(2) // 4 shared vCPUs, 1 GB: a few pages of tables
    .saveTo(putUrl)
