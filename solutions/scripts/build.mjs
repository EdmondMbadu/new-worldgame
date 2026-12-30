// Builds the standalone Solutions Library into solutions/dist, served at /solutions.
//
//   node solutions/scripts/build.mjs
//
// Every page is written out as finished HTML: the library at /solutions/ and one
// page per solution at /solutions/<slug>/. They read and work without any
// script. A small script then adds search, filters, contents and notes.
// The Angular app never imports any of this; angular.json copies solutions/dist.
// It uses the esbuild Angular already installs, and nothing else.
import { prepareEdition } from './editions.mjs';
import { build, transform } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { AREAS, BASE, METHOD, SDGS, areaSlug, fold } from '../src/model.js';

const here = fileURLToPath(new URL('../', import.meta.url));
const at = (...p) => path.join(here, ...p);
const SITE = 'https://globalsolutionlab.com';
const shareIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-5 5 5-5 5 5M5 12H4a1 1 0 0 0-1 1v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a1 1 0 0 0-1-1h-1"/></svg>';
const FN = '\u2063';

// ---------------------------------------------------------------- data
export function loadSolutions() {
  const library = JSON.parse(readFileSync(at('data/library.json'), 'utf8'));
  const editorial = JSON.parse(readFileSync(at('data/editorial.json'), 'utf8'));
  const existingPaths = JSON.parse(readFileSync(at('data/published-paths.json'),'utf8'));
  const out = [];
  for (const s of library) {
    const e = editorial.solutions[String(s.id)] || {};
    const merged = { ...s, ...e };
    if (!merged.subtitle) merged.subtitle = null;
    if (!AREAS[merged.area]) throw new Error(`Solution ${s.id} has no known area (${merged.area}). Fix data/editorial.json.`);
    merged.areas = (merged.areas || []).filter((a) => a !== merged.area);
    merged.sdgs = merged.sdgs || [];
    out.push(prepareEdition(merged));
  }
  // Slugs come from titles (or editorial.json) and must be unique.
  const seen = new Map();
  for (const s of [...out].sort((a, b) => Number(Boolean(b.slug && editorial.solutions[String(b.id)]?.slug)) - Number(Boolean(a.slug && editorial.solutions[String(a.id)]?.slug)))) {
    let slug = existingPaths[s.id] || editorial.solutions[String(s.id)]?.slug || slugify(s.title) || `solution-${s.id}`;
    if (seen.has(slug)) slug = `${slug}-${slugify(s.subtitle || String(s.id)).split('-').slice(0, 3).join('-')}`;
    if (seen.has(slug)) slug = `${slug}-${s.id}`;
    if(existingPaths[s.id] && slug!==existingPaths[s.id])throw new Error('Published URL changed for '+s.id);
    seen.set(slug, s.id);
    s.slug = slug;
  }
  return out.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));
}

function slugify(s) {
  return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[’'"“”.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .split('-').reduce((acc, w) => (acc.length + w.length + 1 > 60 ? acc : acc ? `${acc}-${w}` : w), '');
}

// ---------------------------------------------------------------- html helpers
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (s) => String(s ?? '').replace(new RegExp(`${FN}\\d+${FN}`, 'g'), '');
const URL_RX = /\b((?:https?:\/\/|www\.)[^\s<>"“”]+[^\s<>"“”.,;:)\]’'])/g;

/** Escapes text, links bare URLs and turns footnote markers into note references. */
function inline(text, ctx) {
  let out = esc(text);
  out = out.replace(URL_RX, (u) => {
    const href = u.startsWith('www.') ? `https://${u}` : u;
    return `<a class="url" href="${href.replace(/&amp;/g, '&').replace(/"/g, '%22')}" rel="noopener" target="_blank">${u}</a>`;
  });
  out = out.replace(new RegExp(`${FN}(\\d+)${FN}`, 'g'), (_, n) => {
    if (!ctx || !ctx.notes.has(n)) return '';
    const k = (ctx.refs[n] = (ctx.refs[n] || 0) + 1);
    return `<sup class="fn"><a href="#note-${n}" id="ref-${n}-${k}" data-n="${n}" aria-label="Note ${n}">${n}</a></sup>`;
  });
  return out;
}

function authorsText(authors, max = 99) {
  const names = authors.map((a) => a.name);
  if (names.length <= max) return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || '';
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

const sdgChips = (sdgs, cls = 'sdg') => sdgs.map((n) => `<span class="${cls}" style="--sdg:${SDGS[n][1]}" title="SDG ${n} · ${esc(SDGS[n][0])}">${n}</span>`).join('');

function dek(s, n = 260) {
  let t = plain(s.summary || firstParagraph(s) || '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  t = t.slice(0, n);
  return t.slice(0, Math.max(t.lastIndexOf(' '), n - 30)).replace(/[,;:\s—–-]+$/, '') + '…';
}

function firstParagraph(s, kinds) {
  for (const sec of s.sections) {
    if (kinds && !kinds.includes(sec.kind)) continue;
    const p = sec.blocks.find((b) => b.t === 'p' && plain(b.x).length > 80);
    if (p) return plain(p.x);
  }
  return '';
}

function clip(text, n) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > n * 0.5 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…';
}

// ---------------------------------------------------------------- cards
function card(s, { tag = 'h3' } = {}) {
  const a = AREAS[s.area];
  const by = s.authors.length ? (s.authors.length > 2 ? `${esc(s.authors[0].name)} and ${s.authors.length - 1} others` : esc(authorsText(s.authors))) : 'Global Solutions Lab';
  return `<div class="card-shell" data-id="${s.id}"><a class="card" href="${BASE}/${s.slug}/" style="--area:var(--${a.hue})">
<span class="card-cover" aria-hidden="true"><img src="%S%/${s.artwork.thumbnail}" srcset="%S%/${s.artwork.thumbnail} 480w, %S%/${s.artwork.image} 960w" sizes="(max-width: 680px) 100vw, (max-width: 1000px) 50vw, 384px" width="960" height="640" alt="" loading="lazy" decoding="async"></span>
<span class="card-top"><span class="area"><i aria-hidden="true"></i>${esc(s.area)}</span><span class="min">${s.minutes} min read</span></span>
<${tag} class="card-title">${esc(s.title)}</${tag}>
${s.subtitle ? `<span class="card-sub">${esc(s.subtitle)}</span>` : ''}
<span class="card-sum">${esc(dek(s))}</span>
<span class="card-foot"><span class="by">${by}</span><span class="sdgs" aria-label="Sustainable Development Goals ${s.sdgs.join(', ')}">${sdgChips(s.sdgs)}</span></span>
</a><button type="button" class="gsl-share-card" aria-label="Share ${esc(s.title)}" title="Share" aria-haspopup="dialog" data-share>${shareIcon}</button></div>`;
}

// ---------------------------------------------------------------- shared chrome
function head({ title, description, url, css, fonts, extra = '', type = 'website', image = `${SITE}/assets/img/gsl-logo.png`, jsonld }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="generator" content="gsl-solutions-library">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${url}">
<meta name="theme-color" content="#faf9f6" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0e0f12" media="(prefers-color-scheme: dark)">
<script>try{var t=localStorage.getItem('gsl.theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='light'}</script>
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:site_name" content="Global Solutions Lab">
<meta property="og:image" content="${image}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${image}">
<meta name="twitter:card" content="${type === 'article' ? 'summary_large_image' : 'summary'}">
<link rel="icon" type="image/png" href="%S%/gsl-logo.png">
${fonts.map((f) => `<link rel="preload" href="%S%/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin>`).join('\n')}
<link rel="stylesheet" href="${css}">
<script type="speculationrules">{"prefetch":[{"where":{"href_matches":"${BASE}/*"},"eagerness":"moderate"}]}</script>
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}
${extra}
</head>`;
}

const ICON = {
  search: '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6"/><path d="m13 13 5 5" stroke-linecap="round"/></svg>',
  arrow: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  back: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M13 8H3M7 4 3 8l4 4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  out: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M5 3h6v6M11 3 3 11" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  figure: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 9" stroke-linejoin="round"/></svg>',
  table: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 15h18M9.5 4v16"/></svg>',
  list: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M5.5 4h8M5.5 8h8M5.5 12h8" stroke-linecap="round"/><circle cx="2.5" cy="4" r=".8" fill="currentColor"/><circle cx="2.5" cy="8" r=".8" fill="currentColor"/><circle cx="2.5" cy="12" r=".8" fill="currentColor"/></svg>',
};

function bar({ back = false, theme = true } = {}) {
  return `<header class="bar">
  <div class="bar-in">
    ${back
      ? `<a class="back" href="${BASE}/">${ICON.back}<span>Solutions Library</span></a>`
      : `<a class="brand" href="/" aria-label="Global Solutions Lab home"><img src="%S%/gsl-logo.png" width="28" height="28" alt=""><span>Global Solutions Lab</span></a>`}
    <nav class="bar-nav">
      <a class="bar-link" href="/start-a-solution">Start a solution</a>
      ${theme ? '<button class="theme" id="theme" type="button" aria-label="Switch theme"></button>' : ''}
    </nav>
  </div>
</header>`;
}

function foot() {
  return `<footer class="foot">
  <div class="foot-in">
    <a class="brand" href="/"><img src="%S%/gsl-logo.png" width="24" height="24" alt=""><span>Global Solutions Lab</span></a>
    <p>The Solutions Library collects strategies written by Global Solutions Lab participants, first published in Global Solutions Lab books and on designsciencelab.com. Each report is shown here as its authors wrote it. Figures and tables live in the original PDF, linked from every page.</p>
    <nav><a href="${BASE}/">Library</a><a href="/start-a-solution">Start a solution</a><a href="/global-lab">The Lab</a><a href="/contact-us">Contact</a></nav>
  </div>
</footer>`;
}

// ---------------------------------------------------------------- library page
function ddAreaLink(dd, chapter) {
  const c = dd.chapters.find((x) => x.id === chapter);
  const href = c ? `${DD_URL}#${c.id}` : DD_URL;
  const noun = { energy: 'energy solutions', buildings: 'solutions for buildings', transport: 'transportation solutions', food: 'food and farming solutions', nature: 'solutions for forests, wetlands, grasslands and oceans' }[chapter];
  const line = c
    ? `${c.items.length} ${noun}, weighed by Project Drawdown and summarised in our guide.`
    : `All ${dd.solutions.length} climate solutions in the Drawdown Explorer, summarised in our guide.`;
  return `<a class="dd-link" href="${href}"><span class="dd-link-k">Project Drawdown, in brief</span><span class="dd-link-t">${esc(line)}</span>${ICON.arrow}</a>`;
}

function readingGuides(dd, e4c, gr, un) {
  return [
    {
      title: 'Project Drawdown', href: DD_URL, logo: 'drawdown.png', hue: 'climate',
      description: `${dd.solutions.length} climate solutions, each with Drawdown’s verdict and estimated impact.`,
      topic: 'Climate science', chart: ddSpectrum(dd),
      detail: `Compare ${dd.solutions.length} ways to cut emissions. See how much each could help, which ones Drawdown recommends and where the evidence is still emerging.`,
    },
    {
      title: 'Engineering for Change', href: E4C_URL, logo: 'e4c.png', hue: 'water',
      description: `${e4c.total.toLocaleString('en-US')} technologies for water, energy, health, farming and shelter.`,
      topic: 'Technology', chart: e4cBar(e4c),
      detail: `Browse ${e4c.total.toLocaleString('en-US')} technologies by sector, from water filters to solar lighting. Each entry links to the full Engineering for Change report.`,
    },
    {
      title: 'Granary of Solutions', href: GR_URL, logo: 'cop30.svg', hue: 'environment',
      description: `The COP30 Action Agenda’s ${gr.solutions.length} priority solutions and ${gr.banks.length} banks of proven climate action.`,
      topic: 'COP30 Action Agenda', chart: grBar(gr),
      detail: `Explore ${gr.solutions.length} priority climate solutions and ${gr.banks.length} collections of case studies, tools and data. See how people put these ideas into practice.`,
    },
    {
      title: 'UNDP Solutions Mapping', href: UN_URL, logo: 'undp.svg', hue: 'governance',
      description: `${un.items.length} grassroots solutions and experiments from UNDP’s Accelerator Labs in ${un.places} countries.`,
      topic: 'Accelerator Labs', chart: unBar(un),
      detail: `Discover how communities in ${un.places} countries tackle local challenges. Browse ${un.items.length} stories by theme and follow the links to the original posts.`,
    },
  ];
}

function guideCards(guides, { detailed = false } = {}) {
  return guides.map(({ title, href, logo, hue, description, topic, detail, chart }) => {
    if (logo && !existsSync(at('public/guides', logo))) throw new Error(`Missing guide logo: ${logo}`);
    const mark = logo ? `<span class="hg-logo"><img src="%S%/guides/${esc(logo)}" alt="" width="52" height="52" decoding="async"></span>` : '';
    const category = detailed && topic ? `<span class="eyebrow">${esc(topic)}</span>` : '';
    return `<a class="hg-card" href="${esc(href)}" style="--area:var(--${hue})" aria-label="Read the guide to ${esc(title)}">
      <span class="hg-t">${mark}<span>${category}${esc(title)}</span></span>
      <span class="hg-d">${esc(detailed && detail ? detail : description)}</span>
      ${detailed && chart ? chart : ''}
      <span class="hg-go">Read the guide ${ICON.arrow}</span>
    </a>`;
  }).join('');
}

function searchIndex(solutions, artworkRoot = '') {
  return solutions.map((s) => ({
    i: s.id, s: s.slug, t: s.title, st: s.subtitle || '', a: s.area, as: s.areas, g: s.sdgs,
    ...(artworkRoot ? {
      summary:dek(s), minutes:s.minutes,
      image:artworkRoot+'/'+s.artwork.image, thumbnail:artworkRoot+'/'+s.artwork.thumbnail,
    } : {}),
    names:s.authors.map(x=>x.name), credit:s.credit||'', version:s.edition.version,
    au: s.authors.map((a) => a.name + (a.from ? ` (${a.from})` : '')).join(', '),
    h: s.sections.map((x) => x.h).filter(Boolean).join(' · '),
  }));

}

function libraryPage(solutions, beyond, dd, e4c, gr, un, S, assets) {
  const guides = readingGuides(dd, e4c, gr, un);
  const byArea = Object.keys(AREAS).map((name) => ({ name, items: solutions.filter((s) => s.area === name) })).filter((g) => g.items.length);
  byArea.sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name));
  const words = solutions.reduce((n, s) => n + s.words, 0);
  const total = solutions.length;
  const sdgCount = (n) => solutions.filter((s) => s.sdgs.includes(n)).length;
  const areaCount = (name) => solutions.filter((s) => s.area === name || s.areas.includes(name)).length;

  const index = searchIndex(solutions);

  const spectrum = byArea.map((g) => `<a class="seg" href="${BASE}/?area=${areaSlug(g.name)}" data-area="${esc(g.name)}" style="--area:var(--${AREAS[g.name].hue});flex:${g.items.length}" title="${esc(g.name)} · ${g.items.length}"><span>${esc(g.name)}</span></a>`).join('');

  const areaTiles = byArea.map((g) => `<a class="area-tile" href="${BASE}/?area=${areaSlug(g.name)}" data-area="${esc(g.name)}" style="--area:var(--${AREAS[g.name].hue})"><img src="%S%/images/${areaSlug(g.name)}.jpg" alt="" width="960" height="640" loading="lazy" decoding="async"><span>${esc(g.name)} <small>${areaCount(g.name)}</small></span></a>`).join('');

  const chips = [`<button class="chip is-on" type="button" data-area="" aria-pressed="true">All <b>${total}</b></button>`]
    // a chip counts every solution it will show: those filed under the area, and those that also touch it
    .concat(byArea.map((g) => `<button class="chip" type="button" data-area="${esc(g.name)}" aria-pressed="false" style="--area:var(--${AREAS[g.name].hue})"><i aria-hidden="true"></i>${esc(g.name)} <b>${areaCount(g.name)}</b></button>`)).join('');

  const sdgButtons = Object.entries(SDGS).map(([n, [name, color]]) => {
    const c = sdgCount(Number(n));
    return `<button class="sdg-b" type="button" data-sdg="${n}" aria-pressed="false" style="--sdg:${color}" ${c ? '' : 'disabled'} title="SDG ${n} · ${esc(name)} · ${c} solution${c === 1 ? '' : 's'}"><span>${n}</span></button>`;
  }).join('');

  const groups = byArea.map((g) => `<section class="group" id="${areaSlug(g.name)}" data-area="${esc(g.name)}" style="--area:var(--${AREAS[g.name].hue})">
  <header class="group-h"><h2><i aria-hidden="true"></i>${esc(g.name)}</h2><span class="count">${g.items.length} ${g.items.length === 1 ? 'solution' : 'solutions'}</span><p>${esc(AREAS[g.name].blurb)}</p></header>
  <div class="grid">${g.items.map((s) => card(s)).join('\n')}</div>
${guideLinks(dd, e4c, gr, un, g.name)}
</section>`).join('\n');

  const beyondHtml = beyond.groups.map((g) => `<div class="b-col"><h3>${esc(g.name)}</h3><ul>${g.links.map((l) => (l.guide
    ? `<li><a href="${esc(l.guide)}">${esc(l.name)}${ICON.arrow}</a><span>${esc(l.note)} <a class="b-out" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.out || 'Explorer')}${ICON.out}</a></span></li>`
    : `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}${ICON.out}</a><span>${esc(l.note)}</span></li>`)).join('')}</ul></div>`).join('');
  // A compact list of the Drawdown guide's solutions, so a search here can point into it.
  const ddIndex = dd.solutions.map((s) => [s.anchor.slice(3), s.name, s.variants.map((v) => v.label).filter(Boolean).join(' '), s.verdict[0]]);

  const description = `Read ${total} strategies from Global Solutions Lab teams in full, from the problem as it is to the preferred state and a plan to get there. Search them, or browse by area and SDG.`;
  return `${head({
    title: 'Solutions Library · Global Solutions Lab', description, url: `${BASE}/`, css: assets.css,
    fonts: ['instrument-serif-400', 'dm-sans-400', 'dm-sans-500'],
    extra: `<script>
      if (window.frameElement?.hasAttribute('data-gsl-library')) {
        const root = document.documentElement;
        root.classList.add('member-library');
        root.dataset.theme = parent.document.documentElement.classList.contains('dark') ? 'dark' : 'light';
        const base = document.createElement('base');
        base.target = '_top';
        document.head.append(base);
      } else if (window === window.top) {
        try {
          if (localStorage.getItem('gsl.member') === '1') location.replace('/member-library' + location.search + location.hash);
        } catch {}
      }
      if (/[?&](q|area|sdg)=/.test((document.documentElement.classList.contains('member-library') ? parent : window).location.search))
        document.documentElement.classList.add('is-filtering');
    </script>`,
    jsonld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Solutions Library', description, url: `${SITE}${BASE}/`, publisher: { '@type': 'Organization', name: 'Global Solutions Lab', url: SITE } },
  })}
<body class="lib">
<a class="skip" target="_self" href="#results">Skip to the solutions</a>
${bar()}
<section class="hero">
  <p class="eyebrow">Solutions Library</p>
  <h1>Strategies for a world that works for <em>100% of humanity</em>.</h1>
  <div class="hero-side">
    <p class="lede">Explore ${total} historical reports by Global Solutions Lab teams<span id="community-count"></span>. Search by author, title or keyword, or browse by area and Sustainable Development Goal.</p>
    <div class="spectrum" aria-label="Solutions by area">${spectrum}</div>
    <p class="stats"><span><b id="publication-total">${total}</b> solutions</span><span><b>${byArea.length}</b> areas</span><span><b>${new Set(solutions.flatMap((s) => s.sdgs)).size}</b> SDGs</span><span><b>${Math.round(words / 1000)}k</b> words</span></p>
  </div>
  <nav class="hero-guides" aria-labelledby="guides-h">
    <div class="hero-guides-l">
      <h2 id="guides-h">Reading guides</h2>
      <p>Other solution libraries, summarised in plain language.</p>
      <div class="hg-controls" hidden>
        <button type="button" aria-label="Previous reading guide" aria-controls="guide-rail">${ICON.arrow}</button>
        <button type="button" aria-label="Next reading guide" aria-controls="guide-rail">${ICON.arrow}</button>
      </div>
    </div>
    <div class="hg-rail" id="guide-rail">${guideCards(guides)}</div>
  </nav>
</section>

<nav class="area-explorer" aria-labelledby="explore-h">
  <div class="explore-heading"><h2 id="explore-h">Many paths. One shared future.</h2><p>Explore the areas <span aria-hidden="true">↗</span></p></div>
  <div class="area-rail">${areaTiles}</div>
</nav>

<!-- Keep the sticky filters within the results so they leave the screen before the guides. -->
<div class="library-search">
<div class="controls" id="controls">
  <div class="controls-in">
    <form class="search" role="search" action="${BASE}/" id="search-form">
      <label class="sr" for="q">Search the solutions</label>
      ${ICON.search}
      <input id="q" name="q" type="search" autocomplete="off" spellcheck="false" placeholder="Search ${total} solutions — try “solar”, “Kenya” or “microfinance”" enterkeyhint="search">
      <button class="clear" type="button" id="clear" hidden aria-label="Clear search">Clear</button>
      <kbd aria-hidden="true">/</kbd>
    </form>
    <div class="chips" role="group" aria-label="Filter by area">${chips}</div>
    <div class="sdg-row" role="group" aria-label="Filter by Sustainable Development Goal"><span class="sdg-label">SDGs</span>${sdgButtons}</div>
  </div>
</div>

<main id="results" class="results" tabindex="-1">
  <p class="status" id="status" aria-live="polite"></p>
  <p class="dd-hits" id="dd-hits" hidden></p>
  <div class="flat grid" id="flat" hidden></div>
  <div class="empty" id="empty" hidden>
    <h2>No matches.</h2>
    <p id="empty-msg">No solution matches that search.</p>
    <p><button class="btn" type="button" id="reset">Show all ${total} solutions</button></p>
  </div>
  <div class="groups" id="groups">
${groups}
  </div>
</main>
</div>

<section class="beyond" id="beyond" aria-labelledby="beyond-h">
  <div class="beyond-in">
    <div class="beyond-head">
      <p class="eyebrow">Beyond our library</p>
      <h2 id="beyond-h">More places to look for ideas.</h2>
      <p class="lede">Explore research, technologies and case studies selected by Global Solutions Lab.</p>
    </div>
    <div class="dd-features">${guideCards(guides, { detailed: true })}</div>
    <div class="b-grid">${beyondHtml}</div>
  </div>
</section>
${foot()}
<script type="application/json" id="idx">${JSON.stringify(index).replace(/</g, '\\u003c')}</script>
<script type="application/json" id="dd-idx">${JSON.stringify(ddIndex).replace(/</g, '\\u003c')}</script>
<script type="module" src="${assets.library}"></script>
</body>
</html>`;
}

