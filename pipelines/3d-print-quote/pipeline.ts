import type { SpookyClient, SpookyInput } from "@spookysh/sdk"

// Each function returns a pipeline. Nothing is provisioned until you run it.
// The model is one printable STL in millimetres.

export type Material = "PLA" | "PETG" | "ABS"

export interface Profile {
  readonly material: Material
  /** 0.08 to 0.32, first layer included. */
  readonly layerHeightMm: number
  /** A whole number from 0 to 100. */
  readonly infillPercent: number
}

/** One row of the slicer's result data. */
export interface Estimate extends Profile {
  readonly printSeconds: number
  readonly filamentMm3: number
  readonly massGrams: number
}

/** Every combination of material, layer height and infill. One call takes up to 36 profiles. */
export const profileGrid = (
  materials: ReadonlyArray<Material> = ["PLA", "PETG", "ABS"],
  layerHeightsMm: ReadonlyArray<number> = [0.12, 0.2, 0.28],
  infillPercents: ReadonlyArray<number> = [10, 20, 40, 60],
): Profile[] =>
  materials.flatMap((material) =>
    layerHeightsMm.flatMap((layerHeightMm) =>
      infillPercents.map((infillPercent) => ({ material, layerHeightMm, infillPercent })),
    ),
  )

/** Print time, filament volume and mass for each profile, in the order given. */
export const printEstimates = (sp: SpookyClient, model: SpookyInput, profiles: ReadonlyArray<Profile>) =>
  sp.curaEngine
    .estimateBatch({ input: model, profiles })
    .compute(32) // 4 vCPUs, 8 GB: the slicer's default size, and the size the recordings used

/**
 * The same estimates as one step per layer height. The steps share no files, so each
 * gets its own machine and they run at the same time. No slice is repeated, because
 * a slice belongs to one layer height and one infill.
 */
export const estimatesByLayer = (sp: SpookyClient, model: SpookyInput, profiles: ReadonlyArray<Profile>) => () =>
  Object.fromEntries(
    [...new Set(profiles.map((profile) => profile.layerHeightMm))].map((layerHeightMm) => [
      `layer_${layerHeightMm}`,
      printEstimates(
        sp,
        model,
        profiles.filter((profile) => profile.layerHeightMm === layerHeightMm),
      ),
    ]),
  )

/** What the shop charges for an hour on a printer and for a kilogram of each filament. */
export interface ShopRates {
  readonly machineUsdPerHour: number
  readonly usdPerKg: Readonly<Record<Material, number>>
}

/** Example rates. Replace them with what your shop charges. */
export const exampleRates: ShopRates = { machineUsdPerHour: 3, usdPerKg: { PLA: 22, PETG: 26, ABS: 30 } }

export interface PricedEstimate extends Estimate {
  readonly printHours: number
  readonly priceUsd: number
}

/** Prices each estimate as machine time plus filament, in your own code, cheapest first. */
export const priceEstimates = (estimates: ReadonlyArray<Estimate>, rates: ShopRates): PricedEstimate[] =>
  estimates
    .map((row) => {
      const printHours = row.printSeconds / 3600
      const usd = printHours * rates.machineUsdPerHour + (row.massGrams / 1000) * rates.usdPerKg[row.material]
      return { ...row, printHours: Number(printHours.toFixed(2)), priceUsd: Number(usd.toFixed(2)) }
    })
    .sort((a, b) => a.priceUsd - b.priceUsd || a.printSeconds - b.printSeconds)
