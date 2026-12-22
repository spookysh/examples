import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { spookyTools } from "@spookysh/sdk/ai"
import { MockLanguageModelV4 } from "ai/test"
import { runAgent } from "../pipelines/shared/agent.js"
import { sandboxUsd, spookyUsd, stepUsd } from "../pipelines/shared/cost.js"
import { offlineClient } from "../pipelines/shared/offline.js"
import { loadExamples, planFiles, root } from "../tools/pipelines.js"

const examples = await loadExamples()

test("every pipeline example has plans, a budget and costed steps", () => {
  assert(examples.length > 0)
  for (const example of examples) {
    assert.match(example.post, /^https:\/\/spooky\.sh\/blog\/[a-z0-9-]+$/, example.slug)
    assert(Object.keys(example.plans).length > 0, example.slug)
    assert(example.budgetUsd > 0 && example.budgetUsd <= 1, example.slug)
    assert(example.costs.steps.length > 0, example.slug)
    for (const step of example.costs.steps) {
      assert.match(step.step, /^[a-z0-9-]+\.[A-Za-z]+$/, example.slug)
      assert(step.seconds > 0 && stepUsd(step) >= 0, example.slug + " " + step.step)
      // A measured figure has to say where it was measured.
      if (step.basis === "measured") assert(step.note, example.slug + " " + step.step)
    }
    assert(spookyUsd(example.costs.steps) > 0 && sandboxUsd(example.costs) > 0, example.slug)
  }
})

for (const example of examples) {
  test(example.slug + ": plan files match the pipelines and reach the API as written", async () => {
    for (const [name, expected] of Object.entries(await planFiles(example))) {
      const file = join(root, example.slug, name)
      assert.equal(readFileSync(file, "utf8"), expected, "Run npm run pipelines:plans to refresh " + name)

      // Start the same pipeline the way an agent does: as arguments to spooky_run.
      const { sp, requests } = offlineClient()
      const { spooky_run } = spookyTools(sp, { defaultBudgetUsd: example.budgetUsd })
      const args = JSON.parse(expected)
      await spooky_run.execute({ ...args, budgetUsd: 50, dryRun: true })
      const sent = (requests.at(-1)!.body as { plan: { steps: Array<{ id: string }>; budget: { maxUsd: number } } }).plan
      assert.deepEqual(
        sent.steps.map((step) => step.id),
        args.steps.map((step: { id: string }) => step.id),
      )
      // A model that asks for more than the host's ceiling gets the ceiling.
      assert.equal(sent.budget.maxUsd, example.budgetUsd)
    }
  })
}

test("the shared agent loop passes a model's tool call to Spooky and returns its answer", async () => {
  const { sp, requests } = offlineClient()
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  }
  const steps = [{ id: "page", tool: "pdf", action: "inspect", params: { input: { $url: "https://example.com/a.pdf" } } }]
  const model = new MockLanguageModelV4({
    doGenerate: [
      {
        content: [
          { type: "tool-call", toolCallId: "call_1", toolName: "spooky_run", input: JSON.stringify({ steps, dryRun: true }) },
        ],
        finishReason: { unified: "tool-calls", raw: undefined },
        usage,
        warnings: [],
      },
      { content: [{ type: "text", text: "Checked." }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] },
    ],
  })
  const { answer, calls } = await runAgent({
    model,
    system: "Test",
    prompt: "Check the plan",
    tools: spookyTools(sp, { defaultBudgetUsd: 0.05 }),
  })
  assert.equal(answer, "Checked.")
  assert.deepEqual(calls.map((call) => [call.name, call.ok]), [["spooky_run", true]])
  assert.equal(requests.at(-1)!.path, "/v1/runs/preflight")
})