// ---------------------------------------------------------------- reader page
function blocksHtml(blocks, ctx) {
  let out = '';
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b.t === 'li') {
      // a run of list items; deeper ones nest under the item before them
      let html = '<ul>';
      let open = false;
      let depth = 0;
      while (i < blocks.length && blocks[i].t === 'li') {
        const li = blocks[i];
        const lvl = Math.min(1, li.lvl || 0);
        const enumerated = /^(\d{1,2}[.)]|[a-hA-H][.)]|\([a-h0-9]{1,2}\)|[ivx]{1,4}[.)])\s/.test(li.x);
        if (lvl > depth) { html += '<ul>'; depth = lvl; } else if (lvl < depth) { html += '</li></ul>'; depth = lvl; } else if (open) html += '</li>';
        const text = li.lead ? `<strong>${inline(li.x, ctx)}</strong>` : inline(li.x, ctx);
        html += `<li${enumerated ? ' class="en"' : ''}><span data-field="${li.field}">${text}</span>`;
        open = true;
        i++;
      }
      if (depth) html += '</li></ul>';
      html += '</li></ul>';
      out += html;
      continue;
    }
    switch (b.t) {
      case 'p':
        out += b.lead ? `<p class="lead-in" data-field="${b.field}"><strong>${inline(b.x, ctx)}</strong></p>` : `<p data-field="${b.field}">${inline(b.x, ctx)}</p>`;
        break;
      case 'h3':
        out += `<h3 data-field="${b.field}">${inline(b.x, ctx)}</h3>`;
        break;
      case 'h4':
        out += `<h4 data-field="${b.field}">${inline(b.x, ctx)}</h4>`;
        break;
      case 'quote':
        out += `<blockquote><p data-field="${b.field}">${inline(b.x, ctx)}</p>${b.cite ? `<cite>${inline(b.cite, ctx)}</cite>` : ''}</blockquote>`;
        break;
      case 'fig': {
        const kind = b.kind === 'table' ? 'Table' : 'Figure';
        const cap = b.x ? inline(b.x.replace(/^(figure|fig\.|table|chart)\s*\d*[a-z]?\s*[:.\-–—]?\s*/i, ''), ctx) : '';
        const label = b.x ? (b.x.match(/^(figure|fig\.|table|chart|image|photo|map|graph|diagram)\s*\d+[a-z]?/i)?.[0] || kind) : kind;
        out += `<figure class="ph"><span class="ph-icon">${kind === 'Table' ? ICON.table : ICON.figure}</span><figcaption><span class="ph-k">${esc(label.replace(/^fig\./i, 'Figure'))} · page ${b.pg} of the original</span>${cap ? `<span class="ph-c">${cap}</span>` : ''}</figcaption><a class="ph-a" href="${ctx.pdf}#page=${b.pg}" target="_blank" rel="noopener">View${ICON.out}</a></figure>`;
        break;
      }
      case 'table':
        out += `<div class="tbl" role="region" tabindex="0" aria-label="Report table"><table>${b.rows.map((r, k) => `<tr>${r.map((c) => (k ? `<td>${inline(c, ctx)}</td>` : `<th>${inline(c, ctx)}</th>`)).join('')}</tr>`).join('')}</table></div>`;
        break;
    }
    i++;
  }
  return out;
}

function brief(s) {
  const problem = firstParagraph(s, ['problem', 'intro']) || plain(s.summary || '');
  const future = firstParagraph(s, ['preferred']);
  const approach = plain(s.summary || '') || firstParagraph(s, ['strategy']);
  const credit = `Building on “${s.title}”, a Global Solutions Lab report by ${authorsText(s.authors, 3)}. `;
  const answers = { problem: credit + clip(problem, 900) };
  if (future) answers.future = clip(future, 900);
  if (approach) answers.approach = clip(approach, 900);
  return { title: s.title, answers };
}

