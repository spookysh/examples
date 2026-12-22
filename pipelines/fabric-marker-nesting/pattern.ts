// Loads a pattern file. Without a path it loads the fixture: three L-shaped panels and two
// triangles that cover 6,300 square units.
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import type { Pattern } from "./pipeline.js"

const fixture = fileURLToPath(new URL("./fixtures/pattern.json", import.meta.url))

/** Reads the pieces. A stripHeight in the file is ignored: the roll widths come from the caller. */
export function readPattern(path = fixture): Pattern {
  const { parts } = JSON.parse(readFileSync(path, "utf8")) as Pattern
  if (!Array.isArray(parts) || parts.length === 0) throw new Error(path + " needs a parts array")
  return { parts }
}
