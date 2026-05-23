# BDLP Astro Handoff

The active BDLP client app now lives at the project root:

```text
c:\xampp\htdocs\bdlp-client\
```

The old WordPress runtime files are quarantined under:

```text
.wordpress-sandbox/
```

Run Astro locally:

```powershell
.\tools\npm.cmd run dev
```

Build Astro:

```powershell
.\tools\npm.cmd run build
```

Production notes:

- Set `BDLP_REQUIRE_AUTH=true`.
- Set a fixed `BDLP_N8N_TOKEN`; this token is not rendered into the Connection Maps page.
- Set `BDLP_SECRET_KEY` before saving WordPress Application Passwords.
- Keep `BDLP_TIMEZONE` aligned with the n8n timezone.
- Create the first admin account at `/account/`.
- Keep `data/bdlp.sqlite` backed up.
- Point n8n at `/api/n8n/due-content` and the item callback URLs returned by Astro. Use the same token for n8n-triggered WordPress publish calls.
- New media uploads are handled by `/account/?bdlp_tab=media`, not WordPress Media Library.