function readerPage(s, all, S, assets) {
  const a = AREAS[s.area];
  const ctx = { notes: new Set(s.notes.map((n) => n.n)), refs: {}, pdf: s.pdf };
  const present = new Set(s.sections.map((x) => x.kind));
  const firstOf = (kind) => s.sections.find((x) => x.kind === kind);
  const method = METHOD.map((m, k) => {
    const sec = firstOf(m.kind);
    return sec
      ? `<li class="on"><a href="#${sec.id}"><b>${k + 1}</b><span>${m.label}</span></a></li>`
      : `<li><span class="off"><b>${k + 1}</b><span>${m.label}</span></span></li>`;
  }).join('');
  const methodCount = METHOD.filter((m) => present.has(m.kind)).length;

  const toc = s.sections.filter((x) => x.h).map((x) => `<li><a href="#${x.id}">${esc(plain(x.h))}</a></li>`).join('');
  const tocCount = s.sections.filter((x) => x.h).length + (s.summary ? 1 : 0) + (s.notes.length ? 1 : 0);
  const summaryHtml = s.summary ? s.summary.split(/\n\n+/).map(p=>`<p>${inline(p, ctx)}</p>`).join('') : '';
  const sectionsHtml = s.sections.map((x, k) => {
    const body = blocksHtml(x.blocks, ctx);
    if (!x.h) return `<section class="sec" id="${x.id}">${body}</section>`;
    return `<section class="sec" id="${x.id}" data-kind="${x.kind}"><h2><a class="anchor" href="#${x.id}" aria-hidden="true" tabindex="-1">#</a><span data-field="heading${k}">${inline(x.h, ctx)}</span></h2>${body}</section>`;
  }).join('\n');

  const notes = s.notes.length
    ? `<section class="notes" id="notes" aria-labelledby="notes-h"><h2 id="notes-h">Notes</h2><ol>${s.notes.map((n) => `<li id="note-${n.n}" value="${n.n}"><span data-field="note${n.n}">${inline(n.x)}</span>${ctx.refs[n.n] ? ` <a class="back-ref" href="#ref-${n.n}-1" aria-label="Back to the text">↩</a>` : ''}</li>`).join('')}</ol></section>`
    : '';
  const refs = s.refs && s.refs.length
    ? `<section class="notes" aria-labelledby="refs-h"><h2 id="refs-h">References</h2><ul>${s.refs.map((r,i) => `<li data-field="reference${i}">${inline(r)}</li>`).join('')}</ul></section>`
    : '';

  const sameArea = all.filter((o) => o.area === s.area && o.id !== s.id);
  const score = (o) => (o.area === s.area ? 3 : 0) + o.sdgs.filter((g) => s.sdgs.includes(g)).length + (o.areas.includes(s.area) || s.areas.includes(o.area) ? 1 : 0);
  const related = all.filter((o) => o.id !== s.id).map((o) => [score(o), o]).sort((x, y) => y[0] - x[0] || x[1].title.localeCompare(y[1].title)).slice(0, 3).map(([, o]) => o);
  const ring = all.filter((o) => o.area === s.area);
  const pos = ring.findIndex((o) => o.id === s.id);
  const next = ring.length > 1 ? ring[(pos + 1) % ring.length] : null;

  const authorsHtml = s.authors.length
    ? s.authors.map((x) => `<span class="au"><a href="/report-author?name=${encodeURIComponent(x.name)}">${esc(x.name)}</a>${x.from ? ` <span class="from">(${esc(x.from)})</span>` : ''}</span>`).join('')
    : '<span class="au">Global Solutions Lab</span>';
  const many = s.authors.length > 6;
  const citeAuthors = authorsText(s.authors) || 'Global Solutions Lab';
  const citation = `${citeAuthors}. “${s.title}${s.subtitle ? `: ${s.subtitle}` : ''}.” Global Solutions Lab, Solutions Library. ${SITE}${BASE}/${s.slug}/`;
  const description = dek(s, 158);

  return `${head({
    title: `${s.title} · Solutions Library`, description, url: `${BASE}/${s.slug}/`, css: assets.css, type: 'article', image: `${SITE}%S%/${s.artwork.image}`,
    fonts: ['instrument-serif-400', 'source-serif-400', 'dm-sans-400'],
    jsonld: {
      '@context': 'https://schema.org', '@type': 'Article', headline: s.title, alternativeHeadline: s.subtitle || undefined, description,
      author: s.authors.map((x) => ({ '@type': 'Person', name: x.name })), publisher: { '@type': 'Organization', name: 'Global Solutions Lab', url: SITE },
      url: `${SITE}${BASE}/${s.slug}/`, image: `${SITE}%S%/${s.artwork.image}`, wordCount: s.words, about: [s.area, ...s.sdgs.map((n) => `SDG ${n}: ${SDGS[n][0]}`)], inLanguage: 'en',
    },
  })}
<body class="read" style="--area:var(--${a.hue})">
<a class="skip" href="#text">Skip to the text</a>
<div class="progress" aria-hidden="true"><i id="progress"></i></div>
${bar({ back: true })}
<article class="doc" data-id="${s.id}" data-version="${s.edition.version}">
  <header class="doc-h">
    <p class="crumbs"><a href="${BASE}/?area=${areaSlug(s.area)}" class="area"><i aria-hidden="true"></i>${esc(s.area)}</a>${s.areas.map((x) => `<a href="${BASE}/?area=${areaSlug(x)}" class="area also" style="--area:var(--${AREAS[x].hue})"><i aria-hidden="true"></i>${esc(x)}</a>`).join('')}<span class="kind">Global Solutions Lab · Historical Collection</span></p>
    <h1 data-field="title">${esc(s.title)}</h1>
    ${s.subtitle ? `<p class="subtitle" data-field="subtitle">${esc(s.subtitle)}</p>` : ''}
    <div class="byline${many ? ' many' : ''}" id="byline"><span class="by-l">By</span>${authorsHtml}${many ? `<button class="more" type="button" id="more-authors">Show all ${s.authors.length}</button>` : ''}</div>
    ${s.credit ? `<p class="credit" data-field="credit">${esc(s.credit)}</p>` : ''}
    <p class="edition-tools"><a href="/publication/a${s.id}">Suggest a correction</a></p>
    <p class="meta"><span>${s.minutes} min read</span><a href="${s.pdf}" target="_blank" rel="noopener">${s.pages}-page original (PDF)${ICON.out}</a><button class="gsl-share-text" type="button" aria-haspopup="dialog" data-share>${shareIcon}Share</button></p>
    ${s.sdgs.length ? `<ul class="goals" aria-label="Sustainable Development Goals">${s.sdgs.map((n) => `<li><a href="${BASE}/?sdg=${n}" style="--sdg:${SDGS[n][1]}"><b>${n}</b><span>${esc(SDGS[n][0])}</span></a></li>`).join('')}</ul>` : ''}
  </header>

  <figure class="doc-cover"><img src="%S%/${s.artwork.image}" width="960" height="640" alt="${esc(s.artwork.alt)}" decoding="async" fetchpriority="high"><figcaption>Illustration inspired by this solution’s proposal.</figcaption></figure>

  <nav class="method${methodCount < 2 ? ' sparse' : ''}" aria-label="How this solution is built"><p class="method-l">The design science path</p><ol>${method}</ol></nav>

  <div class="doc-body">
    <aside class="toc${tocCount < 2 ? ' is-empty' : ''}" aria-label="Contents">
      <div class="toc-in">
        <p class="toc-l">Contents</p>
        <ol id="toc">${s.summary ? '<li><a href="#in-brief">In brief</a></li>' : ''}${toc}${s.notes.length ? '<li><a href="#notes">Notes</a></li>' : ''}${refs ? '<li><a href="#refs-h">References</a></li>' : ''}</ol>
        <a class="toc-build" href="#build">Build on this ${ICON.arrow}</a>
      </div>
    </aside>
    <div class="text" id="text">
      ${s.epigraph ? `<blockquote class="epigraph"><p>${inline(s.epigraph.x)}</p>${s.epigraph.cite ? `<cite>${esc(s.epigraph.cite)}</cite>` : ''}</blockquote>` : ''}
      ${s.summary ? `<section class="brief" id="in-brief" aria-labelledby="brief-h"><h2 id="brief-h" class="brief-l">In brief</h2><div data-field="summary">${summaryHtml}</div></section>` : ''}
      ${sectionsHtml}

      ${notes}${refs}
      <section class="build" id="build" aria-labelledby="build-h">
        <p class="eyebrow">Your turn</p>
        <h2 id="build-h">Build on this solution.</h2>
        <p>Open the Global Solutions Lab solution builder with this report’s problem, preferred state and strategy as a starting point. Every answer is yours to change. It’s free, and you don’t need an account to begin.</p>
        <p class="build-a"><a class="btn primary" id="build-btn" href="/start-a-solution">Start building ${ICON.arrow}</a><a class="btn" href="${s.pdf}" target="_blank" rel="noopener">Original PDF ${ICON.out}</a><button class="btn" type="button" id="cite-btn" data-cite="${esc(citation)}">Copy citation</button><button class="btn" type="button" aria-haspopup="dialog" data-share>Share</button></p>
        <p class="toast" id="toast" role="status" aria-live="polite"></p>
      </section>
      <p class="provenance">This text was converted from the original report so it can be read here. The words are the authors’; figures and tables are in the <a href="${s.pdf}" target="_blank" rel="noopener">original PDF</a>.</p>
    </div>
  </div>
</article>

<section class="related" aria-labelledby="related-h">
  <div class="related-in">
    <div class="related-top"><h2 id="related-h">Keep reading</h2>${next ? `<a class="next" href="${BASE}/${next.slug}/">Next in ${esc(s.area)}: <span>${esc(next.title)}</span>${ICON.arrow}</a>` : ''}</div>
    <div class="grid">${related.map((o) => card(o)).join('\n')}</div>
    <p class="all"><a class="btn" href="${BASE}/?area=${areaSlug(s.area)}">All ${sameArea.length + 1} in ${esc(s.area)}</a><a class="btn" href="${BASE}/">The whole library</a></p>
  </div>
</section>
${foot()}
<div class="popover" id="pop" role="dialog" aria-modal="false" hidden><p id="pop-text"></p></div>
<button class="toc-fab${tocCount < 2 ? ' is-empty' : ''}" id="toc-fab" type="button" aria-controls="toc-sheet" aria-expanded="false">${ICON.list}<span>Contents</span></button>
<div class="sheet" id="toc-sheet" hidden><div class="sheet-in"><p class="toc-l">Contents</p><ol>${s.summary ? '<li><a href="#in-brief">In brief</a></li>' : ''}${toc}${s.notes.length ? '<li><a href="#notes">Notes</a></li>' : ''}<li><a href="#build">Build on this solution</a></li></ol></div></div>
<script type="application/json" id="brief">${JSON.stringify(brief(s)).replace(/</g, '\\u003c')}</script>
<script type="module" src="${assets.reader}"></script>
</body>
</html>`;
}

// ---------------------------------------------------------------- Project Drawdown, in brief
// A reading guide to the Drawdown Explorer: every solution in a few lines of our own,
// with Drawdown's verdict and figures, linked to its full assessment on drawdown.org.
const DD_SLUG = 'drawdown';
const DD_URL = `${BASE}/${DD_SLUG}/`;
const DD_VERDICTS = {
  highly: { label: 'Highly recommended', short: 'Highly rec.', tier: 'Highly recommended', hue: 'v-highly', means: 'Meets all of Drawdown’s tests for a global climate solution: it works, it is ready, and it can avoid or remove at least 0.1 gigatons of CO₂-equivalent a year.' },
  worthwhile: { label: 'Worthwhile', short: 'Worthwhile', tier: 'Worthwhile', hue: 'v-worth', means: 'Helps, and is worth doing, but cannot reach the scale of a major global solution on its own.' },
  watch: { label: 'Keep watching', short: 'Watching', tier: 'Keep watching', hue: 'v-watch', means: 'Promising, but not yet proven, affordable or available enough to deploy widely.' },
  against: { label: 'Not recommended', short: 'Not rec.', tier: 'Drawdown advises against', hue: 'v-against', means: 'Not a credible climate solution, because the science does not hold up or the risks are too high.' },
};
const DD_SPEED = { emergency: 'Emergency brake', gradual: 'Gradual', delayed: 'Delayed' };
// The library's areas that a Drawdown chapter speaks to; the chapter link sits at the foot of that area.
const DD_AREA_CHAPTER = { Climate: '', Energy: 'energy', Shelter: 'buildings', Transportation: 'transport', Food: 'food', Environment: 'nature' };
const DD_CHAPTER_HUE = { energy: 'energy', buildings: 'rights', transport: 'transport', industry: 'economy', food: 'food', nature: 'environment', removal: 'water' };

export function loadDrawdown() {
  const dd = JSON.parse(readFileSync(at('data/drawdown.json'), 'utf8'));
  const ids = new Set(dd.chapters.map((c) => c.id));
  const seen = new Set();
  for (const s of dd.solutions) {
    if (!ids.has(s.chapter) || !DD_VERDICTS[s.verdict] || !s.note || !/^[a-z0-9-]+$/.test(s.slug) || seen.has(s.slug)) throw new Error(`Bad Drawdown entry: ${s.slug}`);
    seen.add(s.slug);
    s.url = dd.source.base + s.slug;
    s.anchor = `dd-${s.slug}`;
  }
  for (const s of dd.soon) if (!ids.has(s.chapter)) throw new Error(`Bad Drawdown chapter for ${s.name}`);
  const order = Object.keys(DD_VERDICTS);
  const peak = (s) => Math.max(0, ...s.variants.map((v) => (v.ghg ? v.ghg[1] : 0)));
  for (const c of dd.chapters) {
    c.items = dd.solutions.filter((s) => s.chapter === c.id).sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict) || peak(b) - peak(a) || a.name.localeCompare(b.name));
    c.soon = dd.soon.filter((s) => s.chapter === c.id);
    c.hue = DD_CHAPTER_HUE[c.id];
  }
  dd.count = (v) => dd.solutions.filter((s) => s.verdict === v).length;
  dd.max = Math.max(...dd.solutions.map(peak));
  return dd;
}

const ddNum = (n) => (n >= 10 ? n.toFixed(1).replace(/\.0$/, '') : n.toFixed(2).replace(/0$/, '').replace(/\.0$/, ''));
function ddRange(g) {
  if (!g) return '';
  const [lo, hi] = g;
  if (hi < 0.005) return 'under 0.01';
  return lo === hi ? ddNum(hi) : `${ddNum(lo)}–${ddNum(hi)}`;
}
function ddBar(g, max) {
  if (!g || g[1] < 0.005) return '';
  const l = (g[0] / max) * 100;
  const w = Math.max(((g[1] - g[0]) / max) * 100, 0.8);
  return `<span class="dd-bar" aria-hidden="true"><i style="left:${l.toFixed(2)}%;width:${w.toFixed(2)}%"></i></span>`;
}
function ddCost(c) {
  if (c == null) return '';
  if (c < 0) return 'Saves money';
  if (c < 1) return 'Under $1 a tonne';
  return `About $${c >= 100 ? Math.round(c / 10) * 10 : Math.round(c)} a tonne`;
}
const ddPill = (v) => `<span class="dd-v" style="--v:var(--${DD_VERDICTS[v].hue})"><i aria-hidden="true"></i>${DD_VERDICTS[v].label}</span>`;

function ddEntry(s, max) {
  const one = s.variants.length === 1 ? s.variants[0] : null;
  const figs = [];
  if (one) {
    if (one.ghg) figs.push(`<span class="dd-ghg"><b>${ddRange(one.ghg)}</b> Gt CO₂-eq a year</span>`);
    if (one.speed) figs.push(`<span>${DD_SPEED[one.speed]}</span>`);
    const cost = ddCost(one.cost);
    if (cost) figs.push(`<span>${cost}</span>`);
  } else {
    const speeds = [...new Set(s.variants.map((v) => v.speed).filter(Boolean))];
    if (speeds.length === 1) figs.push(`<span>${DD_SPEED[speeds[0]]}</span>`);
    const costs = s.variants.map((v) => v.cost);
    if (costs.every((c) => c != null && c < 0)) figs.push('<span>Saves money</span>');
  }
  const variants = one ? '' : `<ul class="dd-var" aria-label="Drawdown’s figures for each part">${s.variants.map((v) => `<li><span class="dd-var-l">${esc(v.label)}</span>${ddBar(v.ghg, max) || '<span class="dd-bar is-empty" aria-hidden="true"></span>'}<span class="dd-var-n">${v.ghg ? `${ddRange(v.ghg)} Gt` : '—'}${v.verdict !== s.verdict ? ` · ${esc(DD_VERDICTS[v.verdict].label.toLowerCase())}` : ''}</span></li>`).join('')}</ul>`;
  const find = fold([s.name, ...s.variants.map((v) => v.label), s.note].join(' '));
  return `<article class="dd-s" id="${s.anchor}" data-v="${s.verdict}" data-f="${esc(find)}">
<button type="button" class="gsl-share-text dd-share" aria-label="Share ${esc(s.name)}" title="Share" aria-haspopup="dialog" data-share>${shareIcon}</button>
<h3><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}${ICON.out}</a></h3>
<p class="dd-fig">${ddPill(s.verdict)}${figs.join('')}</p>
${one ? ddBar(one.ghg, max) : ''}
<p class="dd-note">${esc(s.note)}</p>
${variants}
</article>`;
}

