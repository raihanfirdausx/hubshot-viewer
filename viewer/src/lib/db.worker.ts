import * as duckdb from '@duckdb/duckdb-wasm';
import wasmUrl from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';
import workerUrl from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';

let database: duckdb.AsyncDuckDB | undefined;
let connection: duckdb.AsyncDuckDBConnection | undefined;
let nextId = 0;
const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<{ id: number; files: { name: string; buffer: ArrayBuffer }[]; limit?: number }>) => void) | null;
  postMessage: (message: unknown) => void;
};

async function getConnection() {
  if (connection) return connection;
  const worker = new Worker(workerUrl);
  database = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker);
  await database.instantiate(wasmUrl);
  connection = await database.connect();
  return connection;
}

function quoteIdentifier(value: string) { return '"' + value.replaceAll('"', '""') + '"'; }
function quoteString(value: string) { return "'" + value.replaceAll("'", "''") + "'"; }

workerScope.onmessage = async (event: MessageEvent<{ id: number; files: { name: string; buffer: ArrayBuffer }[]; limit?: number }>) => {
  const { id, files, limit } = event.data;
  try {
    const db = await getConnection();
    const names: string[] = [];
    for (const item of files) {
      const name = `asset_${nextId++}.parquet`;
      await database!.registerFileBuffer(name, new Uint8Array(item.buffer));
      names.push(name);
    }
    if (!names.length) {
      workerScope.postMessage({ id, rows: [] });
      return;
    }
    const list = names.map(quoteString).join(', ');
    const cap = Number.isFinite(limit) ? ` LIMIT ${Math.max(0, Number(limit))}` : '';
    const result = await db.query(`SELECT * EXCLUDE (row_n) FROM (SELECT *, row_number() OVER (PARTITION BY id ORDER BY snapshot_date DESC, hs_lastmodifieddate DESC, _asset_order DESC) AS row_n FROM (SELECT *, filename AS _asset_order FROM read_parquet([${list}], filename=true))) WHERE row_n = 1 AND is_deleted = 'false'${cap}`);
    const rows = result.toArray().map(row => row.toJSON());
    workerScope.postMessage({ id, rows });
  } catch (error) {
    workerScope.postMessage({ id, error: error instanceof Error ? error.message : 'DuckDB could not reconstruct this snapshot.' });
  }
};

