export type AssetRef = { date: string; release_tag: string; assets: string[]; row_count?: number; properties?: string[] };
export type ObjectManifest = { properties: string[]; property_history?: Record<string, { tracked_since: string; tracked_until: string | null }>; checkpoints: AssetRef[]; deltas: AssetRef[] };
export type Manifest = { format_version: number; portal_id: string; generated_at: string; objects: Record<string, ObjectManifest>; lookups: { date: string; release_tag: string; asset: string }[]; runs: { date: string; status: string; started_at?: string; baseline?: boolean; objects?: Record<string, { checkpoint_complete?: boolean }> }[] };

const API = 'https://api.github.com';
const DATA_BRANCH = 'hubshot-data';
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
type BlobIndex = Record<string, { chunks: string[]; size: number }>;
const blobIndexes = new Map<string, BlobIndex>();

function repositoryParts(repo: string) {
  const parts = repo.trim().split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error('Enter a repository as owner/name.');
  return parts;
}

async function api<T>(url: string, token: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { headers: headers(token) });
  } catch {
    throw new Error('Could not reach api.github.com. Check your internet connection or browser network restrictions.');
  }
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'GitHub denied access. Check that the token is valid and has Contents: read for this repository.' : `GitHub returned HTTP ${response.status}.`);
  return response.json() as Promise<T>;
}

function bytesFromBase64(content: string): Uint8Array {
  const binary = atob(content.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function blobBytes(owner: string, name: string, sha: string, token: string): Promise<Uint8Array> {
  const blob = await api<{ content: string; encoding: string }>(`${API}/repos/${owner}/${name}/git/blobs/${sha}`, token);
  if (blob.encoding !== 'base64') throw new Error('GitHub returned an unsupported data encoding.');
  return bytesFromBase64(blob.content);
}

async function loadBrowserData(repo: string, token: string): Promise<{ manifest: Manifest; index: BlobIndex }> {
  const [owner, name] = repositoryParts(repo);
  const ref = await api<{ object: { sha: string } }>(`${API}/repos/${owner}/${name}/git/ref/heads/${DATA_BRANCH}`, token).catch(error => {
    if (error instanceof Error && error.message.includes('HTTP 404')) {
      throw new Error('Browser-readable snapshot files are not published yet. Run the updated HubShot collector workflow once, then reconnect.');
    }
    throw error;
  });
  const commit = await api<{ tree: { sha: string } }>(`${API}/repos/${owner}/${name}/git/commits/${ref.object.sha}`, token);
  const tree = await api<{ tree: { path: string; sha: string; type: string }[]; truncated?: boolean }>(`${API}/repos/${owner}/${name}/git/trees/${commit.tree.sha}?recursive=1`, token);
  if (tree.truncated) throw new Error('The HubShot data tree is too large to index in one request.');
  const files = new Map(tree.tree.filter(item => item.type === 'blob').map(item => [item.path, item.sha]));
  const manifestSha = files.get('manifest.json');
  const indexSha = files.get('asset-index.json');
  if (!manifestSha || !indexSha) throw new Error('The HubShot data branch is incomplete. Run the latest collector workflow again.');
  const [manifestBytes, indexBytes] = await Promise.all([
    blobBytes(owner, name, manifestSha, token),
    blobBytes(owner, name, indexSha, token),
  ]);
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as Manifest;
  const index = JSON.parse(new TextDecoder().decode(indexBytes)) as BlobIndex;
  if (manifest.format_version !== 1) throw new Error(`This viewer does not support manifest version ${manifest.format_version}.`);
  blobIndexes.set(repo.toLowerCase(), index);
  return { manifest, index };
}

export async function loadManifest(repo: string, token: string): Promise<Manifest> {
  return (await loadBrowserData(repo, token)).manifest;
}

export async function downloadAsset(repo: string, token: string, tag: string, name: string): Promise<ArrayBuffer> {
  const key = repo.toLowerCase();
  let index = blobIndexes.get(key);
  if (!index) index = (await loadBrowserData(repo, token)).index;
  const entry = index[`${tag}/${name}`];
  if (!entry) throw new Error(`Snapshot file is missing from the HubShot data branch: ${name}. Run the collector workflow again.`);
  const [owner, repoName] = repositoryParts(repo);
  const chunks = await Promise.all(entry.chunks.map(sha => blobBytes(owner, repoName, sha, token)));
  const result = new Uint8Array(entry.size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  if (offset !== entry.size) throw new Error(`Snapshot file ${name} was incomplete. Reconnect and try again.`);
  return result.buffer;
}

export async function downloadJson<T>(repo: string, token: string, tag: string, name: string): Promise<T> {
  const buffer = await downloadAsset(repo, token, tag, name);
  return JSON.parse(new TextDecoder().decode(buffer)) as T;
}

function decodeContent(content: string) {
  return new TextDecoder().decode(bytesFromBase64(content));
}

export async function loadRepoConfig<T>(repo: string, token: string): Promise<T> {
  const [owner, name] = repositoryParts(repo);
  const file = await api<{ content: string; encoding: string }>(`${API}/repos/${owner}/${name}/contents/hubshot.config.yml`, token);
  if (file.encoding !== 'base64') throw new Error('The repository config is not available as a normal text file.');
  const { parse } = await import('yaml');
  return parse(decodeContent(file.content)) as T;
}

export async function saveRepoConfig(repo: string, token: string, content: string): Promise<void> {
  const [owner, name] = repositoryParts(repo);
  const fileUrl = `${API}/repos/${owner}/${name}/contents/hubshot.config.yml`;
  const existing = await api<{ sha: string }>(fileUrl, token);
  const bytes = new TextEncoder().encode(content);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const response = await fetch(fileUrl, {
    method: 'PUT',
    headers: { ...headers(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Update HubShot tracked properties', content: btoa(binary), sha: existing.sha })
  });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 || response.status === 404
    ? 'GitHub did not allow this save. Use a fine-grained token with Contents: write for this repository.'
    : `GitHub could not save the configuration (HTTP ${response.status}).`);
}



export async function triggerManualSnapshot(repository: string, token: string): Promise<void> {
  const [owner, name] = repositoryParts(repository);
  const workflow = 'hubshot.yml';
  const runsUrl = `${API}/repos/${owner}/${name}/actions/workflows/${workflow}/runs?per_page=20`;
  const runsResponse = await fetch(runsUrl, { headers: headers(token) });
  if (!runsResponse.ok) throw new Error(runsResponse.status === 401 || runsResponse.status === 403 ? 'GitHub needs Actions: read and Actions: write permissions on the engine repository.' : `Could not check collector runs (HTTP ${runsResponse.status}).`);
  const runs = await runsResponse.json() as { workflow_runs?: { status?: string; name?: string }[] };
  if ((runs.workflow_runs ?? []).some(run => run.status === 'in_progress' || run.status === 'queued')) throw new Error('Snapshot refused: a collector fetch is already running or queued. Try again after it finishes.');
  const dispatch = await fetch(`${API}/repos/${owner}/${name}/actions/workflows/${workflow}/dispatches`, {
    method: 'POST', headers: { ...headers(token), 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main', inputs: { run_mode: 'manual' } })
  });
  if (!dispatch.ok) throw new Error(dispatch.status === 401 || dispatch.status === 403 ? 'GitHub denied workflow dispatch. Use a fine-grained token with Actions: write on the engine repository.' : `Could not start manual snapshot (HTTP ${dispatch.status}).`);
}