function ddSpectrum(dd, { buttons = false } = {}) {
  const total = dd.solutions.length;
  return `<div class="dd-spectrum" role="${buttons ? 'group' : 'img'}" aria-label="${buttons ? 'Show solutions by Drawdown’s verdict' : Object.keys(DD_VERDICTS).map((v) => `${dd.count(v)} ${DD_VERDICTS[v].label.toLowerCase()}`).join(', ')}">${Object.keys(DD_VERDICTS).map((v) => {
    const n = dd.count(v);
    const inner = `<span class="dd-seg-n">${n}</span><span class="dd-seg-l">${DD_VERDICTS[v].label}</span><span class="dd-seg-s" aria-hidden="true">${DD_VERDICTS[v].short}</span>`;
    const style = `--v:var(--${DD_VERDICTS[v].hue});flex:${n} 1 0`;
    return buttons
      ? `<button class="dd-seg" type="button" data-filter="${v}" data-label="${DD_VERDICTS[v].label.toLowerCase()}" aria-pressed="false" aria-label="${n} ${DD_VERDICTS[v].label.toLowerCase()}" style="${style}" title="Show only ${DD_VERDICTS[v].label.toLowerCase()} (${n} of ${total})">${inner}</button>`
      : `<span class="dd-seg" style="${style}">${inner}</span>`;
  }).join('')}</div>`;
}

function drawdownPage(dd, S, assets) {
  const total = dd.solutions.length;
  const words = [...dd.solutions.map((s) => s.note), ...dd.chapters.map((c) => c.intro)].join(' ').split(/\s+/).length + 400;
  const minutes = Math.round(words / 230);
  const read = new Date(`${dd.source.read}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const tocItems = [['how', 'How to read this guide'], ...dd.chapters.map((c) => [c.id, c.title]), ['credits', 'About this guide']];
  const toc = tocItems.map(([id, t]) => `<li><a href="#${id}">${esc(t)}</a></li>`).join('');

  const chapters = dd.chapters.map((c) => {
    const tiers = Object.keys(DD_VERDICTS).map((v) => {
      const items = c.items.filter((s) => s.verdict === v);
      if (!items.length) return '';
      return `<div class="dd-tier" data-v="${v}"><h4 class="dd-tier-h" style="--v:var(--${DD_VERDICTS[v].hue})"><i aria-hidden="true"></i>${DD_VERDICTS[v].tier} <span class="dd-tier-n">${items.length}</span></h4>${items.map((s) => ddEntry(s, dd.max)).join('\n')}</div>`;
    }).join('\n');
    const counts = Object.keys(DD_VERDICTS).map((v) => [v, c.items.filter((s) => s.verdict === v).length]).filter(([, n]) => n).map(([v, n]) => `${n} ${DD_VERDICTS[v].label.toLowerCase()}`).join(' · ');
    const soon = c.soon.length ? `<p class="dd-soon"><b>Still being assessed.</b> Drawdown is preparing ${c.soon.length === 1 ? 'one more solution' : `${c.soon.length} more solutions`} for this chapter: ${c.soon.map((x) => esc(x.name)).join(', ')}.</p>` : '';
    const revision = dd.revision && dd.revision.chapter === c.id ? `<p class="dd-soon"><b>Under revision.</b> ${esc(dd.revision.note)}</p>` : '';
    return `<section class="sec dd-ch" id="${c.id}" data-kind="dd" style="--area:var(--${c.hue})">
<h2><a class="anchor" href="#${c.id}" aria-hidden="true" tabindex="-1">#</a>${esc(c.title)}</h2>
<p class="dd-count">${c.items.length} solutions · ${counts}</p>
<p>${esc(c.intro)}</p>
${tiers}
${soon}${revision}
</section>`;
  }).join('\n');

  const description = `A plain-language guide to all ${total} climate solutions Project Drawdown has assessed in its Drawdown Explorer, with Drawdown’s verdicts and figures and a link to each full assessment.`;
  return `${head({
    title: 'Project Drawdown, in brief · Solutions Library', description, url: DD_URL, css: assets.css, type: 'article', image: `${SITE}%S%/images/climate.jpg`,
    fonts: ['instrument-serif-400', 'source-serif-400', 'dm-sans-400'],
    jsonld: {
      '@context': 'https://schema.org', '@type': 'Article', headline: 'Project Drawdown, in brief', description, url: `${SITE}${DD_URL}`, inLanguage: 'en',
      author: { '@type': 'Organization', name: 'Global Solutions Lab', url: SITE }, publisher: { '@type': 'Organization', name: 'Global Solutions Lab', url: SITE },
      isBasedOn: { '@type': 'WebPage', name: 'Drawdown Explorer', url: dd.source.url, publisher: { '@type': 'Organization', name: 'Project Drawdown' } },
    },
  })}
<body class="read guide" style="--area:var(--climate)">
<a class="skip" href="#text">Skip to the guide</a>
<div class="progress" aria-hidden="true"><i id="progress"></i></div>
${bar({ back: true })}
<article class="doc">
  <header class="doc-h">
    <p class="crumbs"><a href="${BASE}/#beyond" class="area"><i aria-hidden="true"></i>Beyond our library</a><span class="kind">A reading guide</span></p>
    <h1>Project Drawdown, in brief</h1>
    <p class="subtitle">Every climate solution in the Drawdown Explorer, in a few plain lines, with a link to the full assessment.</p>
    <p class="meta"><span>${total} solutions</span><span>${dd.chapters.length} chapters</span><span>${minutes} min read</span><a href="${esc(dd.source.url)}" target="_blank" rel="noopener">Open the Drawdown Explorer${ICON.out}</a></p>
  </header>

  <figure class="doc-cover"><img src="%S%/images/climate.jpg" width="960" height="640" alt="" decoding="async" fetchpriority="high"><figcaption>Illustration from the Solutions Library’s climate collection.</figcaption></figure>

  <div class="doc-body">
    <aside class="toc" aria-label="Contents">
      <div class="toc-in">
        <p class="toc-l">Contents</p>
        <ol id="toc">${toc}</ol>
        <a class="toc-build" href="${esc(dd.source.url)}" target="_blank" rel="noopener">Drawdown Explorer ${ICON.out}</a>
      </div>
    </aside>
    <div class="text" id="text">
      <section class="brief" id="how" aria-labelledby="how-h">
        <h2 id="how-h" class="brief-l">How to read this guide</h2>
        <p><a href="https://drawdown.org" target="_blank" rel="noopener">Project Drawdown</a> is a nonprofit that weighs climate solutions against the evidence. Its Drawdown Explorer gives each one a verdict, an estimate of how much warming it could prevent, and a long, sourced assessment. This guide walks through all ${total} solutions it has assessed so far, chapter by chapter, so you can see the whole field in one sitting and follow the ones that matter to your strategy.</p>
        <dl class="dd-key">${Object.entries(DD_VERDICTS).map(([v, d]) => `<div><dt>${ddPill(v)}</dt><dd>${esc(d.means)}</dd></div>`).join('')}</dl>
        <p class="dd-small"><b>Gt CO₂-eq a year</b> is the range of emissions a solution could avoid or remove each year, in billions of tonnes of CO₂-equivalent, if adopted widely. For scale, humanity now emits a little under 60 a year. The thin bar under it uses the same scale for every solution. <b>Speed</b> says when the effect arrives: an <i>emergency brake</i> cuts fast-acting gases such as methane now, <i>gradual</i> builds as adoption spreads, <i>delayed</i> takes years to pay off, as with growing forests. <b>Saves money</b> means Drawdown estimates the solution saves more than it costs for every tonne it avoids.</p>
      </section>

      <div class="dd-tools" id="dd-tools">
        ${ddSpectrum(dd, { buttons: true })}
        <form class="dd-find" role="search" id="dd-find">
          <label class="sr" for="dd-q">Find a solution in this guide</label>
          ${ICON.search}
          <input id="dd-q" type="search" autocomplete="off" spellcheck="false" placeholder="Find a solution — try “methane” or “rice”" enterkeyhint="search">
          <button class="clear" type="button" id="dd-clear" hidden>Clear</button>
        </form>
        <p class="dd-status" id="dd-status" aria-live="polite" hidden></p>
      </div>

${chapters}
      <p class="dd-none" id="dd-none" hidden>Nothing in the guide matches. Try a broader word, or <a href="${DD_URL}">show every solution</a>.</p>

      <section class="sec dd-credits" id="credits" aria-labelledby="credits-h">
        <h2 id="credits-h">About this guide</h2>
        <p>The verdicts, figures and solution names come from Project Drawdown’s <a href="${esc(dd.source.url)}" target="_blank" rel="noopener">Drawdown Explorer</a>, read in ${read}. The summaries and chapters are the Global Solutions Lab’s own, written to help you find your way in; they are no substitute for Drawdown’s assessments, which explain the methods, the uncertainties and the sources. Drawdown updates the Explorer as evidence changes, so check a solution’s page before you rely on a number.</p>
        <p>Ready to use one of these in a strategy of your own? <a href="/start-a-solution">Start a solution</a> in the Global Solutions Lab builder, or see how Lab teams have done it in the <a href="${BASE}/">Solutions Library</a>.</p>
      </section>
    </div>
  </div>
</article>
${foot()}
<button class="toc-fab" id="toc-fab" type="button" aria-controls="toc-sheet" aria-expanded="false">${ICON.list}<span>Contents</span></button>
<div class="sheet" id="toc-sheet" hidden><div class="sheet-in"><p class="toc-l">Contents</p><ol>${toc}</ol></div></div>
<script type="module" src="${assets.guide}"></script>
</body>
</html>`;
}

// ---------------------------------------------------------------- Engineering for Change, in brief
// A reading guide to the E4C Solutions Library: one page per sector, every product in a line
// of our own, with E4C's facts and a link to its full product report on engineeringforchange.org.
const E4C_SLUG = 'e4c';
const E4C_URL = `${BASE}/${E4C_SLUG}/`;
const e4cSectorUrl = (id) => `${BASE}/${E4C_SLUG}-${id}/`;
const E4C_FLAGS = { O: 'Open source', X: 'Discontinued', S: 'Data coming soon', T: 'Third-party tested', P: 'Philanthropic distribution' };
// Library areas that an E4C sector speaks to, and the chapter to open at.
const E4C_AREA = { Water: [['water'], ['sanitation']], Energy: [['energy']], Food: [['agriculture']], Health: [['health']], Shelter: [['habitat']], Transportation: [['transport']], Education: [['ict', 'Learning']], Governance: [['ict', 'Civic tech']] };
const chapterId = (name) => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function loadE4C() {
  const meta = JSON.parse(readFileSync(at('data/e4c/e4c.json'), 'utf8'));
  const seen = new Set();
  for (const sec of meta.sectors) {
    const rows = readFileSync(at('data/e4c', `${sec.id}.txt`), 'utf8').split('\n').filter((l) => l.trim());
    sec.items = rows.map((line, k) => {
      const f = line.split('|');
      if (f.length !== 9) throw new Error(`E4C ${sec.id}.txt line ${k + 1} has ${f.length} fields.`);
      const [slug, name, path, maker, price, regions, sdgs, flags, note] = f.map((x) => x.trim());
      const [chapter, category] = path.split('>');
      if (!slug || !name || !note || !category || !(chapter in sec.chapters)) throw new Error(`E4C ${sec.id}.txt line ${k + 1} is incomplete (${slug}).`);
      if (seen.has(slug)) throw new Error(`E4C product listed twice: ${slug}`);
      seen.add(slug);
      return {
        slug, name, chapter, category, maker, price, regions, note, flags: [...flags].filter((c) => E4C_FLAGS[c]),
        sdgs: sdgs ? sdgs.split(',').map(Number).filter((n) => SDGS[n]) : [],
        url: meta.source.base + slug + '/', anchor: `e4c-${slug.replace(/[^a-z0-9-]/gi, '')}`, sector: sec.id,
      };
    });
    sec.url = e4cSectorUrl(sec.id);
    sec.chapterList = Object.keys(sec.chapters).map((name) => {
      const items = sec.items.filter((p) => p.chapter === name);
      const cats = [...new Set(items.map((p) => p.category))].map((c) => ({ name: c, items: items.filter((p) => p.category === c).sort((a, b) => Number(a.flags.includes('X')) - Number(b.flags.includes('X')) || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })) }));
      cats.sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name));
      return { name, id: chapterId(name), intro: sec.chapters[name], items, cats };
    }).filter((c) => c.items.length);
  }
  meta.total = meta.sectors.reduce((n, s) => n + s.items.length, 0);
  meta.all = meta.sectors.flatMap((s) => s.items);
  return meta;
}

const e4cCount = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

function e4cEntry(p) {
  const tokens = [p.flags.includes('X') ? 'gone' : 'avail', ...(p.flags.includes('O') ? ['open'] : []), ...(p.flags.includes('T') ? ['tested'] : [])];
  const facts = [p.maker && `<span>${esc(p.maker)}</span>`, p.price && `<span class="e4c-price">${esc(p.price)}</span>`, p.regions && `<span>${esc(p.regions)}</span>`].filter(Boolean);
  const pills = p.flags.map((c) => `<span class="e4c-flag" data-flag="${c}">${E4C_FLAGS[c]}</span>`).join('');
  const find = fold([p.name, p.maker, p.category, p.note, p.regions].join(' '));
  return `<article class="dd-s e4c-s${p.flags.includes('X') ? ' is-gone' : ''}" id="${p.anchor}" data-v="${tokens.join(' ')}" data-f="${esc(find)}">
<h3><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}${ICON.out}</a></h3>
<p class="dd-note">${esc(p.note)}</p>
<p class="dd-fig">${facts.join('')}${pills}${p.sdgs.length ? `<span class="sdgs" aria-label="SDGs ${p.sdgs.join(', ')}">${sdgChips(p.sdgs)}</span>` : ''}</p>
</article>`;
}

function e4cBar(meta) {
  return `<div class="e4c-bar" role="img" aria-label="${meta.sectors.map((s) => `${s.items.length} ${s.name.toLowerCase()}`).join(', ')}">${meta.sectors.map((s) => `<span style="--area:var(--${s.hue});flex:${s.items.length} 1 0"><b>${s.items.length}</b><small>${esc(s.name)}</small></span>`).join('')}</div>`;
}

function e4cHead(meta, { title, description, url, image }) {
  return head({
    title, description, url, css: meta.assets.css, type: 'article', image: `${SITE}%S%/images/${image}.jpg`,
    fonts: ['instrument-serif-400', 'source-serif-400', 'dm-sans-400'],
    jsonld: {
      '@context': 'https://schema.org', '@type': 'Article', headline: title.split(' · ')[0], description, url: `${SITE}${url}`, inLanguage: 'en',
      author: { '@type': 'Organization', name: 'Global Solutions Lab', url: SITE }, publisher: { '@type': 'Organization', name: 'Global Solutions Lab', url: SITE },
      isBasedOn: { '@type': 'WebPage', name: 'E4C Solutions Library', url: meta.source.url, publisher: { '@type': 'Organization', name: 'Engineering for Change' } },
    },
  });
}

const E4C_KEY = `<dl class="dd-key e4c-key"><div><dt><span class="e4c-flag" data-flag="O">Open source</span></dt><dd>The design is published for anyone to build or adapt.</dd></div><div><dt><span class="e4c-flag" data-flag="X">Discontinued</span></dt><dd>No longer made or sold. Kept because the design and the lessons are still useful; listed last in each group.</dd></div><div><dt><span class="e4c-flag" data-flag="S">Data coming soon</span></dt><dd>E4C is still completing the report.</dd></div></dl>`;

function e4cCredits(meta, read) {
  return `<section class="sec dd-credits" id="credits" aria-labelledby="credits-h">
        <h2 id="credits-h">About this guide</h2>
        <p>Product names, makers, prices, regions, SDGs and status come from the <a href="${esc(meta.source.url)}" target="_blank" rel="noopener">E4C Solutions Library</a>, read in ${read}. Prices are E4C’s suggested retail prices in US dollars and change often. The one-line summaries and introductions are the Global Solutions Lab’s own, written to help you find your way in. E4C’s product reports go much further, into specifications, manufacturing, standards and field use, so open a report before you choose a technology.</p>
        <p>Ready to use one of these in a strategy of your own? <a href="/start-a-solution">Start a solution</a> in the Global Solutions Lab builder, or see how Lab teams have done it in the <a href="${BASE}/">Solutions Library</a>.</p>
      </section>`;
}

function e4cHubPage(meta, S, assets) {
  const read = new Date(`${meta.source.read}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const open = meta.all.filter((p) => p.flags.includes('O')).length;
  const gone = meta.all.filter((p) => p.flags.includes('X')).length;
  const cards = meta.sectors.map((s) => `<a class="e4c-card" href="${s.url}" style="--area:var(--${s.hue})">
  <span class="e4c-card-top"><span class="area"><i aria-hidden="true"></i>${esc(s.name)}</span><span class="min">${e4cCount(s.items.length, 'product', 'products')}</span></span>
  <strong>${esc(s.name)}</strong>
  <span class="e4c-card-dek">${esc(s.dek)}</span>
  <span class="e4c-card-ch">${s.chapterList.map((c) => `<span>${esc(c.name)} <b>${c.items.length}</b></span>`).join('')}</span>
  <span class="dd-feature-go">Read the ${esc(s.name.toLowerCase())} guide ${ICON.arrow}</span>
</a>`).join('\n');
  const description = `A plain-language guide to all ${meta.total.toLocaleString('en-US')} technologies in the Engineering for Change Solutions Library, by sector, each summarised in a line and linked to its full product report.`;
  meta.assets = assets;
  return `${e4cHead(meta, { title: 'Engineering for Change, in brief · Solutions Library', description, url: E4C_URL, image: 'energy' })}
<body class="read guide e4c" style="--area:var(--water)">
<a class="skip" href="#text">Skip to the guide</a>
<div class="progress" aria-hidden="true"><i id="progress"></i></div>
${bar({ back: true })}
<article class="doc">
  <header class="doc-h">
    <p class="crumbs"><a href="${BASE}/#beyond" class="area"><i aria-hidden="true"></i>Beyond our library</a><span class="kind">A reading guide</span></p>
    <h1>Engineering for Change, in brief</h1>
    <p class="subtitle">${meta.total.toLocaleString('en-US')} technologies for people living without reliable water, power or care, each in a plain line, with a link to the full report.</p>
    <p class="meta"><span>${meta.total.toLocaleString('en-US')} products</span><span>${meta.sectors.length} sectors</span><span>${open} open source</span><a href="${esc(meta.source.url)}" target="_blank" rel="noopener">Open the E4C library${ICON.out}</a></p>
  </header>
  <figure class="doc-cover"><img src="%S%/images/energy.jpg" width="960" height="640" alt="" decoding="async" fetchpriority="high"><figcaption>Illustration from the Solutions Library’s energy collection.</figcaption></figure>
  <div class="doc-body e4c-hub">
    <div class="text" id="text">
      <section class="brief" id="how" aria-labelledby="how-h">
        <h2 id="how-h" class="brief-l">How to read this guide</h2>
        <p><a href="https://www.engineeringforchange.org" target="_blank" rel="noopener">Engineering for Change</a> (E4C) is a nonprofit knowledge platform for engineers working on sustainable development. Its Solutions Library documents more than a thousand products, from ceramic water filters and solar lanterns to infant warmers and earth-block presses, in technical reports written by specialists. This guide turns that catalogue into something you can read: one page per sector, organised into chapters, with every product described in a line and linked to its report.</p>
        <p class="dd-small">Each entry shows the maker, E4C’s suggested retail price where there is one, the regions where it is used, and the Sustainable Development Goals it serves. ${gone} products are marked discontinued.</p>
        ${E4C_KEY}
      </section>
      ${e4cBar(meta)}
      <div class="e4c-cards">${cards}</div>
      ${e4cCredits(meta, read)}
    </div>
  </div>
</article>
${foot()}
<button class="toc-fab is-empty" id="toc-fab" type="button" aria-controls="toc-sheet" aria-expanded="false">${ICON.list}<span>Contents</span></button>
<div class="sheet" id="toc-sheet" hidden><div class="sheet-in"><ol></ol></div></div>
<script type="module" src="${assets.guide}"></script>
</body>
</html>`;
}

