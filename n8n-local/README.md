# Local n8n Setup

This folder runs the free n8n community edition locally with Docker.

Start it from the project root:

```powershell
.\tools\npm.cmd run n8n:start
```

Or start it from this folder:

```powershell
docker compose up -d
```

Open:

```text
http://localhost:5678
```

Suggested workflow:

1. Import `workflows/bdlp-content-handoff.workflow.json` into n8n.
2. Replace every `PASTE_TOKEN_FROM_CONNECTION_MAPS` value with the server-side `BDLP_N8N_TOKEN` from your local `.env` or deployment secret store. The token is no longer rendered in the Astro UI.
3. Verify the WordPress connection in Astro under Connections -> Website.
4. Verify the Email connection and active recipient count in Astro under Connections -> Email.
5. Keep the WordPress blog route and Astro SMTP newsletter route connected, or replace either with your own n8n-native node.
6. Replace the placeholder failure node with real LinkedIn, X, and Threads nodes before enabling those social channels.
7. Activate the workflow after testing.

Manual build steps if you do not import the workflow:

1. Add a Schedule Trigger that runs every minute.
2. Add an HTTP Request node:
   - Method: GET
   - URL: `https://your-site.test/api/n8n/due-content`
   - Header: `x-bdlp-token` with the `BDLP_N8N_TOKEN` value.
3. Split the returned `items`.
4. Route each item by `channel`: `blog`, `x`, `linkedin`, `threads`, or `newsletter`.
5. For `blog`, POST to Astro's WordPress publisher:
   - Method: POST
   - URL: `http://127.0.0.1:4321/api/wordpress/blogs/{{$json.id}}/publish`
   - Header: `x-bdlp-token` with the `BDLP_N8N_TOKEN` value.
   - JSON body: `{ "status": "publish" }`
   - The Astro endpoint uploads the cover image, creates the WordPress post, and records the live URL.
6. For `newsletter`, POST to Astro's SMTP sender:
   - Method: POST
   - URL: `http://127.0.0.1:4321/api/n8n/content/{{$json.id}}/send-newsletter`
   - Header: `x-bdlp-token` with the `BDLP_N8N_TOKEN` value.
   - The Astro endpoint fetches the ready email connection, sends only to active subscribers, blocks paused/unsubscribed subscribers, and records send events.
7. For social channels, publish with the relevant n8n node.
8. Add an HTTP Request node after successful social publishing:
   - Method: POST
   - URL: use the item callback URL, usually `{{$json.callback_urls.mark_published}}`
   - Header: `x-bdlp-token` with the `BDLP_N8N_TOKEN` value.
   - JSON body:

```json
{
  "provider": "n8n",
  "external_id": "",
  "result_url": "",
  "message": "Published by n8n"
}
```

Keep social credentials inside n8n. Astro and SQLite own business context, drafts, approvals, schedule times, email SMTP/IMAP connection metadata, automation runs, send events, and publish events.

## Local Node Runtime

This project also includes a portable Node runtime in `../tools`.

Useful commands from the project root:

```powershell
.\tools\npm.cmd run worker:research
```

The research worker is separate from n8n. Use it when the Astro Business Info Scraper should call `BDLP_RESEARCH_WORKER_URL`.

## n8n Source

The supplied open-source n8n repository has been unpacked to:

```text
../tools/n8n-master
```

Inspect it with:

```powershell
.\tools\npm.cmd run n8n:source-info
```

The source tree is for reference/custom development. The recommended local runtime for this BDLP app remains Docker Compose because the n8n source monorepo requires pnpm dependency installation and a build step.

Source development commands, if you intentionally want to work on n8n itself:

```powershell
cd ..\tools\n8n-master
..\corepack.cmd pnpm install
..\corepack.cmd pnpm dev
```

That path needs internet access for dependencies. It is not required for the BDLP handoff workflow.
