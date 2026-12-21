# akari-kuhi worker

Stable Cloudflare edge proxy between AKARI (`https://akari-stream.vercel.app`)
and the Kuhi Python service. Vercel's `KUHI_API_URL` points here
(`https://akari-kuhi.<your-subdomain>.workers.dev`).

It forwards every request (JSON API, `/proxy_m3u8`, `/proxy_segment`, `/health`)
to `KUHI_ORIGIN`, adding CORS and preserving `Range` / `206` / `Content-Range`
for HLS playback.

## Point it at the stable Kuhi host

> Until a permanent Kuhi container is deployed, the live Worker forwards to a
> temporary `trycloudflare.com` tunnel through a plain `KUHI_ORIGIN` variable.
> Replace it with the secret below as soon as the container is up; the tunnel
> URL changes whenever the tunnel restarts.

```bash
cd worker-kuhi
npx wrangler secret put KUHI_ORIGIN     # e.g. https://akari-kuhi.onrender.com
npx wrangler deploy
```

Verify:

```bash
curl -sS https://akari-kuhi.<your-subdomain>.workers.dev/health
```

Should return `{"status":"ok","service":"kuhi",...}`. If it returns
`KUHI_ORIGIN is not configured`, the secret was not set for this Worker.

`wrangler.toml` intentionally has no `KUHI_ORIGIN` variable — a plain var
would overwrite the secret on the next `wrangler deploy`.

End-to-end checks through the Worker after pointing it at a Kuhi host:

```bash
curl -sS "https://akari-kuhi.<your-subdomain>.workers.dev/anime/extract/16498?e=1&type=sub" | head -c 300
# returns JSON with HLS streams; then fetch a rewritten playlist + segment with Range.
```

The Worker only accepts `GET`, `HEAD` and `OPTIONS`, answers CORS preflight
itself, forwards `Range`/`Accept` (never `Accept-Encoding` or `Origin`), and
passes through `Content-Type`, `Content-Range`, `Accept-Ranges` and the other
cache validators.
