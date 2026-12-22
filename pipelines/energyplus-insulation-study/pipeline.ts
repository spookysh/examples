import type { PlanBuilder, SpookyClient, SpookyInput } from "@spookysh/sdk"

// A parametric study: one EnergyPlus model, one value changed per variant, every variant in one run.
// The variants are built in your code. Spooky keeps no files, so each one travels inside the plan.

/** Inline text is part of the plan up to 64 KiB. */
const INLINE_LIMIT_BYTES = 64 * 1024

/** One copy of the model per thickness in metres. Nothing else changes between copies. */
export function insulationVariants(
  sp: SpookyClient,
  epJSON: string,
  thicknesses: ReadonlyArray<number>,
  material = "Insulation",
) {
  return thicknesses.map((metres) => {
    const model = JSON.parse(epJSON)
    if (!model.Material?.[material]) throw new Error(`The model has no Material named ${material}`)
    model.Material[material].thickness = metres
    const text = JSON.stringify(model)
    if (new TextEncoder().encode(text).length > INLINE_LIMIT_BYTES)
      throw new Error("The model is over 64 KiB. Store each variant and pass sp.url() inputs instead")
    return sp.text(text, `insulation-${metres}m.epJSON`, "application/json")
  })
}

/** One simulation per variant, side by side. Pass the result to sp.pipeline(). */
export const insulationStudy =
  (sp: SpookyClient, variants: ReadonlyArray<SpookyInput>) => ($: PlanBuilder) => ({
    variants: $.map(
      variants,
      (model) =>
        sp.energyplus
          // A comparison reads the totals. previewLimit 0 leaves out the hourly rows.
          .simulate({ input: model, previewLimit: 0 })
          .compute(8), // 1 vCPU, 2 GB. The tool's default is 32: 4 vCPUs, 8 GB.
      // Start every variant at once, and keep the other results if one model is rejected.
      { concurrency: Math.min(variants.length, 32), onError: "collect" },
    ),
  })
