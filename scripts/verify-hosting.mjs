import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { games } from "./games.mjs";
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
function fail(message) {
  console.error(message);
  process.exit(1);
}
for (const entry of [
  "index.html",
  "unmet/landing-atlas.js",
  "solutions/goals.json",
  "games/index.html",
  ...games.map((g) => `games/${g.slug}/index.html`),
]) {
  if (!existsSync(path.join(dist, entry)))
    fail(`Missing ${entry}. Run npm run build before deploying Hosting.`);
}
const statsPath = path.join(dist, "stats.json");
if (!existsSync(statsPath))
  fail("Missing Angular bundle metadata. Run the combined npm run build.");
const inputs = Object.keys(JSON.parse(readFileSync(statsPath, "utf8")).inputs);
if (
  inputs.some((input) =>
    /(?:^|\/)games\/(?:lost-in-orbit|last-light)\/|node_modules\/(?:three|@react-three|@dimforge|react|react-dom)\//.test(
      input,
    ),
  )
)
  fail(
    "Game dependencies leaked into Angular. Games must remain standalone documents.",
  );
function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}
for (const game of games) {
  const root = path.join(dist, "games", game.slug),
    html = readFileSync(path.join(root, "index.html"), "utf8");
  if (html.includes("ng-version") || html.includes("/src/main.tsx"))
    fail(`${game.name} is not a standalone production build.`);
  const urls = [
    ...html.matchAll(/(?:src|href)="(\/games\/[^"?#]+\/assets\/[^"?#]+)"/g),
  ].map((m) => m[1]);
  if (urls.length < 2 || urls.some((url) => !existsSync(path.join(dist, url))))
    fail(`${game.name} is missing entry assets.`);
  const builtFiles = files(root);
  let code = 0,
    total = 0;
  for (const file of builtFiles) {
    const bytes = readFileSync(file);
    const compressed = /\.(js|css|html|json|svg)$/.test(file)
      ? gzipSync(bytes).byteLength
      : bytes.byteLength;
    total += compressed;
    if (/\.(js|css)$/.test(file)) code += compressed;
  }
  if (code > game.codeBudget)
    fail(
      `${game.name} code exceeds its ${(game.codeBudget / 1024).toFixed(0)} KiB compressed budget: ${(code / 1024).toFixed(1)} KiB.`,
    );
  if (total > game.totalBudget)
    fail(`${game.name} exceeds its total asset budget.`);
  if (game.slug === "last-light") {
    for (const art of ["let-there-be-light.webp", "let-there-be-light-small.webp"])
      if (!existsSync(path.join(root, art)))
        fail("Last Light is missing its menu art.");
    if (!existsSync(path.join(root, "sw.js")))
      fail("Last Light is missing its offline cache worker.");
    if (!builtFiles.some((f) => f.endsWith(".wasm")))
      fail("Last Light is missing its physics module.");
    for (const track of ["morning-on-the-ridge.mp3", "light-at-the-clearing.mp3"])
      for (const dir of ["audio", "audio/lite"])
        if (!existsSync(path.join(root, dir, track)))
          fail(`Last Light is missing soundtrack ${dir}/${track}.`);
    const story = JSON.parse(readFileSync(new URL('../content/drc-clinic-stories.json', import.meta.url), 'utf8'));
    if (!existsSync(path.join(root, 'story/clinic-evening.webp')))
      fail('Last Light is missing its clinic story artwork.');
    for (const clinic of story.clinics) for (const language of ['', 'fr']) for (const scene of ['opening', 'closing']) {
      const clip = path.join(root, 'audio/story', language, `${clinic.id}-${scene}.mp3`);
      if (!existsSync(clip) || statSync(clip).size < 1000)
        fail(`Last Light is missing the ${clinic.id} ${scene} narration.`);
    }
    for (const file of builtFiles.filter((f) => f.endsWith(".js"))) {
      const source = readFileSync(file, "utf8");
      if (
        source.includes("Run driving QA") ||
        source.includes("Stop driving QA") ||
        source.includes("qa-panel")
      )
        fail("Development QA controls leaked into Last Light production.");
      if (source.includes('SpeechSynthesisUtterance') || /speechSynthesis\.speak\(/.test(source))
        fail('Browser speech leaked into Last Light; narration must use scene clips.');
    }
  }
  console.log(
    `${game.name}: standalone entry verified; ${(code / 1024).toFixed(1)} KiB code gzip; ${(total / 1024 / 1024).toFixed(2)} MiB total assets.`,
  );
}
// /unmet: a standalone document, with real data, that stays small.
{
  const page = path.join(dist, "unmet/index.html");
  if (!existsSync(page))
    fail("Missing unmet/index.html. Run npm run build before deploying Hosting.");
  const html = readFileSync(page, "utf8");
  if (html.includes("ng-version") || inputs.some((input) => /(?:^|\/)unmet\/src\//.test(input)))
    fail("Unmet leaked into Angular. It must remain a standalone document.");
  const config = JSON.parse(html.match(/window\.UNMET=(\{[^<]*\})</)?.[1] ?? "null");
  const script = html.match(/src="(\/unmet\/assets\/[^"]+\.js)"/)?.[1];
  const dataPath = config && path.join(dist, config.s, config.data);
  if (!script || !existsSync(path.join(dist, script)) || !dataPath || !existsSync(dataPath))
    fail("Unmet is missing its script or data.");
  const logo = `${config.s}/gsl-logo.png`;
  if (!html.includes(`rel="icon" type="image/png" href="${logo}"`) || !existsSync(path.join(dist, logo)))
    fail("Unmet is missing the Global Solutions Lab favicon.");
  if (JSON.parse(readFileSync(dataPath, "utf8")).meta?.sample !== false)
    fail("Unmet would ship invented sample data. Run npm run unmet:data, then build again.");
  const code = gzipSync(readFileSync(path.join(dist, script))).byteLength + gzipSync(html).byteLength;
  if (code > 60 * 1024)
    fail(`Unmet code exceeds its 60 KiB compressed budget: ${(code / 1024).toFixed(1)} KiB.`);
  console.log(`Unmet: standalone entry verified; real data; ${(code / 1024).toFixed(1)} KiB code gzip.`);
}
// /solutions: a standalone library, one finished page per solution, that stays small.
{
  const root = path.join(dist, "solutions");
  const page = path.join(root, "index.html");
  if (!existsSync(page))
    fail("Missing solutions/index.html. Run npm run build before deploying Hosting.");
  const html = readFileSync(page, "utf8");
  if (html.includes("ng-version") || inputs.some((input) => /(?:^|\/)solutions\/(?:src|scripts|data)\//.test(input)))
    fail("The Solutions Library leaked into Angular. It must remain a standalone document.");
  if (!html.includes("gsl-solutions-library"))
    fail("solutions/index.html is not the Solutions Library page.");
  const goals = JSON.parse(readFileSync(path.join(root, "goals.json"), "utf8"));
  if (goals.length !== 17) fail("The landing page must include all 17 SDGs.");
  goals.forEach(({ number, url, image }, index) => {
    if (number !== index + 1 || !existsSync(path.join(dist, url, "index.html")) || !existsSync(path.join(dist, image)))
      fail(`Missing landing page proposal or illustration for SDG ${index + 1}.`);
  });
  const pages = [...html.matchAll(/href="\/solutions\/([a-z0-9-]+)\/"/g)].map((m) => m[1]);
  const missing = [...new Set(pages)].filter((slug) => !existsSync(path.join(root, slug, "index.html")));
  if (!pages.length || missing.length)
    fail(`The Solutions Library links to pages that were not built: ${missing.slice(0, 5).join(", ") || "none listed"}.`);
  for (const asset of [...html.matchAll(/(?:src|href)="(\/solutions\/(?:assets|s-)[^"]+)"/g)].map((m) => m[1]))
    if (!existsSync(path.join(dist, asset))) fail(`The Solutions Library is missing ${asset}.`);
  const code = gzipSync(html).byteLength;
  if (code > 60 * 1024)
    fail(`The Solutions Library page exceeds its 60 KiB compressed budget: ${(code / 1024).toFixed(1)} KiB.`);
  console.log(`Solutions Library: standalone; ${new Set(pages).size} solution pages; ${(code / 1024).toFixed(1)} KiB page gzip.`);
}
console.log("Hosting and isolation verified: Angular + both games + Unmet + Solutions Library.");
