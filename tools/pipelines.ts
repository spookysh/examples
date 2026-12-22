// Offline maintenance for pipelines/: writes each example's plan files and prints its cost tables.
//   npm run pipelines:plans            rewrite every <name>.plan.json
//   npm run pipelines:plans -- --check fail if a plan file is out of date
//   npm run pipelines:costs [slug]     print the cost tables
//   PIPELINE=<folder> npm run ...      work on one example only
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { costTables } from "../pipelines/shared/cost.js"
import type { PipelineExample } from "../pipelines/shared/types.js"
import { planOf } from "../pipelines/shared/offline.js"

export const root = fileURLToPath(new URL("../pipelines/", import.meta.url))

export async function loadExamples(): Promise<PipelineExample[]> {
  const examples: PipelineExample[] = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const file = join(root, entry.name, "example.ts")
    if (!entry.isDirectory() || !existsSync(file)) continue
    // PIPELINE=<folder> limits every command and test to one example.
    if (process.env.PIPELINE && process.env.PIPELINE !== entry.name) continue
    const { default: example } = (await import(pathToFileURL(file).href)) as { default: PipelineExample }
    if (example.slug !== entry.name) throw new Error(entry.name + "/example.ts has slug " + example.slug)
    examples.push(example)
  }
  return examples
}

/** The spooky_run arguments for each plan of an example, keyed by file name. */
export async function planFiles(example: PipelineExample) {
  const files: Record<string, string> = {}
  for (const [name, build] of Object.entries(example.plans)) {
    const { steps, return: returns } = await planOf(build)
    files[name + ".plan.json"] = JSON.stringify({ steps, return: returns, budgetUsd: example.budgetUsd }, null, 2) + "\n"
  }
  return files
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2)
  const examples = await loadExamples()
  if (command === "plans") {
    let stale = 0
    for (const example of examples) {
      for (const [name, content] of Object.entries(await planFiles(example))) {
        const file = join(root, example.slug, name)
        if (!args.includes("--check")) writeFileSync(file, content)
        else if (!existsSync(file) || readFileSync(file, "utf8") !== content) {
          console.error("Out of date: pipelines/" + example.slug + "/" + name)
          stale++
        }
      }
    }
    if (stale) process.exit(1)
  } else if (command === "costs") {
    for (const example of examples.filter((e) => !args[0] || e.slug === args[0])) {
      const tables = costTables(example.costs)
      console.log("## " + example.slug + "\n\n" + tables.steps + "\n\n" + tables.comparison + "\n")
    }
  } else {
    console.error("Usage: tsx tools/pipelines.ts plans [--check] | costs [slug]")
    process.exit(1)
  }
}
