import type { PlanBuilder, SpookyClient, SpookyInput } from "@spookysh/sdk"
import { markerSheet } from "./sheet.js"

// Each function returns a pipeline. Nothing is provisioned until it's run.
// A marker file is {"stripHeight": <usable roll width>, "parts": [{"quantity", "points"}]}.
// The roll runs along X, so draw each piece with its grain line along X. Use one unit throughout.

export interface Pattern {
  readonly parts: ReadonlyArray<{
    readonly quantity: number
    readonly points: ReadonlyArray<ReadonlyArray<number>>
  }>
}

export interface NestOptions {
  /** Allow quarter turns. Leave it false for fabric with a grain, a nap or a one-way print. */
  readonly rotate?: boolean
  /** Search time in seconds, from 1 to 60. Give every marker you compare the same time. */
  readonly solveSeconds?: number
  readonly seed?: number
}

/** How many pieces a complete marker places. */
export const pieceCount = (pattern: Pattern) =>
  pattern.parts.reduce((sum, part) => sum + part.quantity, 0)

/** The order's pieces on one roll width, as the JSON file sparrow.nest reads. */
export const markerFor = (sp: SpookyClient, pattern: Pattern, rollWidth: number) =>
  sp.json({ stripHeight: rollWidth, parts: pattern.parts }, `marker-${rollWidth}.json`)

/** Nests one marker. The result has its length, its utilisation and every placement. */
export const nestMarker = (sp: SpookyClient, marker: SpookyInput, options: NestOptions = {}) => {
  const { rotate = false, solveSeconds = 3, seed = 1 } = options
  return sp.sparrow
    .nest({ input: marker, rotate, seed, solveSeconds, workers: 2 })
    .compute(16) // 2 vCPUs, 4 GB: sized for the two search workers
}

/** One run: every roll width nested as drawn, and again with quarter turns allowed. */
export const compareMarkers =
  (sp: SpookyClient, markers: ReadonlyArray<SpookyInput>, solveSeconds = 3) =>
  ($: PlanBuilder) => {
    // "collect" keeps one failed marker, such as a roll too narrow for a piece,
    // from stopping the others.
    const each = (rotate: boolean) =>
      $.map(markers, (marker) => nestMarker(sp, marker, { rotate, solveSeconds }), { onError: "collect" })
    return { directional: each(false), quarterTurns: each(true) }
  }

/** Draws a nested marker to scale as a one-page PDF, written to your storage. */
export const plotMarker = (sp: SpookyClient, marker: SpookyInput, layout: SpookyInput, putUrl: string) =>
  sp.typst
    .compile({ template: markerSheet, dataInputs: { "pattern.json": marker, "layout.json": layout } })
    .compute(8) // 1 vCPU, 2 GB: one page of polygons
    .saveTo(putUrl)
