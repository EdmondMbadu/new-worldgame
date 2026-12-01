// Builds Everyone (/everyone, served from /unmet/everyone/) into unmet/dist/everyone.
// Called by build.mjs after Unmet itself is built. Like the game, it shares
// Unmet's fonts, map files and data snapshot (the content-hashed folder `S`)
// and is a standalone document the Angular app never imports.
import { build, transform } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = fileURLToPath(new URL('../', import.meta.url));
const at = (...p) => path.join(here, ...p);
const BASE = '/unmet';

export async function buildEveryone({ dist, S, sample = false, quiet = false }) {
  const result = await build({
    entryPoints: [at('src/everyone/main.js')],
    bundle: true,
    format: 'esm',
    minify: true,
    target: 'es2020',
    outdir: path.join(dist, 'assets'),
    entryNames: 'everyone-[hash]',
    legalComments: 'none',
    metafile: true,
    logLevel: 'warning',
  });
  const out = Object.keys(result.metafile.outputs).find((f) => f.endsWith('.js'));
  const js = `${BASE}/assets/${path.basename(out)}`;
  const css = (await transform(readFileSync(at('src/everyone/styles.css'), 'utf8').replaceAll('%S%', S), { loader: 'css', minify: true })).code.trim();
  const html = readFileSync(at('src/everyone/page.html'), 'utf8')
    .replaceAll('%S%', S)
    .replaceAll('%JS%', js)
    .replace('%CSS%', () => css)
    .replace('%CONFIG%', JSON.stringify({ s: S, data: 'data.json', sample }));
  mkdirSync(path.join(dist, 'everyone'), { recursive: true });
  writeFileSync(path.join(dist, 'everyone/index.html'), html);

  if (!quiet) {
    const gz = (f) => (gzipSync(readFileSync(f)).byteLength / 1024).toFixed(1);
    console.log(`Everyone built${sample ? ' WITH SAMPLE DATA (not for deployment)' : ''}:`);
    console.log(`  page   ${gz(path.join(dist, 'everyone/index.html'))} KiB gzip (HTML + all CSS)`);
    console.log(`  script ${gz(out)} KiB gzip`);
  }
  return { js, html: path.join(dist, 'everyone/index.html') };
}
