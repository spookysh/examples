import type { SpookyClient, SpookyInput } from "@spookysh/sdk"

// Each function returns a pipeline. Nothing is provisioned until you run it.
// The rent roll is a PDF with selectable text and one ruled table on the page.
// The ledger is a CSV export with a header row.

// Read every column as text so that unit 0101 keeps its leading zero.
const asText = { header: true, allVarchar: true } as const

/** The first rows of the rent roll and the ledger's columns, read at the same time. */
export const previewFiles = (sp: SpookyClient, rentRoll: SpookyInput, ledger: SpookyInput, page = 1) => () => ({
  roll: sp.camelot
    .extract({ input: rentRoll, pages: [page], flavor: "lattice", previewLimit: 5 })
    .compute(8), // 1 vCPU, 2 GB
  ledger: sp.duckdb.inspect({ input: ledger, csv: asText, sampleLimit: 3 }).compute(8),
})

/** The page's table as CSV, written to your storage. */
export const exportRentRoll = (sp: SpookyClient, rentRoll: SpookyInput, putUrl: string, page = 1) =>
  sp.camelot
    .toCsv({ input: rentRoll, pages: [page], flavor: "lattice", table: 1 })
    .compute(8) // the same extraction as the preview, so the same size
    .saveTo(putUrl)

/** Joins the saved CSV to the ledger. The differences come back as result data. */
export const reconcile = (sp: SpookyClient, rollCsv: SpookyInput, ledger: SpookyInput, sql = differencesSql()) =>
  sp.duckdb
    .query({ inputs: { roll: rollCsv, ledger }, csv: { roll: asText, ledger: asText }, sql, previewLimit: 100 })
    .compute(8)

/** The column names the SQL reads from each file's header row. */
export interface Columns {
  readonly rollUnit: string
  readonly rollRent: string
  readonly ledgerUnit: string
  readonly ledgerRent: string
}

/** The headers of fixtures/rent-roll.pdf and fixtures/ledger.csv. */
export const sampleColumns: Columns = {
  rollUnit: "Unit",
  rollRent: "Rent",
  ledgerUnit: "unit",
  ledgerRent: "expected",
}

const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"'
// "$1,450.00" and "1450" both become 1450.00.
const amount = (name: string) => `CAST(replace(replace(${quoted(name)}, '$', ''), ',', '') AS DECIMAL(12,2))`

/** Units whose rent differs between the two files, and units that appear in only one of them. */
export function differencesSql(columns: Columns = sampleColumns) {
  return [
    `WITH r AS (SELECT trim(${quoted(columns.rollUnit)}) AS unit, ${amount(columns.rollRent)} AS rent FROM roll),`,
    `l AS (SELECT trim(${quoted(columns.ledgerUnit)}) AS unit, ${amount(columns.ledgerRent)} AS expected FROM ledger)`,
    "SELECT unit, rent, expected, rent - expected AS delta FROM r FULL JOIN l USING (unit)",
    "WHERE rent IS DISTINCT FROM expected ORDER BY unit",
  ].join(" ")
}
