// Writes one revision's Solidity files as a bundle that forge and solc accept.
//
//   npx tsx pipelines/solidity-gas-regression/bundle.ts <checkout> [folder ...] > head.json
//
// The folders default to src and test. Name every folder your imports reach, such as
// lib/forge-std/src. Only .sol files travel: foundry.toml and remappings.txt stay behind.
import { readdirSync, readFileSync } from "node:fs"
import { join, relative, sep } from "node:path"

const [root, ...folders] = process.argv.slice(2)
if (!root) throw new Error("Usage: bundle.ts <checkout> [folder ...]")

const sources: Record<string, string> = {}
for (const folder of folders.length ? folders : ["src", "test"]) {
  for (const entry of readdirSync(join(root, folder), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".sol")) continue
    const file = join(entry.parentPath, entry.name)
    sources[relative(root, file).split(sep).join("/")] = readFileSync(file, "utf8")
  }
}

// One bundle holds 1 to 4,096 files and at most 32 MiB.
const bundle = JSON.stringify({ sources })
const count = Object.keys(sources).length
if (count < 1 || count > 4096) throw new Error(`${count} .sol files: a bundle holds 1 to 4,096`)
if (Buffer.byteLength(bundle) > 32 * 1024 * 1024) throw new Error("The bundle is over 32 MiB")
process.stdout.write(bundle + "\n")
console.error(`${count} files, ${Buffer.byteLength(bundle)} bytes`)