function e4cSectorPage(meta, sec, S, assets) {
  const read = new Date(`${meta.source.read}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const n = (t) => sec.items.filter((p) => t(p)).length;
  const open = n((p) => p.flags.includes('O'));
  const gone = n((p) => p.flags.includes('X'));
  const toc = [['how', 'About this sector'], ...sec.chapterList.map((c) => [c.id, c.name]), ['credits', 'About this guide']].map(([id, t]) => `<li><a href="#${id}">${esc(t)}</a></li>`).join('');
  const nav = meta.sectors.map((s) => (s.id === sec.id ? `<span class="is-here" aria-current="page">${esc(s.name)}</span>` : `<a href="${s.url}">${esc(s.name)}</a>`)).join('');
  const chapters = sec.chapterList.map((c) => `<section class="sec dd-ch" id="${c.id}" data-kind="dd">
<h2><a class="anchor" href="#${c.id}" aria-hidden="true" tabindex="-1">#</a>${esc(c.name)}</h2>
<p class="dd-count">${e4cCount(c.items.length, 'product', 'products')}${c.cats.length > 1 ? ` in ${c.cats.length} groups` : ''}</p>
<p>${esc(c.intro)}</p>
${c.cats.map((g) => `<div class="dd-tier">${c.cats.length > 1 || g.name !== c.name ? `<h4 class="dd-tier-h" style="--v:var(--area)"><i aria-hidden="true"></i>${esc(g.name)} <span class="dd-tier-n">${g.items.length}</span></h4>` : ''}${g.items.map(e4cEntry).join('\n')}</div>`).join('\n')}
</section>`).join('\n');
  const description = `${sec.items.length} ${sec.name.toLowerCase()} technologies from the Engineering for Change Solutions Library, each summarised in a line and linked to its full product report.`;
  meta.assets = assets;
  const filters = [['', 'All', sec.items.length], ['avail', 'Still available', sec.items.length - gone], ['open', 'Open source', open], ['gone', 'Discontinued', gone]]
    .filter(([, , c], k) => k === 0 || c)
    .map(([v, l, c]) => `<button class="chip${v ? '' : ' is-on'}" type="button" data-filter="${v}" data-label="${l.toLowerCase()}" aria-pressed="${v ? 'false' : 'true'}">${l} <b>${c}</b></button>`).join('');
  return `${e4cHead(meta, { title: `${sec.name} · Engineering for Change, in brief`, description, url: sec.url, image: { water: 'water', sanitation: 'health', energy: 'energy', agriculture: 'food', health: 'health', habitat: 'shelter', transport: 'transportation', ict: 'education' }[sec.id] })}
<body class="read guide e4c" style="--area:var(--${sec.hue})">
<a class="skip" href="#text">Skip to the guide</a>
<div class="progress" aria-hidden="true"><i id="progress"></i></div>
${bar({ back: true })}
<article class="doc">
  <header class="doc-h">
    <p class="crumbs"><a href="${E4C_URL}" class="area"><i aria-hidden="true"></i>Engineering for Change, in brief</a><span class="kind">Sector ${meta.sectors.indexOf(sec) + 1} of ${meta.sectors.length}</span></p>
    <h1>${esc(sec.name)}</h1>
    <p class="subtitle">${esc(sec.dek)}</p>
    <p class="meta"><span>${e4cCount(sec.items.length, 'product', 'products')}</span><span>${sec.chapterList.length} chapters</span>${open ? `<span>${open} open source</span>` : ''}<a href="${esc(meta.source.url)}" target="_blank" rel="noopener">Open the E4C library${ICON.out}</a></p>
    <nav class="e4c-nav" aria-label="Sectors">${nav}</nav>
  </header>
  <div class="doc-body">
    <aside class="toc" aria-label="Contents">
      <div class="toc-in">
        <p class="toc-l">Contents</p>
        <ol id="toc">${toc}</ol>
        <a class="toc-build" href="${E4C_URL}">All sectors ${ICON.arrow}</a>
      </div>
    </aside>
    <div class="text" id="text">
      <section class="brief" id="how" aria-labelledby="how-h">
        <h2 id="how-h" class="brief-l">About this sector</h2>
        <p>${esc(sec.intro)}</p>
        <p class="dd-small">Every product links to its full report on Engineering for Change. Under each summary: the maker, E4C’s suggested price, where it is used, and the SDGs it serves.</p>
      </section>
      <div class="dd-tools" id="dd-tools" data-noun="product">
        <div class="e4c-filters" role="group" aria-label="Show products">${filters}</div>
        <form class="dd-find" role="search" id="dd-find">
          <label class="sr" for="dd-q">Find a product in this sector</label>
          ${ICON.search}
          <input id="dd-q" type="search" autocomplete="off" spellcheck="false" placeholder="Find a product, maker or place" enterkeyhint="search">
          <button class="clear" type="button" id="dd-clear" hidden>Clear</button>
        </form>
        <p class="dd-status" id="dd-status" aria-live="polite" hidden></p>
      </div>
${chapters}
      <p class="dd-none" id="dd-none" hidden>Nothing in this sector matches. Try a broader word, or <a href="${sec.url}">show every product</a>.</p>
      <nav class="e4c-next" aria-label="More sectors">${meta.sectors.filter((s) => s.id !== sec.id).map((s) => `<a href="${s.url}" style="--area:var(--${s.hue})"><i aria-hidden="true"></i>${esc(s.name)} <b>${s.items.length}</b></a>`).join('')}</nav>
      ${e4cCredits(meta, read)}
    </div>
  </div>
</article>
${foot()}
<button class="toc-fab" id="toc-fab" type="button" aria-controls="toc-sheet" aria-expanded="false">${ICON.list}<span>Contents</span></button>
<div class="sheet" id="toc-sheet" hidden><div class="sheet-in"><p class="toc-l">Contents</p><ol>${toc}</ol></div></div>
<script type="module" src="${assets.guide}"></script>
</body>
</html>`;
}

// ---------------------------------------------------------------- Granary of Solutions, in brief
// A reading guide to the COP30 Action Agenda's Granary of Solutions: its priority solutions and
// its banks of solutions, on one page by axis, each in our own words and linked to the source.
const GR_SLUG = 'granary';
const GR_URL = `${BASE}/${GR_SLUG}/`;
const GR_KINDS = ['D', 'C', 'G', 'N'];
// Library areas that a Granary axis speaks to.
const GR_AREA = { Energy: 'energy', Transportation: 'energy', Environment: 'nature', Climate: '', Food: 'food', Shelter: 'cities', Water: 'cities', Education: 'people', Health: 'people', Poverty: 'people', 'Human Rights': 'people', Economy: 'enablers', Governance: 'enablers' };

export function loadGranary() {
  const gr = JSON.parse(readFileSync(at('data/granary/granary.json'), 'utf8'));
  const axisOf = new Map(gr.axes.map((a) => [a.n, a]));
  const seen = new Set();
  const anchor = (prefix, name) => {
    let a = `${prefix}-${name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '')}`;
    while (seen.has(a)) a += '-2';
    seen.add(a);
    return a;
  };
  const rows = (file, n) => readFileSync(at('data/granary', file), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((line, k) => {
    const f = line.split('|').map((x) => x.trim());
    if (f.length !== n) throw new Error(`Granary ${file} line ${k + 1} has ${f.length} fields.`);
    return f;
  });
  gr.solutions = rows('solutions.txt', 6).map(([ax, ob, cases, p, name, note]) => {
    const axis = axisOf.get(Number(ax));
    if (!axis || !gr.objectives[ob] || !note || !/^[a-z0-9/-]+\/$/.test(p)) throw new Error(`Bad Granary solution: ${name}`);
    return { axis: axis.id, objective: Number(ob), cases: Number(cases) || 0, url: gr.source.base + p, name, note, anchor: anchor('gr', name) };
  });
  gr.banks = rows('banks.txt', 6).map(([ax, kind, name, org, url, note]) => {
    const axis = axisOf.get(Number(ax));
    if (!axis || !GR_KINDS.includes(kind) || !note || !/^https?:\/\//.test(url)) throw new Error(`Bad Granary bank: ${name}`);
    return { axis: axis.id, kind, name, org, url, note, anchor: anchor('grb', name) };
  });
  for (const a of gr.axes) {
    const sols = gr.solutions.filter((s) => s.axis === a.id);
    a.objectives = [...new Set(sols.map((s) => s.objective))].sort((x, y) => x - y).map((n) => ({ n, name: gr.objectives[n], items: sols.filter((s) => s.objective === n) }));
    a.solutions = sols;
    a.banks = gr.banks.filter((b) => b.axis === a.id).sort((x, y) => x.name.localeCompare(y.name, 'en', { sensitivity: 'base' }));
  }
  gr.total = gr.solutions.length + gr.banks.length;
  return gr;
}

const grCount = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function grSolution(s) {
  const find = fold([s.name, s.note].join(' '));
  return `<article class="dd-s gr-s" id="${s.anchor}" data-v="sol" data-f="${esc(find)}">
<button type="button" class="gsl-share-text dd-share" aria-label="Share ${esc(s.name)}" title="Share" aria-haspopup="dialog" data-share>${shareIcon}</button>
<h3><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}${ICON.out}</a></h3>
<p class="dd-note">${esc(s.note)}</p>
${s.cases ? `<p class="dd-fig"><span>${grCount(s.cases, 'case study', 'case studies')} on the solution’s page</span></p>` : ''}
</article>`;
}

function grBank(b, gr) {
  const find = fold([b.name, b.org, b.note].join(' '));
  return `<article class="dd-s e4c-s gr-b" id="${b.anchor}" data-v="k${b.kind}" data-f="${esc(find)}">
