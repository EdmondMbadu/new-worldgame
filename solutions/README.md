# Solutions Library

`/solutions` is a library of the Global Solutions Lab's solutions, readable in full on the site. Visitors can search them, browse by area and SDG, and open any one in the solution builder. It replaces `/blogs/solution-libraries`, which now redirects here.

The library is a standalone document. It shares a search implementation, report catalog and edition updates with Angular. `angular.json` copies `solutions/dist` into the site as static files.

Signed-in visitors see the same library inside the app navigation. Direct visits
use a non-identifying login hint to enter Angular via /member-library. Angular
checks the current user before showing any member UI. The frame reads filters
from the parent URL and sends changes to Angular so Back and shared searches
work. Report pages still open as standalone documents.

## What a visitor gets

- **`/solutions/`**: every solution grouped by area, with search across titles, authors, summaries and the full text. Area chips and the 17 SDGs filter the list. The state lives in the address (`?q=solar&area=energy&sdg=7`), so a search can be shared and the back button works. Press `/` to search.
- **`/solutions/<slug>/`**: one solution as an article. It has a summary ("In brief"), the design science path (problem → preferred state → strategy → cost → implementation → impact), a contents rail, notes that open in place, a citation to copy, and the original PDF. **Build on this solution** opens `/start-a-solution` with the report's problem, preferred state and strategy filled in, through the same hand-off as `/everyone`.
- "Beyond our library" lists the outside libraries the old blog page linked to, with duplicates and tracking parameters removed.
- **`/solutions/drawdown/`**: *Project Drawdown, in brief*, a reading guide to every solution in Project Drawdown's [Drawdown Explorer](https://drawdown.org/explorer). Each solution gets a short summary in our own words, Drawdown's verdict and figures, and a link to its full assessment, grouped into seven chapters. Visitors can narrow it by verdict or by word (`?v=highly&q=methane`). The library links to it from "Beyond our library", from the foot of the Climate, Energy, Shelter, Transportation, Food and Environment groups.
- **`/solutions/e4c/`**: *Engineering for Change, in brief*, a reading guide to the [E4C Solutions Library](https://www.engineeringforchange.org/solutions-library/): an overview, then one page per sector at `/solutions/e4c-<sector>/` (water, sanitation, energy, agriculture, health, habitat, transport, ict). Every product gets a line in our own words, E4C's maker, price, regions, SDGs and status, and a link to its full report. Each sector page can be narrowed to open-source, still-available or discontinued products, or by word. Library areas link to the matching sectors.
- **`/solutions/granary/`**: *Granary of Solutions, in brief*, a reading guide to the COP30 [Granary of Solutions](https://www.climatechampions.net/media/resources/granary-of-solutions/) run by the Climate High-Level Champions. One page, by the Action Agenda's six axes: each axis lists its priority solutions under their key objectives, linked to their pages on climatechampions.net, then its banks of solutions, linked straight to each outside collection. Every entry gets a summary in our own words. The page can be narrowed to priority solutions or one kind of bank (databases and maps, case studies, guides and reports, networks and programmes), or by word. Library areas link to the matching axis.
- **`/solutions/undp/`**: *UNDP Solutions Mapping, in brief*, a reading guide to everything UNDP lists under [solutions mapping](https://www.undp.org/tag/solutions-mapping): the Accelerator Labs' blogs, studies, stories and news about grassroots solutions. One page in ten themes, newest first; every post gets a line in our own words, its country, type and date, and a link to the original. The page can be narrowed by region or by word. Library areas link to the matching theme.

The base editions are readable without JavaScript. Community additions and approved corrections require JavaScript. `dist/sitemap.xml` lists every page.

### Publication search and corrections

The site search and library both use `functions/src/shared/publications.ts`. The browser loads the static archive index first and adds full text on demand. `/api/publications` adds corrections and community solutions that pass both current moderation and publication checks. The explicit `archiveIds` mapping merges verified duplicates. A mapped record never grants access to its private workspace. Keep external guides searchable on their own pages.

Use the author links to open a portfolio of reports credited to the printed name. These pages do not associate anyone with an account. Use **Suggest a correction** to flag a passage. Only approved platform administrators can use **Manage publication** for historical editions and eligible community publications. The collection account follows the same rule as other members. Use **Check editorial inbox** for suggestions and pending changes, and **Revision history** to compare a previous edition before restoring it. Author changes, changes larger than 80 characters and edits marked as changing the meaning require review. Published corrections must pass moderation.

The base fields are generated by `scripts/editions.mjs`. Preserve source files, stable addresses in `data/published-paths.json` and note markers such as `[[3]]`. New base content changes the edition hash. Check for existing corrections and reconcile them before releasing a changed base. Mismatched revisions cannot be applied. Versions, access lists and suggestions are stored in protected subcollections under `publicCommunitySolutions/_editorial`.

From the repository root, run `npm run test:publications` with Java and the Firebase CLI installed, then `npm run test:solution-reader` and `npm run build`. Release the generated `functions/data/editions.json.gz` with both `publicationCatalog` and `managePublication`, followed by the matching Hosting build. The historical account migration is separate. `node functions/scripts/historical-collection.js` previews changes, `--apply` saves them after backing up the profile and `--rollback` previews restoring the original profile. Use `--rollback --apply` only for an intentional reversal.

### Reading guide cards

Add a card to `readingGuides()` in `scripts/build.mjs` to show it in both Reading guides and Beyond our library. The top row shows arrows when more cards are available. The larger guides below the results always appear in a two-column grid that stacks on narrow screens. They can include a `topic`, a longer `detail` and a non-interactive `chart`. Both sections reuse the same optional `logo` from `public/guides/`. These marks identify the sources of the guides.

- [Project Drawdown site icon](https://drawdown.org/themes/custom/pdtwentyfour/icons/apple-icon-180x180.png)
- [Engineering for Change site icon](https://www.engineeringforchange.org/wp-content/uploads/2023/08/cropped-e4c_logo_m_w-300x300.png)
- [COP30 header logo](https://cop30.br/static/media/logo-header-desktop.961cb6f4.svg) for the Granary of Solutions
- [UNDP Design System logo](https://cdn.jsdelivr.net/npm/@undp/design-system-assets@2.0.4/images/undp-logo-blue.svg)

## Size

`npm run build` prints the numbers. At 83 solutions:

| | gzip |
| --- | --- |
| Library page (HTML, every card, the search index) | ~46 KiB |
| A solution page | 5–19 KiB |
| CSS, shared by every page | ~12 KiB |
| Script | ~4 KiB library, ~2 KiB solution page |
| Full text for search | ~276 KiB, fetched only when someone focuses the search box |

Fonts (Instrument Serif, DM Sans, Source Serif) are self-hosted. Shared scripts, styles and full text are content-hashed. The catalog and HTML have stable addresses.

## Solution artwork

Every solution has its own content-specific cover, generated from its title, summary, report excerpt and implementation strategy. The shared editorial gouache style keeps the library coherent, while each brief specifies a different subject and composition. The thirteen original area illustrations remain in the category browser.

- Individual covers: `public/images/solutions/<solution-id>.jpg` (960 × 640).
- Card thumbnails: `public/images/solutions/<solution-id>-card.jpg` (480 × 320), with responsive image selection.
- Art direction and descriptive alternative text: `data/solution-artwork-briefs.json`.
- Exact prompts and generation records: `data/solution-artwork.json`. Images were generated with the built-in image tool.
- Local bookkeeping: `node solutions/tools/artwork.mjs status` shows completion; `pending` prints unfinished prompts. On macOS, `record <id> <generated-png>` uses `sips` to optimize and register a built-in tool output without making an API call. `plan` refreshes the complete prompt set and preserves records whose prompts are unchanged.

A cover follows its solution everywhere: grouped cards, filtered search results, related reports, the reading page and its social-sharing metadata. Cards keep decorative images out of their accessible names; reading pages provide descriptive alternative text and identify the artwork as an illustration of the proposal.

The build validates coverage, file existence, integrity and unique image hashes for every solution before replacing `dist`. Adding or changing a solution requires reviewing its individual brief and cover. Category artwork and its original prompts remain in `public/images/<area-slug>.jpg` and `data/artwork-prompts.json`.

Image dimensions are reserved before loading, and thumbnails load lazily. The sticky filter panel keeps the same dimensions at every scroll position, with solid backgrounds and stationary hover highlights to avoid scroll anchoring and repaint flicker.

## Where the content comes from

The 83 solutions are Global Solutions Lab reports from the [Global Solutions Database](https://designsciencelab.com/global-solutions-database/), published there as PDFs. One entry in that database has no PDF and is left out.

| File | What it is | Edit by hand? |
| --- | --- | --- |
| `data/library.json` | The text of every solution: summary, sections, blocks, notes. | Rarely. Regenerate it with the tools below. |
| `data/editorial.json` | Title, subtitle, area, extra areas, SDGs, authors and (optionally) the address slug of each solution, keyed by database id. Areas use the database's own "General Area" list. | **Yes.** Retagging is a one-line change. |
| `data/beyond.json` | The outside libraries at the foot of the page. | Yes. |
| `data/e4c/` | The E4C guide: `e4c.json` holds the sectors, chapters and introductions; `<sector>.txt` holds one product per line as `slug|name|chapter>category|maker|price|regions|sdgs|flags|summary` (flags: O open source, X discontinued, S data coming soon, T third-party tested, P philanthropic). Names, makers, prices, regions, SDGs and flags are E4C's; summaries are ours. | When E4C adds or retires products. Summaries must stay in our own words. The build refuses a line with the wrong number of fields, an unknown chapter, or a product listed twice. |
| `data/granary/` | The Granary guide: `granary.json` holds the source, the six axes with our introductions, the short names of the 30 key objectives and the four kinds of bank; `solutions.txt` holds one priority solution per line as `axis|objective|case studies|path under /our-work/action-agenda/|name|summary`; `banks.txt` one bank per line as `axis|kind|name|organisation|url|summary` (kind: D, C, G or N), listed once under the axis it serves most. Names, links and axes are the Granary's; summaries are ours. Duplicate banks in the source are merged, and a few broken links are repaired. | When the Granary adds solutions or banks. Summaries must stay in our own words. The build refuses a line with the wrong number of fields, an unknown axis, objective or kind, or a bank without a full URL. |
| `data/undp/` | The UNDP guide: `undp.json` holds the source, the ten themes with our introductions and short labels, and the regions each place belongs to; `items.txt` holds one post per line as `theme|place|type|date|path on undp.org|title|summary` (theme: C, N, E, F, H, L, Y, G, D or M). Titles, places, types, dates and links are UNDP's; summaries and themes are ours. Duplicates and second-language copies are left out, as is one page that no longer opens. | When UNDP tags new posts. Summaries must stay in our own words. The build refuses a line with the wrong number of fields, an unknown theme or place, a bad date, or a post listed twice. |
| `data/drawdown.json` | The Drawdown guide: chapters, and for each Explorer solution its verdict, figures (read from drawdown.org/explorer) and our summary. An entry with `guide` in `beyond.json` links to it. | When Drawdown updates the Explorer. Summaries must stay in our own words; never paste Drawdown's text. The build refuses an entry with an unknown chapter or verdict. |
| `data/gsl-reports-raw.json.gz` | The PDFs' text with positions and fonts, as pdf.js reads it. | No. |
| `tools/fixes.json` | Fixes for the few reports whose layout the parser can't read (side-by-side quotes, author lists set as body text). | When needed. |

The text is the authors' own. The conversion repairs layout only: words that justified type split apart, hyphenation, running heads, page numbers and footnotes. It doesn't rewrite anything. Figures and tables can't be converted, so each one appears as a card linking to its page in the original PDF.

### Regenerating the text

```bash
# 1. In a browser on https://designsciencelab.com/global-solutions-database/,
#    paste tools/extract-in-browser.js into the console. It downloads
#    gsl-reports-raw.json.gz; move it to solutions/data/.
# 2. From the solutions/ folder (needs: pip install wordfreq):
python3 tools/parse.py && python3 tools/normalize.py
# 3. Rebuild:
npm run solutions:build
```

### Adding solutions later

Add an entry to `data/library.json` in the same shape:

```jsonc
{
  "id": 3001,                       // any unique number
  "title": "…", "subtitle": null,
  "authors": [{ "name": "…", "from": "Kenya" }],
  "summary": "…",                   // shown as "In brief"; may be null
  "epigraph": null, "credit": null,
  "sections": [
    { "id": "present-state", "h": "Present State", "kind": "problem",   // kind: problem | preferred | strategy | cost | implementation | impact | conclusion | other | intro
      "blocks": [ { "t": "p", "x": "…" }, { "t": "li", "x": "…", "lvl": 0 }, { "t": "h3", "x": "…" } ] }
  ],
  "notes": [{ "n": "1", "x": "…" }], "refs": [],
  "pdf": "https://…", "pages": 12, "words": 2400, "minutes": 10
}
```

Then give it an area and SDGs in `data/editorial.json` and rebuild. Solutions written on the platform can come in the same way: a solution's steps map onto these sections.

## The library in the AI assistants

Every build also writes `functions/data/ai-library.json`: the reports (an overview plus one passage per section) and every entry of the reading guides — Drawdown, Engineering for Change, the Granary of Solutions, UNDP Accelerator Labs and the other libraries — each in our own words, with a link to its place on our site. About 2,800 records, under 2 MB. Ask Bucky, the other guides, the AI members of discussion rooms and the solution evaluator draw on it.

How it works, in `functions/src/ai-library.ts` and `functions/src/chat-library.ts`:

- **Finding entries.** For each message the server searches the corpus in memory (BM25 with a light stemmer, related words and French/Spanish bridges): about 1–2 ms, no extra AI call. The person's message leads; the solution they are working on and the previous turn only steer it. Small talk and unrelated questions find nothing, so nothing is added.
- **Offering them.** Up to five entries (three in rooms) go into the prompt as numbered references, with rules: use them only when they help, alongside Google Search, never as the only source, and cite them as `[L1]`.
- **Citations.** The server keeps only citations of entries it actually offered, renumbers them in reading order and saves the entries on the reply as `librarySources`. The chat panel, Ask Bucky and the guides' pages show them as small numbered links with a "From the Solutions Library" list; rooms and the evaluator get a plain list of links at the end.
- **Switch.** A Firestore document `aiConfig/library` turns it off: `{ "enabled": false }` everywhere, or per screen with `{ "surfaces": { "room": false } }` (`chat`, `legacy`, `room`, `evaluation`); `"limit": 3` caps the entries offered. Read once a minute; no redeploy needed.
- **Tests.** `npm --prefix functions run test:ai-library` checks retrieval on 40 real questions, off-topic questions, citations and history.

After changing the library, rebuild and redeploy functions so the assistants see the new corpus: `npm run solutions:build` (or only the corpus: `node solutions/scripts/build.mjs --ai-corpus`), then `firebase deploy --only functions`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run solutions:build` | Builds `solutions/dist`. `npm run build` and `npm start` run it too. |

In local development, `ng serve` doesn't serve folder addresses like `/solutions/climacts/`, so the Angular routes `solutions` and `solutions/:slug` hand over to the static page (see `solutions-launcher.component.ts`). In production, Hosting serves the files directly.
