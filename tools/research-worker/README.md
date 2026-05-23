# BDLP Node Research Worker

This optional local worker gives the Astro Business Info Scraper a Node endpoint for `BDLP_RESEARCH_WORKER_URL`.

Start it from the project root:

```powershell
.\tools\npm.cmd run worker:research
```

Astro uses this endpoint by default. To override it, set:

```powershell
$env:BDLP_RESEARCH_WORKER_URL = "http://127.0.0.1:8787/research"
```

Optional Kimi settings:

```powershell
$env:BDLP_KIMI_API_KEY = "your-kimi-api-key"
$env:BDLP_KIMI_MODEL = "kimi-k2.6"
```

Without a Kimi key, the worker still returns a deterministic local brief so the Astro research workflow keeps moving.
