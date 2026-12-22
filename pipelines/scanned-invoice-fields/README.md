# Scanned invoice to invoice number, dates and total

Read the invoice number, issue date, due date and total from a scanned supplier invoice as JSON. RapidOCR reads the page, a PII detector replaces names, email addresses and bank account numbers with tags, and a small language model fills a four-field schema. All of the tools are offline: no step calls a model API. [Read the walkthrough](https://spooky.sh/blog/extract-invoice-fields-scanned-pdf-offline-ocr-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The two pipelines as typed functions, with the schema, prompt and labels they share |
| [run.ts](run.ts) | Runs a pipeline, checks the four fields and prints the run's machines, wall time and cost |
| [agent.ts](agent.ts) | A model writes and runs the pipeline with `spooky_run` |
| [image.plan.json](image.plan.json), [pdf.plan.json](pdf.plan.json) | The `spooky_run` arguments for each pipeline, generated from `pipeline.ts` |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |

## Run it

You need a Spooky API key and a URL the scan can be downloaded from. The URL's path has to end in `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.tif`, `.tiff`, `.gif` or `.bmp`. A PDF is rendered to an image first. The scan should be upright and in English or Chinese.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/scanned-invoice-fields/run.ts "<SCAN_URL>" "<PURCHASE_ORDER_TOTAL>"
```

The script prints the four fields, then `Checks passed` or `Review by hand:` with the reasons, then a line such as `3 machines, <ms> ms, $<cost>` for the whole run. The second argument is optional. When you pass it, the script compares the extracted total with it to the cent. The run is capped at $0.10.

The language model is Qwen3-0.6B. Treat its answer as a draft: the schema fixes the names and types of the fields and doesn't make their values right. The script exits with status 1 when a check fails.

To let a model compose the pipeline, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/scanned-invoice-fields/agent.ts "<SCAN_URL>" "What do we owe on this invoice?"
```

That model receives the scan's URL and the four extracted fields. It doesn't receive the page or the OCR text, as long as it follows the system prompt and returns the last step only.

## What it costs

The durations are assumed. The Spooky homepage recorded the same three steps on one 864 × 1,152 pixel JPEG invoice of 26 lines: 19.7 seconds in total, run locally, without transfers or machine startup. That recording has no per-step times, so the split is ours. Replace it with the wall time your own run prints.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `rapidocr.extract` | 16 CU | 4 s | assumed | $0.00021 |
| `pii.redact` | 16 CU | 4 s | assumed | $0.00021 |
| `slm.generate` | 32 CU | 11.7 s | assumed | $0.0012 |
| **Total** | | **19.7 s** | | **$0.0017** |

Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs scanned-invoice-fields`.

## Change it

- Add or remove fields in `invoiceSchema` and name them in `prompt`. Keep the schema small: the prompt, the page's text and the answer share 8,192 tokens.
- Change `labels` to redact other details. The defaults include `date of birth`, `address` and `phone number`, so list only what a supplier invoice shouldn't pass on.
- Pass a page number as the third argument of `invoiceFieldsFromPdf` when the total is on a later page. `pdf.inspect` reports the page count.
- If the PDF has embedded text, replace the first two steps with `pdf.extractText`. OCR is for image-only scans.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files, and copy a changed prompt or schema into the system prompt in `agent.ts`.
