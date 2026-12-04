"""Turn the raw PDF text items of the GSL reports into structured blocks.

Run from the solutions/ folder:  python3 tools/parse.py && python3 tools/normalize.py
Needs: pip install wordfreq

Input : data/gsl-reports-raw.json.gz   (pdf.js text items per page; see tools/extract-in-browser.js)
Output: data/parsed.json                (scratch, not committed: title block, blocks, notes per report)

Blocks: {t:'h2'|'h3'|'p'|'li'|'quote'|'table'|'fig', ...}
Inline footnote markers are written as ⁣n⁣ (invisible separator) and resolved later.
"""
import gzip, json, re, sys, collections, statistics
from wordfreq import zipf_frequency

FN = '\u2063'
def fam(f): return re.sub(r'^[A-Z]{6}\+', '', f or '')
BOLD = re.compile(r'Black|Bold|Heavy|Semibold|Demi', re.I)
ITAL = re.compile(r'Italic|Oblique|,It', re.I)
BULLET = re.compile(r'^([•◦▪●■▶➢➤○·]|[-–]\s)')
NUMITEM = re.compile(r'^(\d{1,2}[.)]|[a-h][.)]|\([a-h0-9]{1,2}\)|[ivx]{1,4}[.)])\s+\S')

# ---------------------------------------------------------------- lines
def make_lines(page, body_h):
    its = [dict(i) for i in page['items'] if i['s'] != '']
    for i in its:
        i['f'] = fam(i['f'])
    its.sort(key=lambda i: (i['y'], i['x']))
    rows = []
    for it in its:
        best = None
        for r in rows[-6:]:
            tol = max(1.6, min(it['h'], r['h']) * 0.3)
            if abs(r['y'] - it['y']) <= tol:
                best = r
        if best is not None:
            best['it'].append(it)
            best['h'] = max(best['h'], it['h'])
        else:
            rows.append({'y': it['y'], 'h': it['h'], 'it': [it]})
    # superscript-only rows (small digits) sit a little above the body line they belong to
    small = lambda i: i['h'] <= body_h * 0.78 and re.fullmatch(r'\s*[\d,\-–]+\s*|\s*', i['s'])
    merged = []
    for k, r in enumerate(rows):
        tiny = lambda i: i['h'] <= body_h * 0.78
        rtxt = ''.join(i['s'] for i in r['it']).strip()
        if r['it'] and rtxt and all(tiny(i) for i in r['it']) and (all(small(i) for i in r['it']) or len(rtxt) <= 4):
            nxt = next((q for q in rows[k + 1:k + 4] if 0 < q['y'] - r['y'] <= body_h * 0.75 and not all(small(i) for i in q['it'])), None)
            if nxt is not None:
                for i in r['it']:
                    i['sup'] = True if small(i) else 'inline'
                nxt['it'].extend(r['it'])
                continue
        merged.append(r)
    out = []
    for r in merged:
        r['it'].sort(key=lambda i: i['x'])
        size = collections.Counter()
        for i in r['it']:
            if i.get('sup') is None and small(i) and i['s'].strip() and any(o['h'] > i['h'] * 1.25 for o in r['it']):
                base = statistics.median([o['y'] for o in r['it'] if o['h'] > i['h'] * 1.25])
                if i['y'] > base + 0.4:
                    i['sup'] = 'inline'  # a subscript, as in CO2
                    i['s'] = i['s'].translate(str.maketrans('0123456789', '₀₁₂₃₄₅₆₇₈₉'))
                elif i['y'] < base - 0.6:
                    i['sup'] = True
            if i['s'].strip() and not i.get('sup'):
                size[(i['f'], round(i['h']))] += len(i['s'].strip())
        if not size:
            continue
        text, last, cells, gaps = '', None, [[]], []
        for i in r['it']:
            s = i['s']
            if i.get('sup') == 'inline':
                text += s.strip()
                last = i
                continue
            if i.get('sup'):
                n = re.sub(r'\D', '', s)
                if n:
                    text += f'{FN}{n}{FN}'
                last = i if last is None else last
                continue
            if last is not None and not last.get('sup'):
                gap = i['x'] - (last['x'] + last['w'])
                if gap > 14 and text.strip():
                    cells.append([])
                    gaps.append(gap)
                if gap > max(0.9, i['h'] * 0.13) and not text.endswith(' ') and not s.startswith(' '):
                    text += ' '
            elif last is not None and last.get('sup') and not text.endswith(' ') and not s.startswith(' '):
                gap = i['x'] - (last['x'] + last['w'])
                if gap > 0.9:
                    text += ' '
            text += s
            cells[-1].append(s)
            last = i
        (f, h), _ = size.most_common(1)[0]
        bold_chars = sum(v for (ff, hh), v in size.items() if BOLD.search(ff))
        ital_chars = sum(v for (ff, hh), v in size.items() if ITAL.search(ff))
        tot = sum(size.values())
        real = [i for i in r['it'] if not i.get('sup') and i['s'].strip()]
        x0 = real[0]['x'] if real else r['it'][0]['x']
        x1 = max(i['x'] + i['w'] for i in real) if real else x0
        out.append({
            'y': r['y'], 'x': x0, 'x2': x1, 'h': h, 'f': f,
            't': re.sub(r'[ \t ]+', ' ', text).strip(),
            'bold': bold_chars / tot > 0.8, 'ital': ital_chars / tot > 0.8,
            'lead_bold': bool(real) and BOLD.search(real[0]['f']) is not None,
            'cells': [re.sub(r'\s+', ' ', ''.join(c)).strip() for c in cells if ''.join(c).strip()],
        })
    return out

