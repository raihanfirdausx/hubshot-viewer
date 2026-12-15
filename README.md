# HubShot

Private-by-design CRM history viewer for HubSpot snapshots stored in a private GitHub repository.

## Deploy the viewer

Configure Cloudflare Pages to build from the `viewer` directory:

- Build command: `npm run build`
- Output directory: `dist`

The viewer reads the manifest and Parquet data from the repository's `hubshot-data` branch through GitHub's Git Blobs API. Publish the updated collector Action and run it once before connecting a repository.

See [viewer/README.md](viewer/README.md) for local development and licensing notes. Keep data repositories private.
