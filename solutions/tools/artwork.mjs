// Local bookkeeping and image optimization. Generation uses the built-in image
// tool; this script never calls an image API or spends generation credits.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import path from 'node:path';
import { loadSolutions } from '../scripts/build.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifestPath = path.join(root, 'data/solution-artwork.json');
const read = () => JSON.parse(readFileSync(manifestPath, 'utf8'));
const save = (data) => {
  writeFileSync(`${manifestPath}.tmp`, JSON.stringify(data, null, 2) + '\n');
  renameSync(`${manifestPath}.tmp`, manifestPath);
};
const [command, ...args] = process.argv.slice(2);

if (command === 'plan') {
  const briefs = JSON.parse(readFileSync(path.join(root, 'data/solution-artwork-briefs.json'), 'utf8'));
  const previous = existsSync(manifestPath) ? read().solutions : {};
  const solutions = {};
  for (const s of loadSolutions()) {
    const brief = briefs[s.id];
    if (!brief) throw new Error(`Missing artwork brief for ${s.id}: ${s.title}`);
    const clean = (text) => String(text || '').replace(/\u2063\d+\u2063/g, '').replace(/\s+/g, ' ').trim();
    const paragraphs = (sections) => clean(sections.flatMap(sec => sec.blocks.filter(b => b.t === 'p' || b.t === 'li').map(b => b.x)).join(' '));
    const evidence = [s.summary && `Summary: ${clean(s.summary).slice(0, 1000)}`, `Report excerpt: ${paragraphs(s.sections).slice(0, 900)}`, `Strategy: ${paragraphs(s.sections.filter(sec => /strategy|implementation/.test(sec.kind))).slice(0, 1400)}`].filter(Boolean).join('\n');
    const prompt = `Use case: illustration-story. Asset type: an individual solution cover for Global Solutions Lab.\nTitle (context only, do not render): ${s.title}${s.subtitle ? ` — ${s.subtitle}` : ''}. Area: ${s.area}.\nPrimary visual scene: ${brief.scene}\nContent grounding (context only):\n${evidence}\nStyle: polished editorial gouache illustration with subtle cut-paper texture, organic shapes, rich harmonious colors and warm cream highlights. Optimistic, practical, respectful of the people depicted. Match a coordinated illustrated solution library, but make the subject and composition specific to THIS report.\nComposition: one continuous landscape image, 3:2 aspect ratio. A clear primary action or object, legible at thumbnail size, uncluttered. Do not repeat a generic village panorama or a large framing tree unless the brief requires it.\nConstraints: illustrate the proposed strategy, not a claimed photograph of a real project. No titles, words, numbers, readable screens, logos, watermarks, borders, panels or collages. No invented technical claims or people in distress. Generate exactly one image.`;
    const old = previous[s.id];
    solutions[s.id] = { id: s.id, title: s.title, slug: s.slug, area: s.area, alt: brief.alt, prompt, image: `images/solutions/${s.id}.jpg`, thumbnail: `images/solutions/${s.id}-card.jpg`, ...(old?.prompt === prompt ? old : {}) };
  }
  save({ version: 1, mode: 'built-in image_gen', solutions });
  console.log(`Prepared ${Object.keys(solutions).length} content-specific image prompts.`);
} else if (command === 'record') {
  // Separate tool batches can finish together. Serialize manifest updates so
  // registering one image cannot discard another image's completed record.
  const lock = path.join(root, 'data/.solution-artwork-lock');
  const started = Date.now();
  while (true) {
    try { mkdirSync(lock); break; } catch (error) {
      if (error.code !== 'EEXIST' || Date.now() - started > 30000) throw error;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  try {
    const [id, source] = args;
    const manifest = read();
    const item = manifest.solutions[id];
    if (!item) throw new Error(`Unknown solution ${id}`);
    const generatedRoot = path.resolve(process.env.CODEX_HOME || path.join(homedir(), '.codex'), 'generated_images') + path.sep;
    if (!source || !path.resolve(source).startsWith(generatedRoot) || !source.endsWith('.png')) throw new Error('Expected a built-in generated PNG path.');
    mkdirSync(path.join(root, 'public/images/solutions'), { recursive: true });
    for (const [file, width] of [[item.image, '960'], [item.thumbnail, '480']]) {
      execFileSync('sips', ['-Z', width, '-s', 'format', 'jpeg', '-s', 'formatOptions', '60', source, '--out', path.join(root, 'public', file)], { stdio: 'pipe' });
    }
    item.generatedAt = new Date().toISOString();
    item.sourceFile = path.basename(source);
    item.sha256 = createHash('sha256').update(readFileSync(path.join(root, 'public', item.image))).digest('hex');
    save(manifest);
    console.log(`Saved ${id}: ${item.title}`);
  } finally {
    rmSync(lock, { recursive: true });
  }
} else if (command === 'pending') {
  const limit = Number(args[0] || 83);
  console.log(JSON.stringify(Object.values(read().solutions).filter(s => !s.generatedAt || !existsSync(path.join(root, 'public', s.image))).slice(0, limit)));
} else if (command === 'status') {
  const items = Object.values(read().solutions);
  const completed = items.filter(s => s.generatedAt && existsSync(path.join(root, 'public', s.image)));
  console.log(JSON.stringify({ total: items.length, completed: completed.length, remaining: items.length - completed.length }));
} else {
  throw new Error('Use plan, record <id> <generated-png>, pending [limit], or status.');
}
