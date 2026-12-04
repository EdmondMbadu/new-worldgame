"""Normalize parsed GSL reports into the library's content model.

Input : data/parsed.json, tools/fixes.json (fixes for layouts the parser cannot read)
Output: data/library.json  (every solution's text, structured; the page build reads this)

Titles, areas and SDGs are not set here: the build applies data/editorial.json on top.
"""
import json, re, sys, collections, unicodedata
from wordfreq import zipf_frequency

FN = '\u2063'
sys.path.insert(0, 'tools')
from parse import canon, NUMITEM  # noqa: E402

def zipf(w):
    return zipf_frequency(w.lower(), 'en')

SINGLE_OK = {'a', 'i', 'o'}
def is_word(w):
    core = re.sub(r'^[^\w]+|[^\w]+$', '', w)
    if not core:
        return True
    if re.search(r'\d', core):
        return True
    if len(core) == 1:
        return core.lower() in SINGLE_OK
    return zipf(core) >= 2.2 or core.isupper()

def fix_splits(text):
    """Rejoin words that justified typesetting split apart: 'c ome s f rom' -> 'comes from'."""
    toks = text.split(' ')
    out = []
    i = 0
    while i < len(toks):
        merged = False
        for span in (4, 3, 2):
            if i + span > len(toks):
                continue
            parts = toks[i:i + span]
            if any(not re.fullmatch(r'[A-Za-z’\']+[.,;:!?)”"]?', p) for p in parts[:-1]) or not re.fullmatch(r'[A-Za-z’\']+[.,;:!?)”"]*', parts[-1]):
                continue
            if any(re.search(r'[.,;:!?)”"]$', p) for p in parts[:-1]):
                continue
            joined = ''.join(parts)
            core = re.sub(r'[^A-Za-z’\']+$', '', joined)
            if len(core) < 3:
                continue
            if all(is_word(p) for p in parts):
                continue
            if zipf(core) >= 3.0 and not (parts[0][0].isupper() and parts[1][:1].isupper()):
                out.append(joined)
                i += span
                merged = True
                break
        if not merged:
            out.append(toks[i])
            i += 1
    return ' '.join(out)

def clean(t):
    if not t:
        return t
    t = unicodedata.normalize('NFC', t)
    t = t.replace('­', '').replace('ﬁ', 'fi').replace('ﬂ', 'fl').replace('', '')
    t = re.sub(r'[\u0000-\u0008\u000b-\u001f]', '', t)
    t = re.sub(r'\s+', ' ', t)
    t = fix_splits(t)
    t = re.sub(r'\b(By|by|In|in|Until|until)(\d{4})\b', r'\1 \2', t)
    t = re.sub(r'\s+([,.;:!?%)\]])', r'\1', t)
    t = re.sub(r'([(\[“])\s+', r'\1', t)
    t = re.sub(r'\s+”', '”', t)
    t = re.sub(r'“\s+', '“', t)
    t = re.sub(r'(\w) ’(\w)', r'\1’\2', t)
    t = re.sub(r'(\w)’ (s|t|re|ve|ll|d|m)\b', r'\1’\2', t)
    t = re.sub(r'\$ (\d)', r'$\1', t)
    t = re.sub(r'(\d) %', r'\1%', t)
    t = re.sub(r'\s*—\s*', '—', t)
    t = re.sub(r'\.{4,}', '…', t)
    return t.strip()