# ---------------------------------------------------------------- text helpers
def dehyphen(a, b):
    """Join a line ending in a hyphen with the next one."""
    m = re.search(r'([A-Za-z]+)-$', a)
    n = re.match(r'([a-z]+)', b)
    if not m or not n:
        return a + ' ' + b
    left, right = m.group(1), n.group(1)
    joined = left + right
    if zipf_frequency(joined.lower(), 'en') >= max(1.5, zipf_frequency(f'{left}-{right}'.lower(), 'en')):
        return a[:-1] + b
    return a + b

def join_lines(lines):
    out = ''
    for t in lines:
        t = t.strip()
        if not out:
            out = t
        elif out.endswith('-') and not out.endswith(' -') and not out.endswith('--'):
            out = dehyphen(out, t)
        elif re.search(r'(https?://|www\.)\S*$', out) and not re.match(r'[A-Z][a-z]+\s', t) and (out.endswith(('/', '-', '_', '.', '=', '?', '&')) or re.match(r'^[\w%#=&]*[\-/.?_][\w\-/.%#?=&]*(\s|$)', t)):
            out = out + t
        else:
            out = out + ' ' + t
    return out

SMALLCAPS_FIX = re.compile(r'\b([A-Za-z])\s([a-z]{1,})\b')
def smallcaps(t):
    """Text set in a small-caps font comes out as 'lEvEraging tEchnology'. Lowercase and title-case it."""
    words = t.lower().split()
    small = {'a', 'an', 'and', 'the', 'of', 'for', 'in', 'on', 'to', 'by', 'with', 'into', 'from', 'at', 'or', 'via'}
    return ' '.join(w if (k and w in small) else w[:1].upper() + w[1:] for k, w in enumerate(words))

def norm(s):
    return re.sub(r'[^a-z0-9]', '', s.lower())

# ---------------------------------------------------------------- parse one report
CANON = [
    ('summary', r'^(strategic summary|overview/?summary|summary of strategy|executive summary|abstract)\b'),
    ('notes', r'^(end ?notes|references|sources|bibliography|works cited|notes|citations)\b'),
    ('problem', r'(problem state|present state|current state|introduction|background|the problem|overview|why )'),
    ('preferred', r'(preferred state|vision|goals?\b|where we want)'),
    ('cost', r'(cost|budget|funding|financ|resources needed|needed resources|what help is needed|investment)'),
    ('implementation', r'(implement|timeline|next steps|action plan|phase|pilot|prototype|roll ?out|startup|start-up|case study|replication|scal)'),
    ('impact', r'(impact|benefit|result|outcome|effects|advantages|strengths|challenges|limitations)'),
    ('conclusion', r'(conclusion|summary|the future|final thoughts|closing)'),
    ('strategy', r'(strateg|plan\b|how do we|how it works|solution|approach|design)'),
]
def canon(h):
    s = h.lower()
    for k, rx in CANON:
        if re.search(rx, s):
            return k
    return None

