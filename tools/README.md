# BDLP Local Node Runtime

This folder contains the portable Windows Node.js runtime used by this project.

Useful commands from the project root:

```powershell
.\tools\node.cmd --version
.\tools\npm.cmd --version
.\tools\npm.cmd run astro:dev
.\tools\npm.cmd run astro:build
.\tools\npm.cmd run worker:research
.\tools\npm.cmd run n8n:start
.\tools\npm.cmd run n8n:stop
.\tools\npm.cmd run n8n:source-info
.\tools\corepack.cmd --version
```

The `tools/.htaccess` file blocks direct web access when the project is served through Apache.

## Research Worker

The optional research worker runs at:

```text
http://127.0.0.1:8787/research
```

Astro uses this endpoint by default. To override it, set `BDLP_RESEARCH_WORKER_URL` before starting the Astro server:

```powershell
$env:BDLP_RESEARCH_WORKER_URL = "http://127.0.0.1:8787/research"
```

## n8n

The supplied n8n source archive is unpacked at `tools/n8n-master`.

Runtime commands:

```powershell
.\tools\npm.cmd run n8n:start
.\tools\npm.cmd run n8n:logs
.\tools\npm.cmd run n8n:stop
```

Starter workflow:

```text
n8n-local/workflows/bdlp-content-handoff.workflow.json
```

Source development note:

```powershell
cd tools\n8n-master
..\corepack.cmd pnpm install
..\corepack.cmd pnpm dev
```

That source-development path needs internet access for pnpm dependencies. For ordinary BDLP use, run n8n with Docker Compose through `.\tools\npm.cmd run n8n:start`.