def slugify(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    s = re.sub(r'[^a-zA-Z0-9]+', '-', s.lower()).strip('-')
    return re.sub(r'-{2,}', '-', s)[:64].strip('-')

def parse_authors(s):
    s = clean(s or '')
    s = re.sub(r'^(By|by)[:\s]+', '', s).strip().rstrip('.')
    if not s:
        return []
    # split on commas / "and" that are outside parentheses
    parts, depth, cur = [], 0, ''
    i = 0
    while i < len(s):
        ch = s[i]
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if depth == 0 and (ch in ',;' or s[i:i + 5] == ' and ' or s[i:i + 3] == ' & '):
            parts.append(cur)
            cur = ''
            i += 5 if s[i:i + 5] == ' and ' else (3 if s[i:i + 3] == ' & ' else 1)
            continue
        cur += ch
        i += 1
    parts.append(cur)
    out = []
    for p in parts:
        p = p.strip()
        if not p or re.fullmatch(r'(M\.?D\.?|Ph\.?D\.?|Jr\.?|Sr\.?)', p):
            if p and out:
                out[-1]['name'] += ', ' + p
            continue
        m = re.match(r'^(.*?)\s*\(([^)]*)\)\s*$', p)
        if m:
            out.append({'name': m.group(1).strip(), 'from': m.group(2).strip()})
        else:
            out.append({'name': p})
    return out

def run(parsed, editorial):
    ed = editorial['solutions']
    library = []
    for r in parsed:
        e = ed.get(str(r['id']), {})
        if e.get('skip'):
            continue
        blocks = [dict(b) for b in r['blocks']]
        for b in blocks:
            if 'x' in b:
                b['x'] = clean(b['x'])
            if b.get('cite'):
                b['cite'] = clean(b['cite'])
            if b['t'] == 'table':
                b['rows'] = [[clean(c) for c in row] for row in b['rows']]

        # ---- endnotes written as a section
        notes = {n['n']: clean(n['x']) for n in r['notes']}
        refs = []
        keep = []
        in_notes = False
        cur = None
        for b in blocks:
            if b['t'] in ('h2', 'h3') and canon(b['x']) == 'notes' and len(b['x']) < 40:
                in_notes = True
                cur = None
                continue
            if in_notes and b['t'] == 'h2':
                in_notes = False
            if in_notes:
                if b['t'] in ('p', 'li', 'h3', 'h4', 'quote'):
                    x = b.get('x', '')
                    m = re.match(r'^(\d{1,3})[.)]?\s+(.*)$', x)
                    if m:
                        cur = m.group(1)
                        notes.setdefault(cur, m.group(2))
                    elif cur is not None and b['t'] != 'li':
                        notes[cur] = notes[cur] + ' ' + x
                    else:
                        refs.append(x)
                continue
            keep.append(b)
        blocks = keep

        # endnotes set as one run of text: split them at the next number in sequence
        for n in sorted(list(notes), key=int):
            cur_n = n
            while True:
                nxt = str(int(cur_n) + 1)
                if nxt in notes:
                    break
                m = re.search(rf'(?:^|\s){nxt}\.?\s+(?=[A-Z“"‘(])', notes[cur_n])
                if not m or m.start() < 8:
                    break
                notes[nxt] = notes[cur_n][m.end():].strip()
                notes[cur_n] = notes[cur_n][:m.start()].strip()
                cur_n = nxt

        # ---- footnote markers: keep the ones that resolve, drop the rest
        used = []
        def mark(m):
            n = m.group(1)
            if n in notes:
                if n not in used:
                    used.append(n)
                return f'{FN}{n}{FN}'
            return ''
        for b in blocks:
            if 'x' in b:
                b['x'] = re.sub(f'{FN}(\\d+){FN}', mark, b['x']).strip()
                b['x'] = re.sub(r'\s+([,.;:])', r'\1', b['x'])
                b['x'] = re.sub(f'\\s+({FN}\\d+{FN})', r'\1', b['x'])
        note_list = [{'n': n, 'x': notes[n]} for n in sorted(notes, key=int)]

        # ---- strategic summary
        summary = None
        for k, b in enumerate(blocks[:8]):
            if b['t'] == 'p' and re.match(r'(?i)^str\w*\s+summary\s*[:.\-–—]', b['x']):
                summary = re.sub(r'(?i)^str\w*\s+summary\s*[:.\-–—]\s*', '', b['x'])
                j = k + 1
                # the summary may run over a few paragraphs set in italics
                while j < len(blocks) and blocks[j]['t'] == 'p' and blocks[j].get('ital') and b.get('ital'):
                    summary += '\n\n' + blocks[j]['x']
                    j += 1
                del blocks[k:j]
                break
            if b['t'] in ('h2', 'h3') and canon(b['x']) == 'summary':
                j = k + 1
                parts = []
                while j < len(blocks) and blocks[j]['t'] in ('p',):
                    parts.append(blocks[j]['x'])
                    j += 1
                if parts:
                    summary = '\n\n'.join(parts)
                    del blocks[k:j]
                break
        summary = e.get('summary', summary)

        # ---- editorial fixes for layouts the parser cannot read
        credit = None
        epigraph = e.get('epigraph')
        if e.get('dropIntro') or e.get('creditFromIntro'):
            k = 0
            while k < len(blocks) and blocks[k]['t'] != 'h2':
                k += 1
            if e.get('creditFromIntro'):
                credit = ' '.join(b['x'] for b in blocks[:k] if b.get('x'))
                credit = credit[:1].upper() + credit[1:]
            del blocks[:k]
        if e.get('dropLeadingQuotes'):
            while blocks and (blocks[0]['t'] == 'quote' or (blocks[0]['t'] == 'p' and re.search(r'^[a-z]|”\s*$|^—', blocks[0]['x']) and len(blocks[0]['x']) < 260)):
                blocks.pop(0)
        if epigraph is None and blocks and blocks[0]['t'] == 'quote' and re.match(r'^[“"][A-Z]', blocks[0]['x']) and re.search(r'[”"]\W{0,2}$', blocks[0]['x']):
            epigraph = {'x': blocks[0]['x'], 'cite': blocks[0].get('cite')}
            blocks.pop(0)
            if blocks and blocks[0]['t'] == 'p' and re.match(r'^[—–-]\s*\S', blocks[0]['x']) and len(blocks[0]['x']) < 80 and not epigraph['cite']:
                epigraph['cite'] = re.sub(r'^[—–-]\s*', '', blocks.pop(0)['x'])

        # ---- the tail of a long author list can slip past the by-line
        au = norm(r['author'])
        while blocks and blocks[0]['t'] == 'p' and len(norm(blocks[0]['x'])) > 8 and norm(blocks[0]['x']) in au:
            blocks.pop(0)

        # ---- repair paragraphs that a page break or a picture cut in two
        fixed = []
        for b in blocks:
            if b['t'] == 'p' and re.match(r'^[a-z(]', b['x']) and not re.match(r'^(i{1,3}|iv|v|vi{0,3})[.)]\s', b['x']):
                k = len(fixed) - 1
                while k >= 0 and fixed[k]['t'] == 'fig' and len(fixed) - k <= 2:
                    k -= 1
                if k >= 0 and fixed[k]['t'] in ('p', 'li') and not re.search(r'[.!?”"]$', fixed[k]['x']):
                    fixed[k]['x'] = fixed[k]['x'] + ' ' + b['x']
                    continue
            fixed.append(b)
        blocks = fixed
        # runs of short unpunctuated lines are lists whose bullets were drawn as pictures
        k = 0
        while k < len(blocks):
            j = k
            while j < len(blocks) and blocks[j]['t'] == 'p' and len(blocks[j]['x']) < 70 and not re.search(r'[.!?]$', blocks[j]['x']) and not blocks[j]['x'].endswith(':'):
                j += 1
            if j - k >= 2:
                for q in range(k, j):
                    blocks[q]['t'] = 'li'
                    blocks[q]['lvl'] = 0
                k = j
            else:
                k += 1

        # ---- drop empty headings, figure placeholders without anything around them
        clean_blocks = []
        for k, b in enumerate(blocks):
            if b['t'] in ('h2', 'h3', 'h4') and not b['x'].strip():
                continue
            clean_blocks.append(b)
        blocks = clean_blocks

        # ---- sections
        sections = []
        cur = {'h': None, 'kind': 'intro', 'blocks': []}
        for b in blocks:
            if b['t'] == 'h2':
                if cur['blocks'] or cur['h']:
                    sections.append(cur)
                cur = {'h': b['x'], 'kind': canon(b['x']) or 'other', 'blocks': [], 'pg': b['pg']}
            else:
                cur['blocks'].append(b)
        sections.append(cur)
        sections = [s for s in sections if s['blocks'] or s['h']]
        # a heading with nothing under it, followed by another heading, is folded into the next one
        merged = []
        for s in sections:
            if merged and not merged[-1]['blocks'] and merged[-1]['h'] and s['h']:
                prev = merged.pop()
                s = dict(s)
                s['h'] = s['h']
            merged.append(s)
        sections = merged
        ids = collections.Counter()
        for s in sections:
            base = slugify(s['h'] or 'introduction') or 'section'
            ids[base] += 1
            s['id'] = base if ids[base] == 1 else f'{base}-{ids[base]}'
            for b in s['blocks']:
                b.pop('auto', None)

        # ---- words, reading time
        words = sum(len(re.sub(f'{FN}\\d+{FN}', '', b.get('x', '')).split()) for s in sections for b in s['blocks']) + len((summary or '').split())
        title = e.get('title') or clean(r['wpTitle'])
        subtitle = e.get('subtitle')
        if subtitle == '':
            subtitle = False
        if subtitle is None:
            tb = clean(re.sub(r'^\d+\.\s*', '', r['titleBlock'] or ''))
            if norm(tb).startswith(norm(title)) and len(norm(tb)) > len(norm(title)) + 4:
                rest = tb
                # cut the title words off the front
                n = len(norm(title))
                acc = ''
                for idx, ch in enumerate(rest):
                    if re.match(r'[a-z0-9]', ch.lower()):
                        acc += ch.lower()
                    if len(acc) >= n:
                        rest = rest[idx + 1:]
                        break
                rest = rest.strip(' :—–-,')
                subtitle = rest[:1].upper() + rest[1:].lower() if rest.isupper() else rest
                subtitle = re.sub(r'\b(africa|india|tanzania|dharavi|cambodia|kosovo|japan|zambia|congo|covid-19|un|sdgs?)\b', lambda m: {'un': 'UN', 'sdg': 'SDG', 'sdgs': 'SDGs', 'covid-19': 'COVID-19'}.get(m.group(1), m.group(1).title()), subtitle)
        library.append({
            'id': r['id'],
            'slug': e.get('slug') or slugify(title),
            'title': title,
            'subtitle': subtitle or None,
            'authors': e.get('authors') or parse_authors(r['author']),
            'area': e.get('area'),
            'areas': e.get('areas', []),
            'sdgs': e.get('sdgs', []),
            'summary': summary,
            'epigraph': epigraph,
            'credit': credit,
            'summaryIsExcerpt': summary is None,
            'sections': [{'id': s['id'], 'h': s['h'], 'kind': s['kind'], 'blocks': s['blocks']} for s in sections],
            'notes': note_list,
            'refs': refs,
            'pdf': f"https://designsciencelab.com/wordpress/wp-content/uploads/{r['media']}",
            'pages': r['numPages'],
            'words': words,
            'minutes': max(1, round(words / 230)),
            'duplicateOf': e.get('duplicateOf'),
        })
    return library

def norm(s):
    return re.sub(r'[^a-z0-9]', '', (s or '').lower())

FIXES = 'tools/fixes.json'
if __name__ == '__main__':
    parsed = json.load(open('data/parsed.json'))
    editorial = json.load(open(FIXES))
    lib = run(parsed, editorial)
    json.dump(lib, open('data/library.json', 'w'), ensure_ascii=False, indent=1)
    print('solutions', len(lib))
