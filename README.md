# HubShot

## Client self-hosted setup

Use the [First-time setup guide](viewer/public/setup.html) to create a client-owned engine repository, publish the initial snapshot, deploy the Viewer to Cloudflare Workers, and connect it securely. The guide documents the current manual provisioning steps and product boundaries; it does not claim one-click provisioning.

Private-by-design CRM history viewer for HubSpot snapshots stored in a private GitHub repository.

## Deploy the viewer

Deploy the Viewer with **Cloudflare Workers Builds** using Workers Static Assets. Do not create a Cloudflare Pages project for this deployment.

Configure the Worker build:

- Repository: `raihanfirdausx/hubshot-viewer` (or your fork)
- Production branch: `main`
- Root directory: `viewer`
- Worker name: `hubshot-viewer` (must match `name` in `viewer/wrangler.toml`)
- Build command: `npm run build`
- Deploy command: `npm run deploy`
- Preview builds: disable initially; enable after production deployment is verified

The Wrangler configuration at `viewer/wrangler.toml` is the single source of truth for the Worker and its static assets. It publishes `viewer/dist` and uses SPA fallback routing. Do not add another Wrangler config at the repository root.

The viewer reads the manifest and Parquet data from the repository's `hubshot-data` branch through GitHub's Git Blobs API. Publish the updated collector Action and run it once before connecting a repository.

See [viewer/README.md](viewer/README.md) for local development and licensing notes. Keep data repositories private.