def parse(rec):
    pages = rec['pages']
    sizes = collections.Counter()
    fonts = collections.Counter()
    for p in pages:
        for i in p['items']:
            if i['s'].strip():
                sizes[round(i['h'])] += len(i['s'])
                fonts[fam(i['f'])] += len(i['s'])
    body_h = sizes.most_common(1)[0][0]
    body_fonts = {f for f, n in fonts.items() if n > 0.04 * sum(fonts.values()) and not BOLD.search(f)}
    book = pages[0]['w'] < 500

    # ---- lines for every page, with page index
    L = []
    for pi, p in enumerate(pages):
        lines = make_lines(p, body_h)
        H, W = p['h'], p['w']
        # running headers / page numbers
        keep = []
        for k, l in enumerate(lines):
            t = l['t']
            top = l['y'] < (60 if book else 70)
            bottom = l['y'] > H - (40 if book else 60)
            if (top or bottom) and (re.fullmatch(r'\d{1,3}', t) or (l['h'] < body_h - 1.5 and (top or re.search(r'\d', t))) or re.search(r'(?i)^(\d+\s+)?(part|s\s?t\s?r\s?a\s?t\s?e\s?g|design science|global solutions lab)', t.replace(' ', ' ')) and l['h'] <= body_h):
                continue
            if bottom and re.fullmatch(r'(?i)(page\s*)?\d{1,3}(\s*of\s*\d+)?', t):
                continue
            l['pi'] = pi
            l['W'] = W
            l['H'] = H
            keep.append(l)
        L.append(keep)

    # ---- footnotes: small text at the bottom of the page that starts with a number
    notes = {}
    body_lines = []
    last_note = None
    for pi, lines in enumerate(L):
        cut = None
        for k in range(len(lines)):
            l = lines[k]
            if l['h'] <= body_h - 0.6 and l['y'] > l['H'] * 0.35 and k > 0:
                rest = lines[k:]
                if all(q['h'] <= body_h - 0.6 or re.fullmatch(r'\d{1,3}', q['t']) for q in rest) and (re.match(r'^\d{1,3}\s*\S', l['t']) or (last_note is not None and k == len([x for x in lines if x['h'] > body_h - 0.6 or x is l]) - 1)):
                    # a footnote block must start with a number, or continue the last note at the very top of the block
                    if re.match(r'^\d{1,3}\s*\S', l['t']) or (last_note is not None and l['y'] - lines[k - 1]['y'] > body_h * 1.4):
                        cut = k
                        break
        if cut is not None:
            cur = None
            for q in lines[cut:]:
                if re.fullmatch(r'\d{1,3}', q['t']):
                    continue
                m = re.match(r'^(\d{1,3})\s*(.*)$', q['t'])
                if m and (cur is None or q['x'] <= cur['x'] + 2) and int(m.group(1)) < 400:
                    cur = {'n': m.group(1), 'lines': [m.group(2)], 'x': q['x']}
                    notes.setdefault(m.group(1), cur)
                    last_note = cur
                elif cur is not None:
                    cur['lines'].append(q['t'])
                elif last_note is not None:
                    last_note['lines'].append(q['t'])
            body_lines.extend(lines[:cut])
        else:
            body_lines.extend(lines)

    # ---- title block on the first page
    first = [l for l in body_lines if l['pi'] == 0]
    title_lines, by_line, k = [], None, 0
    for k, l in enumerate(first[:14]):
        if re.match(r'^(By|by)[:\s]', l['t']):
            by_line = k
            break
    title_block = []
    if by_line is not None:
        title_block = first[:by_line]
        # author lines: same font as the by-line, until a gap
        j = by_line + 1
        def namey(t):
            toks = [w for w in re.split(r'[\s,]+', re.sub(r'\([^)]*\)', '', t)) if w and w not in ('and', '&', 'de', 'da', 'van', 'von', 'del', 'la', 'le', 'al', 'el', 'bin', 'ibn')]
            caps = sum(1 for w in toks if w[:1].isupper() or w[:1] in '“"')
            return toks and caps / len(toks) >= 0.75 and len(toks) <= 16 and not re.search(r'[a-z]{3,}\.$', t)
        while j < len(first) and first[j]['y'] - first[j - 1]['y'] < first[by_line]['h'] * 1.9 and not re.match(r'(?i)strategic summary', first[j]['t']) and (re.search(r'(,|\band|&)\s*$', first[j - 1]['t']) or namey(first[j]['t'])):
            j += 1
        drop = {id(x) for x in first[:j]}
    else:
        j = 0
        while j < len(first) and j < 8 and (first[j]['h'] >= body_h + 3 or (first[j]['t'].upper() == first[j]['t'] and len(first[j]['t']) > 3)):
            j += 1
        title_block = first[:j]
        drop = {id(x) for x in first[:j]}
    body_lines = [l for l in body_lines if id(l) not in drop]
    tb_text = ' '.join((smallcaps(l['t']) if (re.search(r'SC|Stencil-SC', l['f']) or re.search(r'[a-z][A-Z]', l['t'])) else l['t']) for l in title_block)

    # ---- classify and build blocks
    left = statistics.mode([round(l['x']) for l in body_lines if l['h'] == body_h] or [72])
    _x2 = sorted(round(l['x2']) for l in body_lines if l['h'] == body_h) or [400]
    right = statistics.mode(_x2[len(_x2) // 3:]) if len(_x2) > 6 else _x2[-1]

    def headingish(l):
        t = l['t']
        bigger = l['h'] >= body_h + 1.5
        if not (l['bold'] or bigger) or len(t) >= 110 or BULLET.match(t) or t.startswith(('“', '"')) or t.endswith(','):
            return False
        if re.match(r'(?i)^(figure|fig\.|table|chart|source)\s*\d*', t) or re.match(r'^[\d$.,%\s—–-]+$', t):
            return False
        return True

    def numeric(t):
        toks = t.split()
        if len(toks) < 3:
            return False
        num = sum(1 for w in toks if re.fullmatch(r'[\d$€£%.,:;()/—–\-+x]+|n/?a|yes|no|—', w, re.I))
        return num / len(toks) >= 0.5

    # graphic lines: text drawn inside tables and diagrams
    def graphic(l, k):
        t = l['t']
        if (l['f'] in body_fonts or ITAL.search(l['f'])) and l['x2'] >= right - 3 and len(t) >= 18 and not numeric(t) and (len(l['cells']) < 2 or sum(len(c) for c in l['cells']) / len(l['cells']) > 6):
            return False  # prose wrapping around a picture
        if len(l['cells']) >= 3 and len(t) < 220:
            return True
        if len(l['cells']) == 2 and (headingish(l) or len(t) < 70) and not re.search(r'[.!?]$', t):
            return True
        if numeric(t) and len(t) < 120:
            return True
        if l['f'] not in body_fonts and not ITAL.search(l['f']) and not headingish(l) and len(t) < 70 and not re.search(r'[.!?:]$', t) and not BULLET.match(t):
            return True
        if l['x'] > left + 60 and len(t) < 45 and not t.startswith(('“', '"', '—', '–')) and not re.search(r'[.!?”"]$', t) and l['h'] <= body_h + 1:
            return True
        return False

    G = [graphic(l, k) for k, l in enumerate(body_lines)]
    # absorb short label lines sandwiched between graphic lines on the same page
    for k in range(1, len(body_lines) - 1):
        l = body_lines[k]
        if not G[k] and len(l['t']) < 50 and not re.search(r'[.!?]$', l['t']):
            a = next((j for j in range(k - 1, max(-1, k - 3), -1) if G[j]), None)
            b = next((j for j in range(k + 1, min(len(G), k + 3)) if G[j]), None)
            if a is not None and b is not None and body_lines[a]['pi'] == l['pi'] == body_lines[b]['pi']:
                G[k] = True
    # a lone graphic line in running prose is not a graphic
    for k in range(len(G)):
        if G[k]:
            near = [j for j in range(max(0, k - 2), min(len(G), k + 3)) if j != k and G[j] and body_lines[j]['pi'] == body_lines[k]['pi']]
            if not near and len(body_lines[k]['cells']) < 3 and not numeric(body_lines[k]['t']):
                G[k] = False

    blocks = []
    para = None

    def close():
        nonlocal para
        if para:
            txt = join_lines(para['lines'])
            if txt.strip():
                b = {'t': para['t'], 'x': txt.strip(), 'pg': para['pg'] + 1}
                if para['t'] == 'li':
                    b['lvl'] = para.get('lvl', 0)
                if para.get('ital'):
                    b['ital'] = True
                blocks.append(b)
        para = None

    prev = None
    gstart = None

    for idx, l in enumerate(body_lines):
        t = re.sub(r'\s*_{3,}\s*', ' ', l['t']).strip()
        if not t:
            continue
        l['t'] = t
        if G[idx]:
            close()
            if not (blocks and blocks[-1]['t'] == 'fig' and blocks[-1].get('auto') and blocks[-1]['pg'] == l['pi'] + 1):
                blocks.append({'t': 'fig', 'auto': True, 'kind': 'table' if (numeric(t) or len(l['cells']) >= 3) else 'figure', 'pg': l['pi'] + 1, 'x': ''})
            elif numeric(t) or len(l['cells']) >= 3:
                blocks[-1]['kind'] = 'table'
            prev = l
            continue
        if para and para['t'] == 'quote' and prev is not None and prev['pi'] == l['pi'] and l['y'] - prev['y'] < max(l['h'], prev['h']) * 1.9:
            para['lines'].append(t)
            prev = l
            if re.search(r'[”"]', t):
                close()
            continue
        is_body_font = l['f'] in body_fonts or ITAL.search(l['f']) or l['bold']
        heading = headingish(l)
        bigger = l['h'] >= body_h + 1.5
        lvl = 3
        if heading:
            c = canon(t)
            lvl = 2 if (l['h'] >= body_h + 3.5 or (bigger and (c or len(t) < 45)) or (not book and c and len(t) < 45 and not re.match(r'^(\d+[.)]|[IVX]+\.)\s', t))) else 3
        cap = re.match(r'(?i)^(figure|fig\.|chart|table|image|photo|illustration|map|graph|diagram)\s*\d+[a-z]?\b\s*[:.\-–—]?\s*', t)
        if cap or re.match(r'(?i)^source[s]?\s*:', t):
            close()
            # captions can run over two lines
            if blocks and blocks[-1]['t'] == 'fig' and blocks[-1]['pg'] == l['pi'] + 1 and not blocks[-1]['x']:
                blocks[-1]['x'] = t
            elif blocks and blocks[-1]['t'] == 'fig' and blocks[-1]['pg'] == l['pi'] + 1 and re.match(r'(?i)^source', t):
                blocks[-1]['src'] = t
            else:
                blocks.append({'t': 'fig', 'kind': 'table' if re.match(r'(?i)table', t) else 'figure', 'pg': l['pi'] + 1, 'x': t})
            prev = l
            l['_cap'] = True
            continue
        if prev is not None and prev.get('_cap') and blocks and blocks[-1]['t'] == 'fig' and prev['pi'] == l['pi'] and 0 < l['y'] - prev['y'] < prev['h'] * 1.5 and (l['f'] == prev['f'] and l['h'] == prev['h']) and not heading:
            blocks[-1]['x'] = join_lines([blocks[-1]['x'], t])
            l['_cap'] = True
            prev = l
            continue
        if not is_body_font and not heading and l['h'] <= body_h - 1.5:
            prev = l
            continue
        if heading:
            close()
            if blocks and blocks[-1]['t'] in ('h2', 'h3') and prev is not None and prev.get('_head') and l['pi'] == prev['pi'] and 0 < l['y'] - prev['y'] < l['h'] * 1.9 and abs(l['h'] - prev['h']) < 1:
                blocks[-1]['x'] = join_lines([blocks[-1]['x'], t])
            else:
                blocks.append({'t': f'h{lvl}', 'x': t, 'pg': l['pi'] + 1, 'sty': (l['f'], l['h'])})
            l['_head'] = True
            prev = l
            continue
        # quotes / epigraphs
        if t.startswith(('“', '"')) and (l['ital'] or l['f'] not in body_fonts or l['h'] > body_h or l['x'] > left + 10 or (prev is not None and prev.get('_head'))):
            close()
            para = {'t': 'quote', 'lines': [t], 'pg': l['pi']}
            prev = l
            if re.search(r'[”"]\W{0,3}$', t) and len(t) > 2:
                close()
            continue
        if blocks and blocks[-1]['t'] == 'quote' and para is None and (re.match(r'^[—–-]\s*\S', t) or (l['x'] > left + 40 and len(t) < 70)):
            blocks[-1]['cite'] = re.sub(r'^[—–-]\s*', '', t)
            prev = l
            continue
        bm = BULLET.match(t)
        nm = NUMITEM.match(t)
        if not nm and re.match(r'^\d{1,3}\s+\S', t):
            nxt = body_lines[idx + 1] if idx + 1 < len(body_lines) else None
            if nxt is not None and nxt['pi'] == l['pi'] and nxt['x'] > l['x'] + 8 and nxt['y'] - l['y'] < l['h'] * 1.6:
                nm = True  # a hanging-indent note: '12 Author. Title…'
        if bm or (nm and (l['x'] > left + 3 or l['lead_bold'] or (prev is not None and prev.get('_li')))):
            close()
            txt = t[len(bm.group(0)):].strip() if bm else t
            para = {'t': 'li', 'lines': [txt], 'pg': l['pi'], 'x': l['x'], 'lvl': 1 if l['x'] > left + 20 else 0}
            l['_li'] = True
            prev = l
            continue
        new = False
        if para is None:
            new = True
        elif prev is not None and prev['pi'] == l['pi']:
            gap = l['y'] - prev['y']
            if gap > max(l['h'], prev['h']) * 1.75:
                new = True
            elif para['t'] == 'li':
                if l['x'] >= para['x'] + 5:
                    new = False
                elif para['x'] <= left + 3 and abs(l['x'] - para['x']) < 3 and not (prev['x2'] < right - 40 and re.search(r'[.!?:”"]$', prev['t'])):
                    new = False
                else:
                    new = True
            elif l['x'] > left + 4 and l['x'] < left + 30 and prev['x'] <= left + 4:
                new = True
            elif prev['x2'] < right - 40 and re.search(r'[.!?:”"]$', prev['t']):
                new = True
        else:
            if prev is not None and (re.search(r'[.!?:”"]$', prev['t']) and (prev['x2'] < right - 30 or l['x'] > left + 4)):
                new = True
            elif para and para['t'] == 'li' and l['x'] < para['x'] + 5:
                new = True
        if para and para['t'] == 'li' and not new:
            para['lines'].append(t)
            prev = l
            continue
        if new:
            close()
            para = {'t': 'p', 'lines': [t], 'pg': l['pi']}
            if l['ital']:
                para['ital'] = True
        else:
            para['lines'].append(t)
            if not l['ital']:
                para.pop('ital', None)
        prev = l
    close()

    # heading levels by style: the style that carries most method headings
    # (Present State, Strategy, Cost...) is the section style.
    hits = collections.Counter(tuple(b['sty']) for b in blocks if b['t'] in ('h2', 'h3') and canon(b['x']) and len(b['x']) < 60)
    if hits:
        top = hits.most_common(1)[0][0]
        for b in blocks:
            if b['t'] in ('h2', 'h3'):
                sty = tuple(b['sty'])
                b['t'] = 'h2' if (sty == top or sty[1] >= top[1] + 1.5 or (abs(sty[1] - top[1]) < 0.6 and bool(BOLD.search(sty[0])) == bool(BOLD.search(top[0])) and re.sub(r'LT|MT|PS', '', sty[0]).split('-')[0] == re.sub(r'LT|MT|PS', '', top[0]).split('-')[0])) else 'h3'
    for b in blocks:
        sty = b.pop('sty', None)
        if b['t'] in ('h2', 'h3') and not canon(b['x']):
            x = b['x']
            if len(x) > 75 or re.search(r'[.;]$', x):
                b['t'] = 'li' if NUMITEM.match(x) else 'p'
                b['lead'] = True
                if b['t'] == 'li':
                    b['lvl'] = 0
            elif x.endswith(':') and len(x) < 60:
                b['t'] = 'h4'

    # merge figure placeholders that follow each other on the same page
    merged = []
    for b in blocks:
        if b['t'] == 'fig' and merged and merged[-1]['t'] == 'fig' and merged[-1]['pg'] == b['pg'] and (merged[-1].get('auto') or b.get('auto')) and not (merged[-1]['x'] and b['x']):
            m = merged[-1]
            m['x'] = m['x'] or b['x']
            if b.get('kind') == 'table':
                m['kind'] = 'table'
            m['auto'] = m.get('auto') and b.get('auto')
            continue
        merged.append(b)
    blocks = merged

    # ---- notes text
    note_list = []
    for n, v in sorted(notes.items(), key=lambda kv: int(kv[0])):
        txt = join_lines(v['lines']).strip()
        if txt:
            note_list.append({'n': n, 'x': txt})
    return {
        'id': rec['id'], 'wpTitle': rec['title'], 'author': rec['author'], 'published': rec['published'],
        'media': rec['media'], 'numPages': rec.get('numPages'), 'pageSize': [pages[0]['w'], pages[0]['h']],
        'bodySize': body_h, 'titleBlock': tb_text, 'blocks': blocks, 'notes': note_list,
    }

if __name__ == '__main__':
    raw = json.load(gzip.open('data/gsl-reports-raw.json.gz'))
    out = []
    for rec in raw:
        if not rec['pages']:
            print('skip (no pdf):', rec['id'], rec['title'], file=sys.stderr)
            continue
        out.append(parse(rec))
    json.dump(out, open('data/parsed.json', 'w'), ensure_ascii=False, indent=0)
    print('parsed', len(out))
