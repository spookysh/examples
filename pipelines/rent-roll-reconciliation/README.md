# Rent roll PDF reconciled against a ledger export

Find the units whose rent on a PDF rent roll differs from the ledger export, and the units that appear in only one of the two files. Camelot reads the table out of the PDF, and DuckDB joins it to the ledger CSV. [Read the walkthrough](https://spooky.sh/blog/reconcile-rent-roll-pdf-against-ledger-ai-agent).

The job is three runs. `duckdb.query` takes its files as a named map, and a step's output can only be piped into a single file parameter, so the CSV is saved to your storage and read back from there.

| Run | Steps | What comes back |
| --- | --- | --- |
| Preview | `camelot.extract` and `duckdb.inspect`, at the same time | The rent roll's first five rows and table count, the ledger's columns and row count |
| Export | `camelot.toCsv` with `saveTo` | The table as `rent-roll.csv` in your storage, with its row and column counts |
| Reconcile | `duckdb.query` | One row for each unit that differs or is missing from one file |

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The three pipelines as typed functions, and the SQL |
| [run.ts](run.ts) | Runs all three, checks each result and prints the machines, wall time and cost |
| [agent.ts](agent.ts) | A model reads both headers, then writes the SQL and the runs with `spooky_run` |
| [preview.plan.json](preview.plan.json), [export.plan.json](export.plan.json), [reconcile.plan.json](reconcile.plan.json) | The `spooky_run` arguments for each run, generated from `pipeline.ts` |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |
| [fixtures/](fixtures/) | A synthetic one-page rent roll with three units, and a ledger that disagrees on unit 103 |

## Run it

You need a Spooky API key and four URLs: a download URL for the rent roll PDF, one for the ledger CSV, and a signed upload URL and a download URL for the same new object, where the extracted CSV goes. To try the fixtures, put the two files in a bucket you own and sign them.

The PDF needs selectable text and one ruled table on page 1. Both files need a header row.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/rent-roll-reconciliation/run.ts \
  "<RENT_ROLL_URL>" "<LEDGER_URL>" "<CSV_UPLOAD_URL>" "<CSV_DOWNLOAD_URL>"
```

The script prints four things:

- the number of rent roll rows under the header and the number of ledger rows
- the exported CSV's row count, column count and Camelot's `accuracy` score
- the number of units that differ, and a table of them with `unit`, `rent`, `expected` and `delta`
- a line such as `4 machines, <ms> ms, $<cost>` for the four steps

It stops before the export if page 1 doesn't hold exactly one table, or if either header lacks the column names in `sampleColumns`. Each run is capped at $0.02.

In the fixtures, unit 103 is 1500 on the rent roll and 1450 in the ledger. Units 101 and 102 agree, so the query returns one row.

To let a model write the SQL and the runs, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/rent-roll-reconciliation/agent.ts \
  "<RENT_ROLL_URL>" "<LEDGER_URL>" "<CSV_UPLOAD_URL>" "<CSV_DOWNLOAD_URL>" \
  "Which units have a rent that differs from the ledger?"
```

## What it costs

The durations are assumed. No recording backs them. They are planning figures for a one-page rent roll and a ledger of a few hundred rows. Replace them in `example.ts` with the wall time `run.ts` prints for your own files.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `camelot.extract` | 8 CU | 5 s | assumed | $0.00013 |
| `duckdb.inspect` | 8 CU | 1 s | assumed | $0.000027 |
| `camelot.toCsv` | 8 CU | 5 s | assumed | $0.00013 |
| `duckdb.query` | 8 CU | 1 s | assumed | $0.000027 |
| **Total** | | **12 s** | | **$0.00032** |

Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs rent-roll-reconciliation`.

## Change it

- **Your own headers.** Set `columns` in `run.ts` to the names in your files. `differencesSql()` quotes them, so `Unit #` and `Market Rent` work.
- **A rent roll without ruled lines.** Change `flavor` to `"stream"` in both Camelot steps. The export has to use the same parser settings as the preview.
- **A rent roll that runs over several pages.** `camelot.toCsv` writes one table, and Camelot doesn't join tables across pages here. Call `exportRentRoll` once for each page with its own upload URL, give each CSV its own alias in `inputs`, and combine them with `UNION ALL` in the SQL.
- **The full comparison as a file.** Remove the `WHERE` line, set `outputFormat: "csv"` on the query and add `.saveTo(url)`.
- **No bucket for the CSV.** In your own code, build the `camelot.toCsv` step without `.saveTo()`, call `.stream()` on it and pass the text to `reconcile` with `sp.text(csv, "rent-roll.csv", "text/csv")`. An inline input holds up to 64 KiB. An agent can't hold a stream, so `agent.ts` saves the file.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files.