<h3><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.name)}${ICON.out}</a></h3>
<p class="dd-note">${esc(b.note)}</p>
<p class="dd-fig">${b.org ? `<span>${esc(b.org)}</span>` : ''}<span class="e4c-flag gr-kind" data-kind="${b.kind}">${esc(gr.kinds[b.kind])}</span></p>
</article>`;
}

function grBar(gr, { links = false } = {}) {
  const seg = (a) => {
    const inner = `<b>${a.solutions.length + a.banks.length}</b><small>${esc(a.short)}</small>`;
    const style = `--area:var(--${a.hue});flex:${a.solutions.length + a.banks.length} 1 0`;
    return links ? `<a href="#${a.id}" style="${style}">${inner}</a>` : `<span style="${style}">${inner}</span>`;
  };
  return `<div class="e4c-bar gr-bar" ${links ? 'role="navigation" aria-label="Axes"' : `role="img" aria-label="${gr.axes.map((a) => `${a.solutions.length + a.banks.length} for ${a.short.toLowerCase()}`).join(', ')}"`}>${gr.axes.map(seg).join('')}</div>`;
}

function granaryPage(gr, S, assets) {
  const read = new Date(`${gr.source.read}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const words = [...gr.solutions.map((s) => s.note), ...gr.banks.map((b) => b.note), ...gr.axes.map((a) => a.intro)].join(' ').split(/\s+/).length + 400;
  const minutes = Math.round(words / 230);
  const cases = gr.solutions.reduce((n, s) => n + s.cases, 0);
  const toc = [['how', 'How to read this guide'], ...gr.axes.map((a) => [a.id, a.name]), ['credits', 'About this guide']].map(([id, t]) => `<li><a href="#${id}">${esc(t)}</a></li>`).join('');
  const chapters = gr.axes.map((a) => `<section class="sec dd-ch" id="${a.id}" data-kind="dd" style="--area:var(--${a.hue})">
<h2><a class="anchor" href="#${a.id}" aria-hidden="true" tabindex="-1">#</a>${esc(a.name)}</h2>
<p class="dd-count">Axis ${a.n} · ${grCount(a.solutions.length, 'priority solution')} · ${grCount(a.banks.length, 'bank')} of solutions</p>
<p>${esc(a.intro)}</p>
${a.objectives.map((o) => `<div class="dd-tier gr-obj"><h4 class="dd-tier-h" style="--v:var(--area)"><i aria-hidden="true"></i><span class="gr-obj-n">Objective ${o.n}</span>${esc(o.name)} <span class="dd-tier-n">${o.items.length}</span></h4>${o.items.map(grSolution).join('\n')}</div>`).join('\n')}
<div class="dd-tier gr-banks"><h4 class="dd-tier-h" style="--v:var(--area)"><i aria-hidden="true"></i>Banks of solutions <span class="dd-tier-n">${a.banks.length}</span></h4>${a.banks.map((b) => grBank(b, gr)).join('\n')}</div>
</section>`).join('\n');
  const kindCount = (k) => gr.banks.filter((b) => b.kind === k).length;
  const filters = [['', 'All', gr.total], ['sol', 'Priority solutions', gr.solutions.length], ...GR_KINDS.map((k) => [`k${k}`, gr.kinds[k], kindCount(k)])]
    .map(([v, l, c]) => `<button class="chip${v ? '' : ' is-on'}" type="button" data-filter="${v}" data-label="${l.toLowerCase()}" aria-pressed="${v ? 'false' : 'true'}">${l} <b>${c}</b></button>`).join('');
  const description = `A plain-language guide to the COP30 Granary of Solutions: all ${gr.solutions.length} priority solutions of the Global Climate Action Agenda and ${gr.banks.length} banks of solutions, each summarised and linked to the source.`;
  return `${head({
    title: 'Granary of Solutions, in brief · Solutions Library', description, url: GR_URL, css: assets.css, type: 'article', image: `${SITE}%S%/images/climate.jpg`,
    fonts: ['instrument-serif-400', 'source-serif-400', 'dm-sans-400'],
    jsonld: {
      '@context': 'https://schema.org', '@type': 'Article', headline: 'Granary of Solutions, in brief', description, url: `${SITE}${GR_URL}`, inLanguage: 'en',
      author: { '@type': 'Organization', name: 'Global Solutions Lab', url: SITE }, publisher: { '@type': 'Organization', name: 'Global Solutions Lab', url: SITE },
      isBasedOn: { '@type': 'WebPage', name: 'Granary of Solutions', url: gr.source.url, publisher: { '@type': 'Organization', name: 'Climate High-Level Champions' } },
    },
  })}
<body class="read guide gr" style="--area:var(--environment)">
<a class="skip" href="#text">Skip to the guide</a>
<div class="progress" aria-hidden="true"><i id="progress"></i></div>
${bar({ back: true })}
<article class="doc">
  <header class="doc-h">
    <p class="crumbs"><a href="${BASE}/#beyond" class="area"><i aria-hidden="true"></i>Beyond our library</a><span class="kind">A reading guide</span></p>
    <h1>Granary of Solutions, in brief</h1>
    <p class="subtitle">The COP30 Action Agenda’s ${gr.solutions.length} priority solutions and ${gr.banks.length} banks of proven climate action, each in plain words, with a link to the source.</p>
    <p class="meta"><span>${gr.solutions.length} solutions</span><span>${gr.banks.length} banks</span><span>${gr.axes.length} axes</span><span>${minutes} min read</span><a href="${esc(gr.source.url)}" target="_blank" rel="noopener">Open the Granary${ICON.out}</a></p>
  </header>
  <figure class="doc-cover"><img src="%S%/images/environment.jpg" width="960" height="640" alt="" decoding="async" fetchpriority="high"><figcaption>Illustration from the Solutions Library’s environment collection.</figcaption></figure>
  <div class="doc-body">
    <aside class="toc" aria-label="Contents">
      <div class="toc-in">
        <p class="toc-l">Contents</p>
        <ol id="toc">${toc}</ol>
        <a class="toc-build" href="${esc(gr.source.url)}" target="_blank" rel="noopener">The Granary ${ICON.out}</a>
      </div>
    </aside>
    <div class="text" id="text">
      <section class="brief" id="how" aria-labelledby="how-h">
        <h2 id="how-h" class="brief-l">How to read this guide</h2>
        <p>The <a href="${esc(gr.source.url)}" target="_blank" rel="noopener">Granary of Solutions</a> is the COP30 Presidency’s and the UN Climate Change High-Level Champions’ store of climate action that already works, built so governments, businesses and communities can copy it instead of starting from scratch. It is arranged on the Global Climate Action Agenda’s six axes and thirty key objectives, and it holds two kinds of thing, both covered here.</p>
        <p><b>Priority solutions</b> are the ${gr.solutions.length} areas of action the Agenda singles out, from power grids to methane. Each links to its page on the Champions’ site, which explains why it matters and lists real case studies, ${cases} in all. <b>Banks of solutions</b> are the ${gr.banks.length} outside collections the Granary points to: databases and maps, case-study libraries, guides and reports, and networks and programmes run by UN agencies, governments, cities, companies and NGOs. Each links straight to that collection.</p>
        <p class="dd-small">Each bank is listed once, under the axis it serves most; many reach further. Use the buttons to see one kind at a time, or search for a word.</p>
      </section>
      ${grBar(gr, { links: true })}
      <div class="dd-tools" id="dd-tools" data-noun="entry" data-nouns="entries">
        <div class="e4c-filters" role="group" aria-label="Show">${filters}</div>
        <form class="dd-find" role="search" id="dd-find">
          <label class="sr" for="dd-q">Find a solution or bank in this guide</label>
          ${ICON.search}
          <input id="dd-q" type="search" autocomplete="off" spellcheck="false" placeholder="Find a solution or bank — try “methane” or “FAO”" enterkeyhint="search">
          <button class="clear" type="button" id="dd-clear" hidden>Clear</button>
        </form>
        <p class="dd-status" id="dd-status" aria-live="polite" hidden></p>
      </div>
${chapters}
      <p class="dd-none" id="dd-none" hidden>Nothing in the guide matches. Try a broader word, or <a href="${GR_URL}">show everything</a>.</p>
      <section class="sec dd-credits" id="credits" aria-labelledby="credits-h">
        <h2 id="credits-h">About this guide</h2>
        <p>The solutions, banks, axes, objectives and links come from the <a href="${esc(gr.source.url)}" target="_blank" rel="noopener">Granary of Solutions</a> and its <a href="${esc(gr.source.banks)}" target="_blank" rel="noopener">banks of solutions</a>, read in ${read}. The summaries and introductions are the Global Solutions Lab’s own, written to help you find your way in. Where the Granary listed the same bank twice we show it once, and where a bank’s title did not match the page it links to we name the page. The Granary keeps growing, so open the source before you rely on a detail.</p>
        <p>Ready to use one of these in a strategy of your own? <a href="/start-a-solution">Start a solution</a> in the Global Solutions Lab builder, or see how Lab teams have done it in the <a href="${BASE}/">Solutions Library</a>.</p>
      </section>
    </div>
  </div>
</article>
${foot()}
<button class="toc-fab" id="toc-fab" type="button" aria-controls="toc-sheet" aria-expanded="false">${ICON.list}<span>Contents</span></button>
<div class="sheet" id="toc-sheet" hidden><div class="sheet-in"><p class="toc-l">Contents</p><ol>${toc}</ol></div></div>
<script type="module" src="${assets.guide}"></script>
</body>
</html>`;
}

function grAreaLink(gr, area) {
  const a = gr.axes.find((x) => x.id === GR_AREA[area]);
  const line = a
    ? `${a.solutions.length} priority solutions and ${a.banks.length} banks of proven climate action for ${a.short.toLowerCase()}, from the COP30 Action Agenda.`
    : `All ${gr.solutions.length} priority solutions and ${gr.banks.length} banks of proven climate action from the COP30 Action Agenda.`;
  return `<a class="dd-link" href="${GR_URL}${a ? `#${a.id}` : ''}" style="--area:var(--${a ? a.hue : 'environment'})"><span class="dd-link-k">Granary of Solutions, in brief</span><span class="dd-link-t">${esc(line)}</span>${ICON.arrow}</a>`;
}

// ---------------------------------------------------------------- UNDP Solutions Mapping, in brief
// A reading guide to what UNDP's Accelerator Labs have published under "solutions mapping":
// one page by theme, every post summarised in our own words and linked to the original.
const UN_SLUG = 'undp';
const UN_URL = `${BASE}/${UN_SLUG}/`;
// Library areas that a theme speaks to.
const UN_AREA = { Climate: 'C', Environment: 'N', Water: 'N', Energy: 'E', Food: 'F', Health: 'H', Economy: 'L', Poverty: 'L', Education: 'Y', Governance: 'G', 'Human Rights': 'G' };

export function loadUndp() {
  const un = JSON.parse(readFileSync(at('data/undp/undp.json'), 'utf8'));
  const themes = new Map(un.themes.map((t) => [t.id, t]));
  const regionOf = new Map(Object.entries(un.regions).flatMap(([id, [, places]]) => places.map((p) => [p, id])));
  const seen = new Set();
  un.items = readFileSync(at('data/undp/items.txt'), 'utf8').split('\n').filter((l) => l.trim()).map((line, k) => {
    const f = line.split('|').map((x) => x.trim());
    if (f.length !== 7) throw new Error(`UNDP items.txt line ${k + 1} has ${f.length} fields.`);
    const [theme, place, type, date, p, title, note] = f;
    if (!themes.has(theme) || !regionOf.has(place) || !title || !note || !p.startsWith('/') || (date && !/^\d{4}-\d\d-\d\d$/.test(date))) throw new Error(`Bad UNDP entry on line ${k + 1}: ${title}`);
    const anchor = `u-${p.replace(/\/$/, '').split('/').pop().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 64)}`;
    if (seen.has(anchor)) throw new Error(`UNDP entry listed twice: ${p}`);
    seen.add(anchor);
    return { theme, place, region: regionOf.get(place), type, date, url: un.source.base + p, title, note, anchor };
  });
  const when = (x) => x.date || '0000';
  for (const t of un.themes) t.items = un.items.filter((x) => x.theme === t.id).sort((a, b) => when(b).localeCompare(when(a)) || a.title.localeCompare(b.title));
  un.places = new Set(un.items.map((x) => x.place).filter((p) => p !== 'Global')).size;
  un.years = [...new Set(un.items.map((x) => x.date.slice(0, 4)).filter(Boolean))].sort();
  return un;
}

const unDate = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

function unEntry(x) {
  const find = fold([x.title, x.place, x.note].join(' '));
  const facts = [x.place, x.type, unDate(x.date)].filter(Boolean).map((s) => `<span>${esc(s)}</span>`).join('');
  return `<article class="dd-s e4c-s un-s" id="${x.anchor}" data-v="${x.region}" data-f="${esc(find)}">
<h3><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}${ICON.out}</a></h3>
<p class="dd-note">${esc(x.note)}</p>
<p class="dd-fig">${facts}</p>
</article>`;
}

function unBar(un, { links = false } = {}) {
  const seg = (t) => {
    const inner = `<b>${t.items.length}</b><small>${esc(t.short)}</small>`;
    const style = `--area:var(--${t.hue});flex:${t.items.length} 1 0`;
    return links ? `<a href="#${t.slug}" style="${style}" title="${esc(t.name)}">${inner}</a>` : `<span style="${style}">${inner}</span>`;
  };
  return `<div class="e4c-bar gr-bar un-bar" ${links ? 'role="navigation" aria-label="Themes"' : `role="img" aria-label="${un.themes.map((t) => `${t.items.length} on ${t.name.toLowerCase()}`).join(', ')}"`}>${un.themes.map(seg).join('')}</div>`;
}

