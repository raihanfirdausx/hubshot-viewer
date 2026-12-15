export type DataRow = Record<string, string | null>;
type WorkerResponse = { id: number; rows?: DataRow[]; error?: string };
const worker = new Worker(new URL('./db.worker.ts', import.meta.url), { type: 'module' });
let requestId = 0;
const pending = new Map<number, { resolve: (rows: DataRow[]) => void; reject: (error: Error) => void }>();
worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
  const callbacks = pending.get(event.data.id);
  if (!callbacks) return;
  pending.delete(event.data.id);
  if (event.data.error) callbacks.reject(new Error(event.data.error));
  else callbacks.resolve(event.data.rows ?? []);
};
export function reconstruct(files: { name: string; buffer: ArrayBuffer }[], limit?: number): Promise<DataRow[]> {
  const id = ++requestId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, files, limit }, files.map(item => item.buffer));
  });
}

