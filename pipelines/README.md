# Pipelines an agent can compose

Each folder is one job that a small agent does by chaining Spooky tools: the typed pipeline, the same pipeline as `spooky_run` arguments, an agent that writes it, and what it costs.

| Example | Tools | Walkthrough |
| --- | --- | --- |
| [LAZ survey to DEM and slope map](lidar-dem-slope-map/) | PDAL → GDAL | [Convert a LAZ LiDAR tile to a bare-earth DEM and slope map with an AI agent](https://spooky.sh/blog/convert-laz-lidar-to-dem-slope-map-ai-agent) |
| [Rent roll PDF reconciled against a ledger export](rent-roll-reconciliation/) | Camelot → DuckDB | [Reconcile a rent roll PDF against the ledger with an AI agent](https://spooky.sh/blog/reconcile-rent-roll-pdf-against-ledger-ai-agent) |
| [IFC revision review](ifc-revision-review/) | IfcOpenShell: diff, IDS audits and GLB in parallel | [Compare IFC revisions and check IDS requirements with an AI agent](https://spooky.sh/blog/compare-ifc-revisions-check-ids-requirements-ai-agent) |
| [EnergyPlus insulation thickness study](energyplus-insulation-study/) | EnergyPlus, mapped over variants | [Run an EnergyPlus parametric insulation study in parallel with an AI agent](https://spooky.sh/blog/run-energyplus-parametric-insulation-study-ai-agent) |
| [KiCad board DRC without installing KiCad](kicad-drc-check/) | KiCad, mapped over boards | [Check a KiCad board for DRC violations without installing KiCad](https://spooky.sh/blog/check-kicad-board-drc-without-installing-kicad-ai-agent) |
| [STL to print time, filament and a priced quote](3d-print-quote/) | CuraEngine | [Estimate 3D print time and filament from an STL for instant quotes with an AI agent](https://spooky.sh/blog/estimate-3d-print-time-filament-from-stl-ai-agent) |
| [Fabric yield from nested pattern pieces](fabric-marker-nesting/) | Sparrow → Typst | [Estimate fabric yield and marker efficiency by nesting pattern pieces with an AI agent](https://spooky.sh/blog/estimate-fabric-yield-nesting-pattern-pieces-ai-agent) |
| [Delivery routes with time windows and a driver sheet](delivery-route-planning/) | OR-Tools → Typst | [Plan delivery routes with time windows and van capacities with OR-Tools and an AI agent](https://spooky.sh/blog/plan-delivery-routes-time-windows-or-tools-ai-agent) |
| [Call recording to redacted transcript](call-recording-redacted-transcript/) | FFmpeg → VAD → Whisper → PII | [Transcribe call recordings and redact PII before the transcript reaches an LLM](https://spooky.sh/blog/transcribe-call-recordings-redact-pii-ai-agent) |
| [Scanned invoice to number, dates and total](scanned-invoice-fields/) | PDF → RapidOCR → PII → SLM | [Extract invoice fields from a scanned PDF with offline OCR and an AI agent](https://spooky.sh/blog/extract-invoice-fields-scanned-pdf-offline-ocr-ai-agent) |
| [Product photos to WebP cutouts, in bulk](product-photo-cutouts/) | libvips → rembg | [Remove the background from product photos in bulk and convert to WebP with an AI agent](https://spooky.sh/blog/remove-background-product-photos-bulk-webp-ai-agent) |
| [Solidity gas and contract size check for a pull request](solidity-gas-regression/) | Git → Forge + solc | [Catch Solidity gas regressions in a pull request with an AI review agent](https://spooky.sh/blog/catch-solidity-gas-regressions-pull-request-ai-agent) |

## What each folder contains

| File | Contents |
| --- | --- |
| `pipeline.ts` | Functions that build the pipeline with the TypeScript SDK. Nothing runs until `.exec()`. |
| `run.ts` | Runs the pipeline with your API key and prints the result, wall time and cost. |
| `agent.ts` | Gives a model Spooky's tools and a system prompt, and lets it write the pipeline. |
| `*.plan.json` | The arguments an agent passes to `spooky_run` for each pipeline. Generated from `pipeline.ts`. |
| `example.ts` | Placeholder inputs, the run budget and the cost figures. |
| `fixtures/` | Small synthetic inputs, where the job can run without your own files. |

[shared/agent.ts](shared/agent.ts) is the whole agent loop. [shared/cost.ts](shared/cost.ts) is the arithmetic behind every cost table.

## Run one

Install the dependencies once, from the repository root.

```sh
npm ci
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/<example>/run.ts
```

Each example's README lists the arguments its scripts take. Runs are billed to your account, and every script sets a budget.

## Check a change without an account

These commands never reach the network.

```sh
npm run pipelines:plans   # rewrite the plan files from pipeline.ts
npm run pipelines:costs   # print every cost table
npm run typecheck
npm test
```

The tests build each pipeline, compare it with its plan file and pass the plan through `spooky_run` in dry-run mode against a recording client. They confirm that the agent tools cap a model's budget at the example's limit.

## Reading the cost tables

Spooky bills a step for its size multiplied by the time its action runs: $0.012 per compute unit per hour. Machine startup and queueing aren't billed.

Each table marks a duration as `measured`, with its source, or `assumed`. Steps that repeat one action at one size share a row. An assumed figure is a planning number. Replace it with the wall time your own run reports.

The comparison rows price one sandbox sized for the largest step at $0.0504 per vCPU-hour and $0.0162 per GiB-hour of provisioned resources, the rate E2B and Daytona listed on 22 December 2026. A sandbox bills from boot to shutdown, so its session includes setup and every model round trip. Those assumptions are fields in each `example.ts`.