function undpPage(un, S, assets) {
  const read = new Date(`${un.source.read}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const words = [...un.items.map((x) => x.note), ...un.themes.map((t) => t.intro)].join(' ').split(/\s+/).length + 400;
  const minutes = Math.round(words / 230);
  const toc = [['how', 'How to read this guide'], ...un.themes.map((t) => [t.slug, t.name]), ['credits', 'About this guide']].map(([id, t]) => `<li><a href="#${id}">${esc(t)}</a></li>`).join('');
  const chapters = un.themes.map((t) => `<section class="sec dd-ch" id="${t.slug}" data-kind="dd" style="--area:var(--${t.hue})">
<h2><a class="anchor" href="#${t.slug}" aria-hidden="true" tabindex="-1">#</a>${esc(t.name)}</h2>
<p class="dd-count">${t.items.length} posts, newest first</p>
<p>${esc(t.intro)}</p>
<div class="dd-tier">${t.items.map(unEntry).join('\n')}</div>
</section>`).join('\n');
  const count = (r) => un.items.filter((x) => x.region === r).length;
  const filters = [['', 'All', un.items.length], ...Object.entries(un.regions).map(([id, [name]]) => [id, name, count(id)])]
    .map(([v, l, c]) => `<button class="chip${v ? '' : ' is-on'}" type="button" data-filter="${v}" data-label="${v === 'global' ? 'from the global network' : `in ${l}`}" aria-pressed="${v ? 'false' : 'true'}">${l} <b>${c}</b></button>`).join('');
  const description = `A plain-language guide to ${un.items.length} posts from UNDP’s Accelerator Labs on solutions mapping: grassroots solutions and experiments from ${un.places} countries and regions, each summarised and linked to the original.`;
  return `${head({
    title: 'UNDP Solutions Mapping, in brief · Solutions Library', description, url: UN_URL, css: assets.css, type: 'article', image: `${SITE}%S%/images/governance.jpg`,
    fonts: ['instrument-serif-400', 'source-serif-400', 'dm-sans-400'],
    jsonld: {
      '@context': 'https://schema.org', '@type': 'Article', headline: 'UNDP Solutions Mapping, in brief', description, url: `${SITE}${UN_URL}`, inLanguage: 'en',
      author: { '@type': 'Organization', name: 'Global Solutions Lab', url: SITE }, publisher: { '@type': 'Organization', name: 'Global Solutions Lab', url: SITE },
      isBasedOn: { '@type': 'WebPage', name: 'Solutions mapping', url: un.source.url, publisher: { '@type': 'Organization', name: 'United Nations Development Programme' } },
    },
  })}
<body class="read guide un" style="--area:var(--governance)">
<a class="skip" href="#text">Skip to the guide</a>
<div class="progress" aria-hidden="true"><i id="progress"></i></div>
${bar({ back: true })}
<article class="doc">
  <header class="doc-h">
    <p class="crumbs"><a href="${BASE}/#beyond" class="area"><i aria-hidden="true"></i>Beyond our library</a><span class="kind">A reading guide</span></p>
    <h1>UNDP Solutions Mapping, in brief</h1>
    <p class="subtitle">${un.items.length} posts from UNDP’s Accelerator Labs on solutions people found for themselves, from ${un.places} countries and regions, each in a plain line with a link to the original.</p>
    <p class="meta"><span>${un.items.length} posts</span><span>${un.themes.length} themes</span><span>${un.years[0]}–${un.years[un.years.length - 1]}</span><span>${minutes} min read</span><a href="${esc(un.source.url)}" target="_blank" rel="noopener">Open on undp.org${ICON.out}</a></p>
  </header>
  <figure class="doc-cover"><img src="%S%/images/governance.jpg" width="960" height="640" alt="" decoding="async" fetchpriority="high"><figcaption>Illustration from the Solutions Library’s governance collection.</figcaption></figure>
  <div class="doc-body">
    <aside class="toc" aria-label="Contents">
      <div class="toc-in">
        <p class="toc-l">Contents</p>
        <ol id="toc">${toc}</ol>
        <a class="toc-build" href="${esc(un.source.labs)}" target="_blank" rel="noopener">Accelerator Labs ${ICON.out}</a>
      </div>
    </aside>
    <div class="text" id="text">
      <section class="brief" id="how" aria-labelledby="how-h">
        <h2 id="how-h" class="brief-l">How to read this guide</h2>
        <p>UNDP’s <a href="${esc(un.source.labs)}" target="_blank" rel="noopener">Accelerator Labs</a>, a network of teams in more than a hundred countries, start from a simple idea: the people living with a problem have often already found a way round it. Each Lab has a <b>head of solutions mapping</b> whose job is to go out and find those fixes, from a farmer’s trick against a weed to a neighbourhood’s improvised internet network, and then help test and grow the promising ones.</p>
        <p>UNDP tags what the Labs publish about this work “solutions mapping”: blogs, studies, stories and news from ${un.places} countries and regions, most written between 2020 and 2023. This guide sorts all ${un.items.length} posts into ${un.themes.length} themes and sums up each in a line, so you can find the grassroots solutions and the lessons worth following.</p>
        <p class="dd-small">Some posts describe a single invention, some a whole system, and some the Labs’ own methods; a few press releases are only loosely about solutions. Use the buttons to see one region at a time, or search for a country or a word.</p>
      </section>
      ${unBar(un, { links: true })}
      <div class="dd-tools" id="dd-tools" data-noun="post">
        <div class="e4c-filters" role="group" aria-label="Show posts from">${filters}</div>
        <form class="dd-find" role="search" id="dd-find">
          <label class="sr" for="dd-q">Find a post in this guide</label>
          ${ICON.search}
          <input id="dd-q" type="search" autocomplete="off" spellcheck="false" placeholder="Find a post — try “plastic”, “Nepal” or “drought”" enterkeyhint="search">
          <button class="clear" type="button" id="dd-clear" hidden>Clear</button>
        </form>
        <p class="dd-status" id="dd-status" aria-live="polite" hidden></p>
      </div>
${chapters}
      <p class="dd-none" id="dd-none" hidden>Nothing in the guide matches. Try a broader word, or <a href="${UN_URL}">show every post</a>.</p>
      <section class="sec dd-credits" id="credits" aria-labelledby="credits-h">
        <h2 id="credits-h">About this guide</h2>
        <p>The titles, places, types, dates and links are those of the posts UNDP lists under <a href="${esc(un.source.url)}" target="_blank" rel="noopener">solutions mapping</a>, read in ${read}. The summaries, themes and introductions are the Global Solutions Lab’s own, written to help you find your way in. Where UNDP lists the same post twice, or in a second language, we show it once; one listed page no longer opens and is left out. Several older posts now open on the Labs’ Medium blogs. Read the original before you rely on a detail.</p>
        <p>Ready to use one of these in a strategy of your own? <a href="/start-a-solution">Start a solution</a> in the Global Solutions Lab builder, or see how Lab teams have done it in the <a href="${BASE}/">Solutions Library</a>.</p>
      </section>
    </div>
  </div>
</article>
${foot()}
<button class="toc-fab" id="toc-fab" type="button" aria-controls="toc-sheet" aria-expanded="false">${ICON.list}<span>Contents</span></button>
<div class="sheet" id="toc-sheet" hidden><div class="sheet-in"><p class="toc-l">Contents</p><ol>${toc}</ol></div></div>
<script type="module" src="${assets.guide}"></script>
</body>
</html>`;
}

function unAreaLink(un, area) {
  const t = un.themes.find((x) => x.id === UN_AREA[area]);
  return `<a class="dd-link" href="${UN_URL}#${t.slug}" style="--area:var(--${t.hue})"><span class="dd-link-k">UNDP Solutions Mapping, in brief</span><span class="dd-link-t">${t.items.length} grassroots solutions and experiments on ${esc(t.name.toLowerCase())} from UNDP’s Accelerator Labs.</span>${ICON.arrow}</a>`;
}

// The guides at the foot of a library area: Drawdown's chapter and E4C's sectors that speak to it.
function guideLinks(dd, e4c, gr, un, area) {
  const links = [];
  if (area in DD_AREA_CHAPTER) links.push(ddAreaLink(dd, DD_AREA_CHAPTER[area]));
  for (const [id, chapter] of E4C_AREA[area] || []) {
    const sec = e4c.sectors.find((s) => s.id === id);
    const ch = chapter && sec.chapterList.find((c) => c.name === chapter);
    const count = ch ? ch.items.length : sec.items.length;
    const what = ch ? `${ch.name.toLowerCase()} tools` : `${sec.name.toLowerCase()} technologies`;
    links.push(`<a class="dd-link" href="${sec.url}${ch ? `#${ch.id}` : ''}" style="--area:var(--${sec.hue})"><span class="dd-link-k">Engineering for Change, in brief</span><span class="dd-link-t">${count} ${esc(what)} from the E4C library, each summarised in a line.</span>${ICON.arrow}</a>`);
  }
  if (area in GR_AREA) links.push(grAreaLink(gr, area));
  if (area in UN_AREA) links.push(unAreaLink(un, area));
  return links.length ? `<div class="dd-links">${links.join('')}</div>` : '';
}

// ---------------------------------------------------------------- build
function walk(dir) {
  return readdirSync(dir).sort().flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

// ---------------------------------------------------------------- AI corpus
// Everything in the library, as compact records the platform's AI assistants can
// search and cite: GSL reports split into sections, and every entry of the four
// reading guides with our own summary. Written to functions/data/ai-library.json
// by every build, so the assistants link to exactly the pages and anchors built here.
const AI_CORPUS_FILE = at('../functions/data/ai-library.json');
const AI_SECTION_WORDS = 260;

const words = (s) => String(s || '').split(/\s+/).filter(Boolean);
const tidy = (s) => plain(String(s || '')).replace(/\s+/g, ' ').trim();

function aiReportDocs(s) {
  const url = `${SITE}${BASE}/${s.slug}/`;
  const areas = [s.area, ...(s.areas || [])].join(', ');
  const authors = authorsText(s.authors || [], 6);
  const overview = [
    tidy(s.subtitle),
    tidy(s.summary) || firstParagraph(s, ['problem', 'intro']) || firstParagraph(s, ['strategy', 'other', 'implementation', 'conclusion']) || tidy(s.sections.flatMap((x) => x.blocks).find((b) => b.x && b.t !== 'fig')?.x),
    firstParagraph(s, ['preferred']) ? `Preferred state: ${clip(firstParagraph(s, ['preferred']), 500)}` : '',
  ].filter(Boolean).join(' ');
  const docs = [{
    id: `gsl:${s.id}`, c: 'gsl', g: `gsl:${s.id}`, t: tidy(s.title), u: url,
    m: [`Global Solutions Lab report`, areas, s.sdgs?.length ? `SDGs ${s.sdgs.join(', ')}` : '', authors ? `by ${authors}` : ''].filter(Boolean).join(' · '),
    x: clip(overview, 1400),
  }];
  let n = 0;
  for (const sec of s.sections) {
    const heading = tidy(sec.h) || 'Introduction';
    const parts = [];
    for (const b of sec.blocks) {
      if (b.t === 'table' && Array.isArray(b.rows)) parts.push(b.rows.map((r) => r.map(tidy).join(' | ')).join('; '));
      else if (b.x && b.t !== 'fig') parts.push(tidy(b.x));
    }
    // Split long sections into passages of about AI_SECTION_WORDS words, on block boundaries.
    let buf = [];
    const flush = () => {
      const text = buf.join(' ').trim();
      buf = [];
      if (words(text).length < 25) return;
      n += 1;
      docs.push({ id: `gsl:${s.id}:${n}`, c: 'gsl', g: `gsl:${s.id}`, t: tidy(s.title), s: heading, u: `${url}#${sec.id}`, m: `Global Solutions Lab report · ${heading}`, x: text });
    };
    for (const p of parts) {
      const w = words(p);
      if (w.length > AI_SECTION_WORDS * 1.5) {
        if (buf.length) flush();
        for (let i = 0; i < w.length; i += AI_SECTION_WORDS) { buf.push(w.slice(i, i + AI_SECTION_WORDS).join(' ')); flush(); }
        continue;
      }
      if (words(buf.join(' ')).length + w.length > AI_SECTION_WORDS && buf.length) flush();
      buf.push(p);
    }
    flush();
  }
  return docs;
}

