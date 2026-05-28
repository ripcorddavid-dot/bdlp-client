# BDLP Client Portable Product Model

BDLP Client should ship as a local software appliance, not as a developer project.

## Customer Promise

Buy, download, unzip, run.

The customer should not need XAMPP, a global Node install, npm commands, source-code knowledge, or a developer console to start the app.

- No XAMPP.
- No global Node install.
- No npm install in the customer package.

## Runtime Contract

The customer package includes:

- `BDLP-Start.cmd`
- `BDLP-Stop.cmd`
- `BDLP-Status.cmd`
- `dist/` built Astro server
- `node_modules/` runtime dependencies
- `tools/node-v24.15.0-win-x64/` bundled Node runtime
- `public/` app assets
- `n8n-local/` workflow and optional automation runtime files
- `data/` runtime storage folder
- `public/uploads/` local upload storage

First run creates:

- `.env`
- unique `BDLP_SECRET_KEY`
- unique `BDLP_N8N_TOKEN`
- local SQLite database
- backup/log/upload folders

## Build Seller Package

From the development workspace:

```cmd
.\tools\npm.cmd run portable:release
```

The output folder is:

```txt
releases\BDLP-Client-Portable
```

That folder is the thing to zip and sell.

## Customer Start

The buyer double-clicks:

```txt
BDLP-Start.cmd
```

The app opens at:

```txt
http://127.0.0.1:4321/
```

If port `4321` is busy, the launcher picks the next free local port and prints the correct URL.

## What Must Stay Out Of The Customer Zip

- `.git`
- `.codex*`
- `reports/`
- dev logs
- source-only scratch folders
- existing `data/bdlp.sqlite`
- existing `.env`
- personal credentials
- machine-specific reports or smoke artifacts

## Product Rule

Any feature that requires manual command-line knowledge must get one of these before it counts as sellable:

- a UI setup screen
- a launcher script
- a clear customer README step
- an in-app readiness check

## GPT Image Scaffold

GPT Image support is bundled as a readiness-safe scaffold until the API connection is enabled:

- the prompt builder agent reads business profile, website context, research, personas, source references, and the approved content item
- the editing agent plans brand-fit cleanup, no-text cleanup, AI artifact repair, platform crop, and review checks
- the Review Calendar `Image Plan` button previews generation and edit payloads without making a live API call
- live image API calls stay disabled unless `BDLP_OPENAI_IMAGE_API_ENABLED=true` and `BDLP_OPENAI_API_KEY` are set in `.env`

This lets the app sell with the image workflow visible today, while the actual GPT Image provider can be switched on later without changing the customer workflow.
