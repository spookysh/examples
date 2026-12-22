// The arithmetic behind the cost tables in each example's README and blog post.
// Every figure is a published list price or a number you supply. Nothing here calls an API.

/** Spooky bills a step for its size multiplied by the time its action runs. */
export const SPOOKY_USD_PER_COMPUTE_UNIT_HOUR = 0.012

/**
 * Sandbox baseline: $0.000014 per vCPU-second and $0.0000045 per GiB-second for provisioned
 * resources while the sandbox runs. E2B and Daytona both listed these rates on 22 December 2026.
 */
export const SANDBOX_USD_PER_VCPU_HOUR = 0.0504
export const SANDBOX_USD_PER_GIB_HOUR = 0.0162

export interface StepCost {
  /** Tool and action, such as "pdal.filter". */
  readonly step: string
  readonly computeUnits: number
  /** Seconds the action runs. Machine startup and queueing aren't billed. */
  readonly seconds: number
  /** "measured" needs a source in `note`. "assumed" is a planning figure to replace with your own. */
  readonly basis: "measured" | "assumed"
  readonly note?: string
}

export interface SandboxSession {
  /** One machine has to fit the largest step, so size it for that step. */
  readonly vcpus: number
  readonly memoryGib: number
  /** Time before the first tool runs: boot, package installs or image pull, and the upload. */
  readonly setupSeconds: number
  /** The agent drives a shell one command at a time. Each turn is a model round trip. */
  readonly modelTurns: number
  readonly secondsPerTurn: number
}

export interface ExampleCosts {
  readonly steps: ReadonlyArray<StepCost>
  readonly sandbox: SandboxSession
}

const round = (usd: number) => Number(usd.toFixed(6))

export const stepUsd = ({ computeUnits, seconds }: StepCost) =>
  round((computeUnits * SPOOKY_USD_PER_COMPUTE_UNIT_HOUR * seconds) / 3600)

export const spookyUsd = (steps: ReadonlyArray<StepCost>) => round(steps.reduce((sum, step) => sum + stepUsd(step), 0))

export const toolSeconds = (steps: ReadonlyArray<StepCost>) => steps.reduce((sum, step) => sum + step.seconds, 0)

export const sandboxUsdPerHour = ({ vcpus, memoryGib }: SandboxSession) =>
  vcpus * SANDBOX_USD_PER_VCPU_HOUR + memoryGib * SANDBOX_USD_PER_GIB_HOUR

/** A sandbox bills from boot to shutdown: setup, every model round trip and the tools themselves. */
export const sandboxSeconds = (costs: ExampleCosts) =>
  costs.sandbox.setupSeconds + costs.sandbox.modelTurns * costs.sandbox.secondsPerTurn + toolSeconds(costs.steps)

export const sandboxUsd = (costs: ExampleCosts, seconds = sandboxSeconds(costs)) =>
  round((sandboxUsdPerHour(costs.sandbox) * seconds) / 3600)

// Two significant digits below a tenth of a cent, so that $0.000133 doesn't print as $0.0001.
const usd = (value: number) =>
  "$" + (value < 0.001 ? String(Number(value.toPrecision(2))) : value < 0.1 ? value.toFixed(4) : value.toFixed(2))

const seconds = (value: number) => Number(value.toFixed(1)) + " s"

// Steps that run the same action at the same size for the same time share a row: "sparrow.nest × 4".
function grouped(steps: ReadonlyArray<StepCost>) {
  const rows = new Map<string, { step: StepCost; count: number }>()
  for (const step of steps) {
    const key = [step.step, step.computeUnits, step.seconds, step.basis].join("|")
    const row = rows.get(key)
    if (row) row.count++
    else rows.set(key, { step, count: 1 })
  }
  return [...rows.values()]
}

/** The Markdown tables each README and post shows. */
export function costTables(costs: ExampleCosts) {
  const steps = [
    "| Step | Size | Action time | Basis | Cost |",
    "| --- | --- | ---: | --- | ---: |",
    ...grouped(costs.steps).map(({ step, count }) =>
      count === 1
        ? `| \`${step.step}\` | ${step.computeUnits} CU | ${seconds(step.seconds)} | ${step.basis} | ${usd(stepUsd(step))} |`
        : `| \`${step.step}\` × ${count} | ${step.computeUnits} CU each | ${count} × ${seconds(step.seconds)} | ${step.basis} | ${usd(round(stepUsd(step) * count))} |`,
    ),
    `| **Total** | | **${seconds(toolSeconds(costs.steps))}** | | **${usd(spookyUsd(costs.steps))}** |`,
  ]
  const spooky = spookyUsd(costs.steps)
  const session = sandboxUsd(costs)
  const warm = sandboxUsd(costs, 20 * 60)
  const { vcpus, memoryGib } = costs.sandbox
  // One size for every step means there is nothing to size separately.
  const sizes = new Set(costs.steps.map((step) => step.computeUnits)).size
  const label = sizes > 1 ? "Spooky, each step sized separately" : "Spooky, billed for action time only"
  const comparison = [
    "| | Billed time | One job | 1,000 jobs |",
    "| --- | ---: | ---: | ---: |",
    `| ${label} | ${seconds(toolSeconds(costs.steps))} | ${usd(spooky)} | ${usd(spooky * 1000)} |`,
    `| One ${vcpus} vCPU, ${memoryGib} GiB sandbox for the session | ${Math.round(sandboxSeconds(costs))} s | ${usd(session)} | ${usd(session * 1000)} |`,
    `| The same sandbox kept for a 20-minute conversation | 1,200 s | ${usd(warm)} | ${usd(warm * 1000)} |`,
  ]
  return { steps: steps.join("\n"), comparison: comparison.join("\n") }
}