export function aiCorpus({ solutions, beyond, dd, e4c, gr, un }) {
  const docs = [];
  for (const s of solutions) if (!s.duplicateOf) docs.push(...aiReportDocs(s));
  const chapterOf = new Map(dd.chapters.map((c) => [c.id, c.title]));
  for (const s of dd.solutions) {
    const one = s.variants.length === 1 ? s.variants[0] : null;
    const figs = one
      ? [one.ghg ? `${ddRange(one.ghg)} Gt CO₂-eq a year` : '', one.speed ? DD_SPEED[one.speed] : '', ddCost(one.cost)]
      : s.variants.map((v) => `${v.label}: ${v.ghg ? `${ddRange(v.ghg)} Gt` : 'no figure'}, ${DD_VERDICTS[v.verdict].label.toLowerCase()}`);
    docs.push({
      id: `dd:${s.slug}`, c: 'drawdown', t: s.name, u: `${SITE}${DD_URL}#${s.anchor}`, o: s.url,
      m: [`Project Drawdown`, chapterOf.get(s.chapter), `verdict: ${DD_VERDICTS[s.verdict].label}`, ...figs].filter(Boolean).join(' · '),
      x: s.note,
    });
  }
  for (const sec of e4c.sectors) {
    for (const p of sec.items) {
      docs.push({
        id: `e4c:${p.slug}`, c: 'e4c', t: p.name, u: `${SITE}${sec.url}#${p.anchor}`, o: p.url,
        m: [`Engineering for Change`, sec.name, p.category, p.maker ? `by ${p.maker}` : '', p.price, p.regions ? `used in ${p.regions}` : '', ...p.flags.map((f) => E4C_FLAGS[f])].filter(Boolean).join(' · '),
        x: p.note,
      });
    }
  }
  const axisOf = new Map(gr.axes.map((a) => [a.id, a]));
  for (const s of gr.solutions) {
    docs.push({
      id: `gr:${s.anchor}`, c: 'granary', t: s.name, u: `${SITE}${GR_URL}#${s.anchor}`, o: s.url,
      m: [`Granary of Solutions (COP30 Action Agenda) priority solution`, axisOf.get(s.axis).name, `objective ${s.objective}: ${gr.objectives[s.objective]}`, s.cases ? `${s.cases} case studies` : ''].filter(Boolean).join(' · '),
      x: s.note,
    });
  }
  for (const b of gr.banks) {
    docs.push({
      id: `gr:${b.anchor}`, c: 'granary', t: b.name, u: `${SITE}${GR_URL}#${b.anchor}`, o: b.url,
      m: [`Granary of Solutions bank`, gr.kinds[b.kind], b.org, axisOf.get(b.axis).name].filter(Boolean).join(' · '),
      x: b.note,
    });
  }
  const themeOf = new Map(un.themes.map((t) => [t.id, t.name]));
  for (const x of un.items) {
    docs.push({
      id: `un:${x.anchor}`, c: 'undp', t: x.title, u: `${SITE}${UN_URL}#${x.anchor}`, o: x.url,
      m: [`UNDP Accelerator Labs`, x.place, x.type, x.date ? x.date.slice(0, 7) : '', themeOf.get(x.theme)].filter(Boolean).join(' · '),
      x: x.note,
    });
  }
  for (const group of beyond.groups) {
    for (const l of group.links) {
      if (l.guide) continue; // Covered entry by entry above.
      docs.push({
        id: `lib:${slugify(l.name)}`, c: 'libraries', t: l.name, u: l.url, m: `Solution library · ${group.name}`, x: l.note,
      });
    }
  }
  const ids = new Set();
  for (const d of docs) {
    if (ids.has(d.id)) throw new Error(`AI corpus id used twice: ${d.id}`);
    ids.add(d.id);
    if (!d.t || !d.x || !/^https?:\/\//.test(d.u)) throw new Error(`AI corpus record incomplete: ${d.id}`);
  }
  const collections = {
    gsl: { name: 'Global Solutions Lab reports', url: `${SITE}${BASE}/` },
    drawdown: { name: 'Project Drawdown', url: `${SITE}${DD_URL}`, asOf: dd.source.read },
    e4c: { name: 'Engineering for Change', url: `${SITE}${E4C_URL}`, asOf: e4c.source.read },
    granary: { name: 'Granary of Solutions', url: `${SITE}${GR_URL}`, asOf: gr.source.read },
    undp: { name: 'UNDP Accelerator Labs', url: `${SITE}${UN_URL}`, asOf: un.source.read },
    libraries: { name: 'Other solution libraries', url: `${SITE}${BASE}/#beyond` },
  };
  const body = JSON.stringify({ collections, docs });
  const version = createHash('sha256').update(body).digest('hex').slice(0, 12);
  return { version, collections, docs };
}

/** Writes functions/data/ai-library.json. Returns the corpus, or null when the functions folder is absent. */
export function writeAiCorpus(data) {
  if (!existsSync(at('../functions'))) return null;
  const corpus = aiCorpus(data);
  mkdirSync(path.dirname(AI_CORPUS_FILE), { recursive: true });
  writeFileSync(AI_CORPUS_FILE, `${JSON.stringify(corpus)}\n`);
  return corpus;
}

function loadAiCorpusData() {
  return {
    solutions: loadSolutions(), beyond: JSON.parse(readFileSync(at('data/beyond.json'), 'utf8')),
    dd: loadDrawdown(), e4c: loadE4C(), gr: loadGranary(), un: loadUndp(),
  };
}

export async function buildSolutions({ quiet = false } = {}) {
  const solutions = loadSolutions();
  for (const area of new Set(solutions.map((s) => s.area))) {
    if (!existsSync(at('public/images', `${areaSlug(area)}.jpg`))) {
      throw new Error(`Missing solution area artwork: ${area}. Add public/images/${areaSlug(area)}.jpg before building.`);
    }
  }
  // Verify every individual cover before replacing the previous working build.
  const artwork = JSON.parse(readFileSync(at('data/solution-artwork.json'), 'utf8')).solutions;
  const seenImages = new Set();
  for (const s of solutions) {
    const item = artwork[String(s.id)];
    if (!item?.generatedAt || !item.alt || item.image !== `images/solutions/${s.id}.jpg` || item.thumbnail !== `images/solutions/${s.id}-card.jpg`) {
      throw new Error(`Missing individual artwork for ${s.id}: ${s.title}.`);
    }
    for (const file of [item.image, item.thumbnail]) {
      if (!existsSync(at('public', file))) throw new Error(`Missing solution artwork file: ${file}`);
    }
    const digest = createHash('sha256').update(readFileSync(at('public', item.image))).digest('hex');
    if (digest !== item.sha256 || seenImages.has(digest)) throw new Error(`Invalid or duplicate solution artwork: ${s.id}.`);
    seenImages.add(digest);
    s.artwork = item;
  }
  const beyond = JSON.parse(readFileSync(at('data/beyond.json'), 'utf8'));
  const dd = loadDrawdown();
  const e4c = loadE4C();
  const gr = loadGranary();
  const un = loadUndp();
  const guideSlugs = [DD_SLUG, E4C_SLUG, GR_SLUG, UN_SLUG, ...e4c.sectors.map((s) => `${E4C_SLUG}-${s.id}`)];
  for (const s of solutions) if (guideSlugs.includes(s.slug)) throw new Error(`A solution's slug clashes with a reading guide at ${BASE}/${s.slug}/.`);
  const dist = at('dist');
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });

  // Full text for search, loaded only when someone searches.
  const fulltext = {};
  for (const s of solutions) {
    fulltext[s.id] = [...(s.summary ? [['In brief', '', 'summary',plain(s.summary)]] : []),
      ...s.sections.map((x,i)=>[plain(x.h),'heading'+i,...x.blocks.filter(b=>b.x).flatMap(b=>[b.field||'',plain(b.x)])])];
  }
  const editions=Object.fromEntries(solutions.map(s=>['a'+s.id,{...s.edition,slug:s.slug}]));
  writeFileSync(at('../functions/data/editions.json.gz'),gzipSync(JSON.stringify(editions)));
  const fullJson = JSON.stringify(fulltext);

  // Static files under one content-hashed folder, cached forever.
  const hash = createHash('sha256');
  for (const f of walk(at('public'))) hash.update(path.relative(here, f)).update(readFileSync(f));
  hash.update(fullJson);
  hash.update(readFileSync(at('data/e4c/e4c.json')));
  for (const f of readdirSync(at('data/e4c')).sort()) hash.update(readFileSync(at('data/e4c', f)));
  for (const f of readdirSync(at('data/granary')).sort()) hash.update(readFileSync(at('data/granary', f)));
  for (const f of readdirSync(at('data/undp')).sort()) hash.update(readFileSync(at('data/undp', f)));
  const S = `${BASE}/s-${hash.digest('hex').slice(0, 10)}`;
  const sdir = path.join(dist, S.slice(BASE.length + 1));
  cpSync(at('public'), sdir, { recursive: true });
  // One illustrated proposal per goal for the public landing page, in SDG order.
  // Resolve links here so a renamed proposal or a new asset hash cannot break them.
  const picks = [1939, 1923, 1932, 1904, 1984, 1931, 2480, 1944, 1965, 1954, 1946, 1912, 1902, 1955, 2479, 1967, 1963];
  const goals = Object.entries(SDGS).map(([key, [, color]]) => {
    const number = Number(key);
    const project = solutions.find((s) => s.id === picks[number - 1]);
    if (!project?.sdgs.includes(number)) throw new Error(`Missing featured proposal for SDG ${number}`);
    return { number, color, url: `${BASE}/${project.slug}/`, image: `${S}/${project.artwork.thumbnail}` };
  });
  writeFileSync(path.join(dist,'catalog.json'), JSON.stringify({rows:searchIndex(solutions,S),text:S+'/fulltext.json'}));
  writeFileSync(path.join(dist, 'goals.json'), JSON.stringify(goals));
  writeFileSync(path.join(sdir, 'fulltext.json'), fullJson);
  // The E4C products, so a library search can point into that guide; fetched on first search.
  writeFileSync(path.join(sdir, 'e4c-index.json'), JSON.stringify(e4c.all.map((p) => [p.anchor, p.sector, p.name, fold(`${p.category} ${p.maker}`)])));
  // The Granary's solutions and banks, for the same purpose.
  writeFileSync(path.join(sdir, 'undp-index.json'), JSON.stringify(un.items.map((x) => [x.anchor, x.title, fold(x.place)])));
  writeFileSync(path.join(sdir, 'granary-index.json'), JSON.stringify([...gr.solutions, ...gr.banks].map((x) => [x.anchor, x.name, fold(x.org || gr.axes.find((a) => a.id === x.axis).short)])));

  // Signed-in readers share the app's Firebase session. Only include the
  // public Auth fields in the lazy chunk, never the whole environment.
  let authConfig = null;
  if (existsSync(at('../environments/environments.ts'))) {
    const {environment} = await import('../../environments/environments.ts');
    const {apiKey, authDomain, projectId, appId} = environment.firebase;
    authConfig = {apiKey, authDomain, projectId, appId};
  }
  const result = await build({
    entryPoints: { library: at('src/library.js'), reader: at('src/reader.js'), guide: at('src/guide.js') },
    bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2020',
    outdir: path.join(dist, 'assets'), entryNames: '[name]-[hash]', chunkNames: 'shared-[hash]',
    legalComments: 'none', metafile: true, logLevel: 'warning',
    define: { __LIBRARY_AUTH__: JSON.stringify(authConfig), __FULLTEXT__: JSON.stringify(`${S}/fulltext.json`), __E4C_INDEX__: JSON.stringify(`${S}/e4c-index.json`), __GR_INDEX__: JSON.stringify(`${S}/granary-index.json`), __UN_INDEX__: JSON.stringify(`${S}/undp-index.json`) },
  });
  const out = Object.keys(result.metafile.outputs);
  const pick = (name) => `${BASE}/assets/${path.basename(out.find((f) => path.basename(f).startsWith(`${name}-`) && f.endsWith('.js')))}`;
  const cssCode = (await transform(readFileSync(at('src/styles.css'), 'utf8').replaceAll('%S%', S) + readFileSync(at('../src/app/utils/solution-share.css'), 'utf8'), { loader: 'css', minify: true })).code;
  const cssName = `solutions-${createHash('sha256').update(cssCode).digest('hex').slice(0, 10)}.css`;
  writeFileSync(path.join(dist, 'assets', cssName), cssCode);
  const assets = { css: `${BASE}/assets/${cssName}`, library: pick('library'), reader: pick('reader'), guide: pick('guide') };

  const fill = (html) => html.replaceAll('%S%', S);
  writeFileSync(path.join(dist, 'index.html'), fill(libraryPage(solutions, beyond, dd, e4c, gr, un, S, assets)));
  mkdirSync(path.join(dist, E4C_SLUG), { recursive: true });
  writeFileSync(path.join(dist, E4C_SLUG, 'index.html'), fill(e4cHubPage(e4c, S, assets)));
  for (const sec of e4c.sectors) {
    mkdirSync(path.join(dist, `${E4C_SLUG}-${sec.id}`), { recursive: true });
    writeFileSync(path.join(dist, `${E4C_SLUG}-${sec.id}`, 'index.html'), fill(e4cSectorPage(e4c, sec, S, assets)));
  }
  mkdirSync(path.join(dist, UN_SLUG), { recursive: true });
  writeFileSync(path.join(dist, UN_SLUG, 'index.html'), fill(undpPage(un, S, assets)));
  mkdirSync(path.join(dist, GR_SLUG), { recursive: true });
  writeFileSync(path.join(dist, GR_SLUG, 'index.html'), fill(granaryPage(gr, S, assets)));
  mkdirSync(path.join(dist, DD_SLUG), { recursive: true });
  writeFileSync(path.join(dist, DD_SLUG, 'index.html'), fill(drawdownPage(dd, S, assets)));
  for (const s of solutions) {
    mkdirSync(path.join(dist, s.slug), { recursive: true });
    writeFileSync(path.join(dist, s.slug, 'index.html'), fill(readerPage(s, solutions, S, assets)));
  }
  // An address that names no solution.
  writeFileSync(path.join(dist, '404.html'), fill(`${head({ title: 'Not in the library · Global Solutions Lab', description: 'This solution is not in the Solutions Library.', url: `${BASE}/`, css: assets.css, fonts: ['instrument-serif-400', 'dm-sans-400'], extra: '<meta name="robots" content="noindex">' })}
<body class="lib">
${bar({ back: true, theme: false })}
<main class="results"><div class="empty"><h2>That solution isn’t in the library.</h2><p>The address may have changed. Every solution is listed in the library, and you can search them all.</p><p><a class="btn primary" href="${BASE}/">Open the Solutions Library</a></p></div></main>
${foot()}
</body>
</html>`));

  // Search engines: a sitemap of every page.
  const urls = [`${SITE}${BASE}/`, ...solutions.map((s) => `${SITE}${BASE}/${s.slug}/`), `${SITE}${DD_URL}`, `${SITE}${E4C_URL}`, `${SITE}${GR_URL}`, `${SITE}${UN_URL}`, ...e4c.sectors.map((s) => `${SITE}${s.url}`)];
  writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);

  // The AI assistants' copy of the library, kept in step with these pages.
  const corpus = writeAiCorpus({ solutions, beyond, dd, e4c, gr, un });

  if (!quiet) {
    const gz = (f) => (gzipSync(readFileSync(f)).byteLength / 1024).toFixed(1);
    if (corpus) console.log(`  AI corpus ${corpus.docs.length} records (version ${corpus.version}) → functions/data/ai-library.json`);
    const sizes = solutions.map((s) => gzipSync(readFileSync(path.join(dist, s.slug, 'index.html'))).byteLength / 1024);
    console.log(`Solutions Library built: ${solutions.length} solutions`);
    console.log(`  library page ${gz(path.join(dist, 'index.html'))} KiB gzip · css ${gz(path.join(dist, 'assets', cssName))} KiB · library js ${gz(path.join(dist, assets.library.slice(BASE.length)))} KiB · reader js ${gz(path.join(dist, assets.reader.slice(BASE.length)))} KiB`);
    console.log(`  E4C guide ${e4c.total} products · hub ${gz(path.join(dist, E4C_SLUG, 'index.html'))} KiB · sector pages ${e4c.sectors.map((s) => gz(path.join(dist, `${E4C_SLUG}-${s.id}`, 'index.html'))).join(' / ')} KiB gzip`);
    console.log(`  undp guide ${un.items.length} posts · ${gz(path.join(dist, UN_SLUG, 'index.html'))} KiB gzip`);
    console.log(`  granary guide ${gr.solutions.length} solutions + ${gr.banks.length} banks · ${gz(path.join(dist, GR_SLUG, 'index.html'))} KiB gzip`);
    console.log(`  drawdown guide ${gz(path.join(dist, DD_SLUG, 'index.html'))} KiB gzip · ${dd.solutions.length} solutions · guide js ${gz(path.join(dist, assets.guide.slice(BASE.length)))} KiB`);
    console.log(`  solution pages ${Math.min(...sizes).toFixed(1)}–${Math.max(...sizes).toFixed(1)} KiB gzip · search text ${gz(path.join(sdir, 'fulltext.json'))} KiB gzip (loaded on first search)`);
  }
  return { dist, solutions };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--ai-corpus')) {
    // Only refresh functions/data/ai-library.json, without rebuilding the site.
    const corpus = writeAiCorpus(loadAiCorpusData());
    console.log(corpus ? `AI corpus ${corpus.docs.length} records (version ${corpus.version})` : 'No functions folder; nothing written.');
  } else {
    await buildSolutions();
  }
}
