import type { SpookyClient } from "@spookysh/sdk"
import type { ExampleCosts } from "./cost.js"

type Buildable = Parameters<SpookyClient["estimate"]>[0]

/** What each folder in pipelines/ exports from example.ts. The checks and the cost tables read it. */
export interface PipelineExample {
  readonly slug: string
  readonly title: string
  /** The article that walks through this example. */
  readonly post: string
  /**
   * Every pipeline the example can start, built from placeholder inputs.
   * `npm run pipelines:plans` writes each one to <name>.plan.json: the arguments
   * an agent passes to spooky_run to start the same pipeline.
   */
  readonly plans: Readonly<Record<string, (sp: SpookyClient) => Buildable>>
  /** Run budget the agent is given. It has to cover the worst case of the largest plan. */
  readonly budgetUsd: number
  readonly costs: ExampleCosts
}
