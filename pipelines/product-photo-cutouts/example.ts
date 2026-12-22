import type { SpookyClient } from "@spookysh/sdk"
import type { PipelineExample } from "../shared/types.js"
import { cutout, inspectPhotos, photoAt } from "./pipeline.js"

// Placeholders that stand in for signed downloads and a signed upload.
const photo = (sp: SpookyClient, sku: string) => photoAt(sp, "https://storage.example.com/photos/" + sku + ".jpg")
const upload = (sku: string) => "https://storage.example.com/cutouts/" + sku + ".webp?X-Amz-Signature=<SIGNATURE>"

const example: PipelineExample = {
  slug: "product-photo-cutouts",
  title: "Product photos to transparent WebP cutouts, in bulk",
  post: "https://spooky.sh/blog/remove-background-product-photos-bulk-webp-ai-agent",
  plans: {
    inspect: (sp) => inspectPhotos(sp, [photo(sp, "sku-1042"), photo(sp, "sku-1043")]),
    cutout: (sp) => cutout(sp, photo(sp, "sku-1042"), upload("sku-1042")),
  },
  // Covers either plan's worst case: a 64-photo inspection is $0.0256 and one cutout is $0.02.
  budgetUsd: 0.03,
  costs: {
    // One photo. No recording backs these durations: they are planning figures for a
    // 12-megapixel JPEG. Replace them with `meta.wallTimeMs`, or with the line run.ts prints.
    steps: [
      { step: "vips.info", computeUnits: 1, seconds: 1, basis: "assumed", note: "reads the header" },
      { step: "vips.transform", computeUnits: 2, seconds: 1, basis: "assumed", note: "decode, resize, PNG" },
      { step: "rembg.remove", computeUnits: 32, seconds: 10, basis: "assumed", note: "model load, one inference, WebP" },
    ],
    // One machine has to fit the cutout step, and it stays up while the model works.
    sandbox: { vcpus: 4, memoryGib: 8, setupSeconds: 45, modelTurns: 5, secondsPerTurn: 5 },
  },
}

export default example
