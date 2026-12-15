# HubShot viewer

Static React and TypeScript app. It reads the manifest and snapshot chunks from the private `hubshot-data` branch through GitHub's Git Blobs API, downloads only the selected checkpoint/deltas, and executes reconstruction in DuckDB-WASM. It does not fetch private release assets from their CDN. A post-install property settings panel reads HubSpot's saved schema catalog and can commit an updated config with a separate, optional `Contents: write` token. No CRM values, tokens, or caches are sent to HubShot servers or written to browser storage.

## Local development

Install a current Node.js LTS release, then run `npm install` and `npm run dev`. Use `npm run build` for the static production bundle in `dist/`.

## Cloudflare Pages

Create a Pages project from this repository with root directory `viewer`, build command `npm run build`, and output directory `dist`. `public/_headers` applies the content security policy and browser security headers. After publishing the updated collector Action, run the HubShot workflow once to create or refresh the `hubshot-data` branch before connecting the viewer.

## Licensing

The offline Ed25519 verifier lives in `src/lib/license.ts`. Until a product signing key is configured and included in a release build, the viewer remains in limited mode. See `docs/LICENSING.md` for key creation and signing. Never put the private signing key in this repository, a workflow, the viewer bundle, or a chat.

The public key below is intentionally a placeholder until the product owner creates the production key:

`REPLACE_WITH_ED25519_PUBLIC_KEY_BASE64`

