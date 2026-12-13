// Studio receives text, never trusted HTML. Use the same small vocabulary in the
// reader, the Word file and the typeset PDF, including for older plain-text replies.
function escape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function inline(value: string): string {
  const emphasis = (text: string) => escape(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const links = /\[([^\]\n]+)\]\((https?:\/\/[^\s<>"']+?)\)|(https?:\/\/[^\s<>"'\]]+)/gi;
  let html = '', start = 0;
  for (const match of value.matchAll(links)) {
    const url = match[2] || match[3].replace(/[.,;:!?]+$/, '').replace(/\)$/, s => match[3].includes('(') ? s : '');
    html += emphasis(value.slice(start, match.index));
    html += '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + emphasis(match[1] || url) + '</a>';
    start = match.index! + (match[2] ? match[0].length : url.length);
  }
  return html + emphasis(value.slice(start));
}

function table(rows: string[][]): string {
  const [head, ...body] = rows.map((row, index) => {
    const tag = index ? 'td' : 'th';
    return '<tr>' + row.map(cell => '<' + tag + '>' + inline(cell.trim()) + '</' + tag + '>').join('') + '</tr>';
  });
  return '<table><thead>' + head + '</thead><tbody>' + body.join('') + '</tbody></table>';
}

const fundingSection = /^(?:\d+[.)]\s*)?(Funding Landscape Overview|Recommended Priority Targets|Funder Directory|Master Table|Contact Directory|Annex(?:[ :–-]+Verified Source Links)?)[:：]?$/i;
const canvasLabel = /^(Your Venture|Problem Statement|Mission Statement|Key Partners|Key Activities|Value Proposition|Stakeholder Relationships|Stakeholder Segments|Key Resources|Channels|Cost Structure|Revenue Streams|Intended Impact)\s*:\s*(.*)$/i;

export function formatStudioReport(value: string, type = '') {
  const lines = value.replace(/<br\s*\/?>/gi, '\n').split(/\r?\n/).map(line => line.trim())
    .filter(line => line && !/^[-_—–*=]{3,}$/.test(line));
  const blocks: string[] = [];
  const sections: string[] = [];
  const row = (s: string) => s.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
  const bullet = /^[-•*–]\s+/;
  const numbered = /^\d+[.)]\s+/;
  const heading = (name: string) => {
    const text = name.replace(/\*\*/g, '').replace(/[:：]$/, '').trim();
    sections.push(text);
    blocks.push('<h2>' + inline(text) + '</h2>');
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (type === 'business-model-canvas' && canvasLabel.test(line)) {
      heading('Impact Business Model Canvas');
      const rows = [['Component', 'Strategy']];
      for (; i < lines.length; i++) {
        const match = lines[i].match(canvasLabel);
        if (match) rows.push([match[1], match[2]]);
        else rows[rows.length - 1][1] += ' ' + lines[i];
      }
      blocks.push(table(rows));
      break;
    }
    if (fundingSection.test(line) || (line.length < 130 && numbered.test(line) && line.endsWith(':'))) {
      heading(line);
      continue;
    }
    if (line.includes('|') && lines[i + 1]?.includes('|') &&
        (line.startsWith('|') || row(lines[i + 1]).every(cell => /^:?-+:?$/.test(cell)))) {
      const rows = [row(line)];
      while (lines[i + 1]?.includes('|')) {
        const cells = row(lines[++i]);
        if (!cells.every(cell => /^:?-+:?$/.test(cell))) rows.push(cells);
      }
      blocks.push(table(rows));
      continue;
    }
    if (bullet.test(line) || numbered.test(line)) {
      const ordered = numbered.test(line);
      const prefix = ordered ? numbered : bullet;
      const items = [line];
      while (prefix.test(lines[i + 1] || '') && !fundingSection.test(lines[i + 1]) && !lines[i + 1].endsWith(':')) {
        items.push(lines[++i]);
      }
      // Interleaved notes (e.g. policy actions) must retain their original numbering.
      if (ordered && (items.length === 1 || !items.every((item, n) => parseInt(item, 10) === n + 1))) {
        items.forEach(item => blocks.push('<p>' + inline(item) + '</p>'));
      } else {
        const tag = ordered ? 'ol' : 'ul';
        blocks.push('<' + tag + '>' + items.map(item => '<li>' + inline(item.replace(prefix, '')) + '</li>').join('') + '</' + tag + '>');
      }
      continue;
    }
    if (/^#{1,6}\s+/.test(line) || (line.length <= 130 && (/[:：]$/.test(line) ||
        /^\*\*[^*]+\*\*$/.test(line) ||
        /^[A-ZÀ-Ü][A-ZÀ-Ü ’&-]{3,}$/.test(line)))) {
      heading(line.replace(/^#{1,6}\s+/, ''));
    } else {
      const label = line.match(/^([^:*]{1,38}[:：])\s+(.+)$/);
      blocks.push('<p>' + (label ? '<strong>' + inline(label[1]) + '</strong> ' + inline(label[2]) : inline(line)) + '</p>');
    }
  }
  return {html: blocks.join(''), sections};
}
