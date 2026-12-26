# shortcutter.dev

Astro + Starlight site, served as static assets by a Cloudflare Worker.

```sh
pnpm --filter docs run dev      # http://localhost:4321/
pnpm --filter docs run build    # → dist/
pnpm --filter docs run preview  # serves dist/ with wrangler, like production
```

## URLs

- Canonical host is `https://www.shortcutter.dev/` (`site` in `astro.config.mjs`).
- Every URL ends with `/`: Astro `trailingSlash: 'always'`, and Cloudflare redirects `/docs` → `/docs/` (a redirect rule, see below, with `html_handling: "force-trailing-slash"` behind it).

## Telemetry

- Astro: `ASTRO_TELEMETRY_DISABLED=1` in the package scripts. Astro has no config option for it, so set the same variable in Workers Builds.
- Wrangler: `"send_metrics": false` in `wrangler.jsonc`.

## Cloudflare setup (one time, in the dashboard)

1. **Workers & Pages → Create → Import a repository**: pick this repo.
   - Root directory: `/`
   - Build command: `pnpm install && pnpm run build`
   - Deploy command: `pnpm --filter docs exec wrangler deploy`
   - Non-production branch deploy command: Workers Builds runs `wrangler preview` (Cloudflare Previews, a URL per branch), which needs the `previews` block in `wrangler.jsonc`
   - Production branch: `main` (the site matches the released packages; `develop` gets a preview URL)
   - Build variables: `ASTRO_TELEMETRY_DISABLED=1`
2. The first deploy attaches `www.shortcutter.dev` and `shortcutter.dev` as custom domains (DNS records and certificates are created automatically).
3. **shortcutter.dev → Rules → Redirect Rules → Create rule** ("Redirect from root to WWW" template):
   - When hostname equals `shortcutter.dev`
   - Dynamic redirect to `concat("https://www.shortcutter.dev", http.request.uri.path)`, status 301, preserve query string.
4. A second redirect rule there, **"Add trailing slash"**, sends `/docs` to `/docs/` before the request reaches the site:
   - Expression: `(http.host eq "www.shortcutter.dev" and not ends_with(http.request.uri.path, "/") and not http.request.uri.path contains "." and not starts_with(http.request.uri.path, "/cdn-cgi/"))`
   - Dynamic redirect to `concat("https://www.shortcutter.dev", http.request.uri.path, "/")`, status 301, preserve query string.
   - Keep the `/cdn-cgi/` part: Web Analytics sends its data to `/cdn-cgi/rum`, and a redirect loses it. To check, load a page and look for a 204 from `/cdn-cgi/rum` in the network panel.

`wrangler.jsonc` holds no account ID or secrets; Workers Builds deploys with the connected account.
