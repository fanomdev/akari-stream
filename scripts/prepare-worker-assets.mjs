/**
 * Copy the built Next.js static assets into a Worker static-assets directory
 * so `akari-kuhi` can serve them from Cloudflare instead of Vercel.
 *
 * Output layout (consumed by `[assets]` in worker-kuhi/wrangler.toml):
 *   .worker-assets/_next/static/...   <- .next/static/...
 *   .worker-assets/_headers           <- CORS + immutable caching for chunks
 *
 * Run after `next build` and before `wrangler deploy --config worker-kuhi/wrangler.toml`.
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, '.worker-assets');
// Prefer the Vercel Build Output (produced by `vercel build`) so uploaded
// chunks match the deployed site exactly; fall back to plain `next build`.
const vercelStatic = resolve(root, '.vercel/output/static/_next/static');
const source = existsSync(vercelStatic) ? vercelStatic : resolve(root, '.next/static');

if (!existsSync(source)) {
  console.error('[worker-assets] .next/static not found — run `next build` or `vercel build` first.');
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(resolve(outDir, '_next'), { recursive: true });
cpSync(source, resolve(outDir, '_next/static'), { recursive: true });

// Fonts are fetched with CORS mode by browsers; hashed chunks never change.
writeFileSync(
  resolve(outDir, '_headers'),
  ['/_next/static/*', '  Access-Control-Allow-Origin: *', '  Cache-Control: public, max-age=31536000, immutable', ''].join('\n'),
);

console.log('[worker-assets] copied .next/static -> .worker-assets/_next/static');
