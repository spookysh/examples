# Product photos to transparent WebP cutouts, in bulk

Take a list of product photos and write each one back to your storage with its background removed, resized to 1,600 pixels on the longer side and encoded as WebP. libvips inspects and resizes the photos, and rembg cuts out the subject on CPUs. [Read the walkthrough](https://spooky.sh/blog/remove-background-product-photos-bulk-webp-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The inspection map and the per-photo cutout as typed functions |
| [run.ts](run.ts) | Inspects every photo, runs 16 cutouts at a time and prints the batch's machines, wall time and cost |
| [agent.ts](agent.ts) | A model inspects the photos, then writes and runs one pipeline per photo with `spooky_run` |
| [inspect.plan.json](inspect.plan.json), [cutout.plan.json](cutout.plan.json) | The `spooky_run` arguments for each pipeline, generated from `pipeline.ts` |
| [photos.example.json](photos.example.json) | The shape of the manifest that both scripts read |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |

## Run it

You need a Spooky API key and a manifest: a JSON array with one entry per photo. Each entry has a `source` URL that the photo can be downloaded from and a signed `upload` URL that accepts a `PUT` of `image/webp`. [photos.example.json](photos.example.json) shows two entries.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/product-photo-cutouts/run.ts photos.json
```

The script prints one line per photo and a total for the batch.

- A photo that can't be read, or whose longer side is under the target, is reported as `skipped` with the error code or its size.
- A delivered photo is reported with its output width and height, the bytes written and the share of the frame that the subject covers. The line ends in `review` when that share is under 2% or over 95%.
- A photo whose run fails is reported as `failed` with the error code. The other photos continue.
- The last line reads `<delivered> of <total> photos, <machines> machines, <seconds> s, $<cost>`.

Each run is capped at $0.03.

To let a model compose the pipelines, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/product-photo-cutouts/agent.ts photos.json "Prepare these photos for the storefront at 1600 pixels."
```

## How the batch is shaped

- **Inspection is one run.** `inspectPhotos` maps `vips.info` over a literal array of photos. A run accepts 64 tool calls, so one run reads up to 64 headers. `onError: "collect"` reports an unreadable file and lets the rest finish.
- **Each cutout is its own run.** A step's `saveTo` is one fixed URL, so a map would write every item to the same address. `run.ts` starts one run per photo, each with its own upload URL, and keeps 16 in flight. A failed photo fails its own run and no other.

## What it costs

The table is for one photo. No recording backs these durations: they are planning figures for a 12-megapixel JPEG. Replace them with the wall time your own runs report.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `vips.info` | 1 CU | 1 s | assumed | $0.000003 |
| `vips.transform` | 2 CU | 1 s | assumed | $0.000007 |
| `rembg.remove` | 32 CU | 10 s | assumed | $0.0011 |
| **Total** | | **12 s** | | **$0.0011** |

Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs product-photo-cutouts`.

## Change it

- Pass the longer side in pixels as the second argument to `run.ts`.
- Add `backgroundColor: "#ffffff"` to `rembg.remove` for an opaque white background in place of transparency.
- Set `webpQuality` on `rembg.remove` (the default is 90), or `webpLossless: true` for exact mask values.
- Set `model: "u2netp"` on `rembg.remove` for quick previews of simple silhouettes.
- Change the 16 in `run.ts` to suit your account's concurrency limit.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files.
