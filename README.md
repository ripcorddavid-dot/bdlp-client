# BDLP Astro Client

Astro/SQLite replacement for the BDLP WordPress client software.

## Local Commands

```sh
.\tools\npm.cmd install
.\tools\npm.cmd run dev
.\tools\npm.cmd run build
.\tools\npm.cmd run start
.\tools\npm.cmd run backup:data
.\tools\npm.cmd run ops:prepare
```

The local dev URL is `http://127.0.0.1:4321/`.

For XAMPP on this machine, use the Apache front door:

```txt
http://localhost/bdlp-client/
```

If the app is not already running, double-click `BDLP-Start.cmd` in the project folder or run:

```cmd
tools\bdlp-xampp-start.cmd
```

XAMPP Apache must be running. The PHP front door proxies requests to the Astro server on port `4321`.

## Runtime State

The app stores its runtime data in SQLite at `BDLP_ASTRO_DB_PATH`, defaulting to `./data/bdlp.sqlite`.

Current Astro-owned tables include:

- `business_profiles`
- `research_jobs`
- `personas`
- `newsletter_drafts`
- `newsletter_templates`
- `content_items`
- `kimi_jobs`
- `kimi_artifacts`
- `automation_settings`
- `automation_runs`
- `publish_events`
- `users`
- `auth_sessions`
- `media_assets`
- `news_sources`
- `news_scan_runs`
- `news_items`
- `website_context_scans`
- `ai_context_settings`

## Environment

Copy `.env.example` to `.env` for local overrides.

Important variables:

- `BDLP_ASTRO_DB_PATH`: SQLite database path.
- `BDLP_REQUIRE_AUTH`: set to `true` in production to require Astro login.
- `BDLP_ALLOWED_ORIGINS`: optional comma-separated browser origins allowed to submit session-authenticated write requests.
- `BDLP_UPLOAD_DIR`: optional runtime upload directory. In Docker this points at `dist/client/uploads`.
- `BDLP_BACKUP_DIR`: optional backup directory for `npm run backup:data`.
- `BDLP_ASTRO_URL`: Astro URL passed into local n8n workflows.
- `BDLP_TIMEZONE`: schedule timezone used by the calendar UI and production runtime.
- `BDLP_NEWS_FEED_URLS`: optional comma-separated RSS/Atom feed URLs for environment-level fresh-news feeds. Preferred sources can also be managed from `/industry-news/`.
- `BDLP_N8N_TOKEN`: fixed token for n8n callbacks and n8n-triggered WordPress publishing.
- `BDLP_SECRET_KEY`: secret key used to encrypt stored WordPress Application Passwords.
- `BDLP_ADMIN_EMAIL` / `BDLP_ADMIN_PASSWORD`: optional backup administrator values consumed by `npm run ops:prepare`.
- `BDLP_WORDPRESS_USERNAME` / `BDLP_WORDPRESS_APPLICATION_PASSWORD`: optional BedlampDM WordPress publishing credentials consumed by `npm run ops:prepare`.
- `BDLP_EMAIL_FROM_ADDRESS`, `BDLP_SMTP_*`, and `BDLP_IMAP_*`: optional email transport settings consumed by `npm run ops:prepare`.
- `BDLP_KIMI_API_KEY`: optional Kimi key; local fallback works without it.
- `BDLP_PUBLIC_ASTRO_URL`: public browser URL for the Astro server, for example `http://10.0.0.6:4321` or your reverse-proxy URL.
- `BDLP_GENERATE_SOCIAL_IMAGES`: keep `false` until the OpenAI GPT Image key, billing, and a low-cost test render have been verified.

## Production

Build and run directly:

```sh
.\tools\npm.cmd run build
$env:HOST = "0.0.0.0"
$env:PORT = "4321"
.\tools\npm.cmd run start
```

Build with Docker:

```sh
docker build -t bdlp-astro .
docker run --rm -p 4321:4321 -v bdlp-data:/app/data -v bdlp-uploads:/app/dist/client/uploads bdlp-astro
```

For production:

- Set `BDLP_REQUIRE_AUTH=true`, `BDLP_N8N_TOKEN`, `BDLP_SECRET_KEY`, `BDLP_TIMEZONE`, and the AI provider keys through deployment secrets.
- Create the first administrator at `/account/`, then manage users and media at `/settings/`.
- Create a backup administrator before production use, either in `/settings/` or by setting `BDLP_ADMIN_EMAIL` and `BDLP_ADMIN_PASSWORD` and running `.\tools\npm.cmd run ops:prepare`.
- Run `.\tools\npm.cmd run backup:data` before publishing or credential changes, and point `BDLP_BACKUP_DIR` at backed-up storage when possible.
- Point n8n at `/api/n8n/*`; WordPress publishing through `/api/wordpress/blogs/:id/publish` also requires the same `x-bdlp-token`.
- Keep `data/` and upload volumes backed up and private.
- Do not serve source/runtime directories directly. The Apache `.htaccess` denies common local files, but a reverse proxy or Docker deployment is preferred for production.
