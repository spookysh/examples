import type { PlanBuilder, SpookyClient, SpookyInput } from "@spookysh/sdk"

// Each function returns a pipeline. Nothing is provisioned until you run it.

const types: Record<string, string> = {
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  tif: "image/tiff",
}

/** A photo at a signed URL. Its file name and type come from the URL's path. */
export const photoAt = (sp: SpookyClient, href: string) => {
  const filename = new URL(href).pathname.split("/").pop() || "photo.jpg"
  const extension = filename.split(".").pop()?.toLowerCase() ?? ""
  return sp.url(href, filename, types[extension] ?? "image/jpeg")
}

/** Reads the format, stored size and page count of up to 64 photos in one run. */
export const inspectPhotos =
  (sp: SpookyClient, photos: ReadonlyArray<SpookyInput>) => ($: PlanBuilder) => ({
    photos: $.map(photos, (photo) => sp.vips.info({ input: photo }).compute(1), {
      concurrency: 32, // the most steps one run executes at once
      onError: "collect", // an unreadable file is reported and the others still run
    }),
  })

/** One photo: resized, cut out and written to your storage as a transparent WebP. */
export const cutout = (sp: SpookyClient, photo: SpookyInput, putUrl: string, size = 1600) =>
  sp.vips
    // Resize first. rembg buffers the whole image, and its model sees
    // 1024 × 1024 either way. PNG is lossless, so the photo is compressed once.
    .transform({
      input: photo,
      width: size,
      height: size, // with both set, the longer side becomes `size`
      withoutEnlargement: true,
      autoRotate: true, // rembg reads stored pixels, so turn the photo upright here
      format: "png",
    })
    .compute(2) // 4 shared vCPUs, 1 GB
    .pipe((resized) => sp.rembg.remove({ input: resized, format: "webp" }))
    .compute(32) // 4 vCPUs, 8 GB: the model runs on CPU
    .saveTo(putUrl)
