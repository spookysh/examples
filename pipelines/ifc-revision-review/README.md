# IFC revision review: changes, IDS audit and a GLB preview

Compare a revised IFC model with the previous issue, audit both against the project's IDS requirements and write a GLB preview of the revision to your storage. Every step is an action of the `ifcopenshell` tool, and the review's steps run at the same time as branches of one run. [Read the walkthrough](https://spooky.sh/blog/compare-ifc-revisions-check-ids-requirements-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The inspection and the review as typed functions that return the branches of a run |
| [run.ts](run.ts) | Runs both, separates new IDS failures from inherited ones and prints the machines, wall time and cost |
| [agent.ts](agent.ts) | A language model inspects the two issues, then writes and runs the review with `spooky_run` |
| [preview.plan.json](preview.plan.json), [review.plan.json](review.plan.json), [inspect.plan.json](inspect.plan.json) | The `spooky_run` arguments for each pipeline, generated from `pipeline.ts` |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |
| [fixtures/](fixtures/) | A synthetic one-wall model, its revision, an IDS file and the result recorded for them |

## Run it

You need a Spooky API key. Without arguments the script reviews the bundled fixtures, which travel inside the plan.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/ifc-revision-review/run.ts
```

To review your own models, pass URLs that the previous issue, the revised issue and the IDS can be downloaded from. Add a signed upload URL to get the GLB preview as well.

```sh
npx tsx pipelines/ifc-revision-review/run.ts "<PREVIOUS_URL>" "<REVISED_URL>" "<IDS_URL>" "<UPLOAD_URL>"
```

The script prints:

- the schema and the element count of each issue
- the added, deleted and changed counts, then one line per row with its status, GlobalId and changes
- the failed and checked specification counts before and after, then each failure that is new in the revision and each one it fixed
- with an upload URL, the shapes and triangles written to the GLB
- a line such as `5 machines, <ms> ms, $<cost>` for both runs together

Each run is capped at $0.10.

[fixtures/review.json](fixtures/review.json) is the result recorded for the fixtures by the Spooky repository's local recorder, with the attribute and geometry checks and with elapsed times removed. The revision adds one door and changes one wall's attributes and geometry. The previous issue fails the "Wall tags" specification because the wall has no `Tag`, and the revision passes it.

To let a language model compose the review, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/ifc-revision-review/agent.ts "<PREVIOUS_URL>" "<REVISED_URL>" "<IDS_URL>" "<UPLOAD_URL>" \
  "What changed in this issue, and does it still meet the IDS?"
```

## What it costs

No recording backs these durations. They are planning figures for an IFC file that takes a minute to compare and a minute to mesh. The fixtures are too small to say anything about timing. Replace each figure with the `meta.wallTimeMs` your own files report.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `ifcopenshell.inspect` × 2 | 8 CU each | 2 × 5 s | assumed | $0.00027 |
| `ifcopenshell.diff` | 16 CU | 60 s | assumed | $0.0032 |
| `ifcopenshell.validateIds` × 2 | 8 CU each | 2 × 20 s | assumed | $0.0011 |
| `ifcopenshell.toGlb` | 32 CU | 60 s | assumed | $0.0064 |
| **Total** | | **170 s** | | **$0.0109** |

Each repeated row is one issue: the previous one, then the revision. Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs ifc-revision-review`.

## Change it

- Pass a row count as the last argument of `reviewRevision` or `reviewWithPreview`. A report returns up to 100 rows inline, and its counts always cover every row.
- Add `.saveTo(putUrl)` to the `changes`, `before` or `after` branch to write that report in full to your storage as `ifcopenshell.json`.
- Set `includeSpaces: true` on `toGlb` to mesh IfcSpace volumes too.
- Drop `"properties"` from `checks` when only attribute and geometry changes matter.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files.
