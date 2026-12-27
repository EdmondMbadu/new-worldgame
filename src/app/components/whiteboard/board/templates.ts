import { El, newId, Patch, patch, ShapeName } from './model';
import { mid } from './geom';
import { textSize } from './paint';

export type TemplateKey = 'path' | 'brainstorm' | 'mindmap' | 'causes' | 'stakeholders' | 'impact' | 'swot' | 'kanban' | 'timeline' | 'retro' | 'flow' | 'meeting';
export const TEMPLATES: TemplateKey[] = ['path', 'brainstorm', 'mindmap', 'causes', 'stakeholders', 'impact', 'swot', 'kanban', 'timeline', 'retro', 'flow', 'meeting'];

const EN = {
  path: ['1 · The problem state', '2 · The preferred state', '3 · Our solution', '4 · Making it happen', 'What is happening now, to whom, and where?', 'If this were solved, what would we see?', 'What gets us from one to the other?', 'Who does what, by when, with what?', 'What do the numbers say?', 'How will we measure it?', 'Where could a small change do a lot?', 'What does it cost?', 'From today to a world that works'],
  brainstorm: ['How might we…', 'One idea per note. Build on each other. Judge later.', 'Best ideas'],
  mindmap: ['Our topic', 'Causes', 'People', 'Ideas', 'Resources', 'Risks', 'Next steps'],
  causes: ['The problem', 'What it leads to', 'What causes it', 'Effect', 'Cause', 'Deeper cause', 'Problem tree'],
  stakeholders: ['Stakeholder map', 'Keep satisfied', 'Work closely with', 'Keep in mind', 'Keep informed', 'Interest in the solution →', 'Influence →', 'Ministry', 'Community leaders', 'Residents', 'Local press'],
  impact: ['Impact and effort', 'Do first', 'Plan well', 'If time allows', 'Let go', 'Effort →', 'Impact →'],
  swot: ['Strengths', 'Weaknesses', 'Opportunities', 'Threats', 'What do we do well?', 'What do we lack?', 'What could help us?', 'What could stop us?'],
  kanban: ['To do', 'In progress', 'Waiting', 'Done', 'First task', 'Next task'],
  timeline: ['Our timeline', 'Month 1', 'Month 3', 'Month 6', 'Year 1', 'Year 3', 'Start small', 'First results', 'Review and adjust', 'Grow', 'Stands on its own'],
  retro: ['Went well', 'Was hard', 'Try next time', 'Thank you to…'],
  flow: ['Start', 'Collect the facts', 'Is it enough?', 'Design the solution', 'Test it', 'Yes', 'No'],
  meeting: ['Team meeting', 'Agenda', 'Notes', 'Decisions', 'Who does what', '1. Where are we?\n2. What is in the way?\n3. What is next?', 'Name · task · date'],
};
type T = typeof EN;
const FR: T = {
  path: ['1 · L’état du problème', '2 · L’état souhaité', '3 · Notre solution', '4 · La mise en œuvre', 'Que se passe-t-il, pour qui et où ?', 'Si c’était résolu, que verrait-on ?', 'Comment passer de l’un à l’autre ?', 'Qui fait quoi, quand et avec quoi ?', 'Que disent les chiffres ?', 'Comment le mesurer ?', 'Où un petit changement ferait-il beaucoup ?', 'Combien cela coûte-t-il ?', 'D’aujourd’hui à un monde qui fonctionne'],
  brainstorm: ['Comment pourrions-nous…', 'Une idée par note. Rebondissez. Jugez plus tard.', 'Meilleures idées'],
  mindmap: ['Notre sujet', 'Causes', 'Personnes', 'Idées', 'Ressources', 'Risques', 'Prochaines étapes'],
  causes: ['Le problème', 'Ce qu’il entraîne', 'Ce qui le cause', 'Effet', 'Cause', 'Cause profonde', 'Arbre à problèmes'],
  stakeholders: ['Carte des parties prenantes', 'Garder satisfaits', 'Travailler avec', 'Garder à l’esprit', 'Tenir informés', 'Intérêt pour la solution →', 'Influence →', 'Ministère', 'Chefs de quartier', 'Habitants', 'Presse locale'],
  impact: ['Impact et effort', 'À faire d’abord', 'À bien préparer', 'Si le temps le permet', 'À laisser', 'Effort →', 'Impact →'],
  swot: ['Forces', 'Faiblesses', 'Opportunités', 'Menaces', 'Que faisons-nous bien ?', 'Que nous manque-t-il ?', 'Qu’est-ce qui peut aider ?', 'Qu’est-ce qui peut nous freiner ?'],
  kanban: ['À faire', 'En cours', 'En attente', 'Terminé', 'Première tâche', 'Tâche suivante'],
  timeline: ['Notre calendrier', 'Mois 1', 'Mois 3', 'Mois 6', '1 an', '3 ans', 'Commencer petit', 'Premiers résultats', 'Bilan et ajustements', 'Grandir', 'Autonome'],
  retro: ['Bien passé', 'Difficile', 'À essayer', 'Merci à…'],
  flow: ['Début', 'Réunir les faits', 'Est-ce assez ?', 'Concevoir la solution', 'La tester', 'Oui', 'Non'],
  meeting: ['Réunion d’équipe', 'Ordre du jour', 'Notes', 'Décisions', 'Qui fait quoi', '1. Où en sommes-nous ?\n2. Qu’est-ce qui bloque ?\n3. Et ensuite ?', 'Nom · tâche · date'],
};

/** Ready-made layouts. Everything in them is ordinary: move it, rename it, delete it. */
export function template(key: TemplateKey, lang: string): El[] {
  const w = lang === 'fr' ? FR : EN, out: El[] = [];
  let z = 1;
  const put = (k: El['k'], x: number, y: number, W: number, H: number, more: Patch): El => { const e = patch({ id: newId(), k, x, y, w: W, h: H, z: z++ }, more); out.push(e); return e; };
  const frame = (x: number, y: number, W: number, H: number, t: string, c?: string): El => put('frame', x, y, W, H, { t, c });
  const note = (x: number, y: number, c: string, t = '', s = 160): El => put('note', x, y, s, s, { c, t: t || undefined, fs: s * 0.13 });
  const text = (x: number, y: number, t: string, fs: number, more: Patch = {}): El => { const e = put('text', x, y, more.w ?? 10, 10, { t, fs, c: 'ink', ...more, fw: more.w ? 1 : undefined }), s = textSize(e); return (out[out.length - 1] = { ...e, ...s, x: more.a === 'c' && !more.w ? x - s.w / 2 : x }); };
  const box = (x: number, y: number, W: number, H: number, c: string, t = '', sh: ShapeName = 'round', f: 0 | 1 | 2 = 1, more: Patch = {}): El => put('shape', x, y, W, H, { c, t: t || undefined, sh, f, s: 2, ...more });
  const link = (a: El, b: El, more: Patch = {}): El => put('line', mid(a).x, mid(a).y, mid(b).x - mid(a).x, mid(b).y - mid(a).y, { e1: { i: a.id, u: 0.5, v: 0.5 }, e2: { i: b.id, u: 0.5, v: 0.5 }, c: 'gray', s: 2, rt: 'c', m2: 1, ...more });
  const rule = (x: number, y: number, W: number, H: number, m2 = 0): El => put('line', x, y, W, H, { c: 'gray', s: 2, rt: 's', m2: m2 || undefined });
  const title = (x: number, y: number, t: string, fs = 52): El => text(x, y, t, fs, { ff: 'serif' });

  if (key === 'path') {
    const t = w.path, C = ['red', 'gold', 'teal', 'blue'], F: El[] = []; title(0, -130, t[12], 60);
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * 830, y = Math.floor(i / 2) * 790; F.push(frame(x, y, 740, 640, t[i])); text(x + 36, y + 32, t[4 + i], 32, { ff: 'serif', w: 668 });
      for (let n = 0; n < 3; n++) note(x + 36 + n * 228, y + 118, C[i], '', 212); text(x + 36, y + 366, t[8 + i], 26, { ff: 'serif', w: 668 }); for (let n = 0; n < 4; n++) note(x + 36 + n * 171, y + 424, 'gray', '', 155);
    }
    for (let i = 0; i < 3; i++) link(F[i], F[i + 1], { rt: i === 1 ? 'e' : 's', s: 3, ...(i === 1 ? { e1: { i: F[1].id, u: 0.5, v: 1 }, e2: { i: F[2].id, u: 0.5, v: 0 } } : { e1: { i: F[i].id, u: 1, v: 0.5 }, e2: { i: F[i + 1].id, u: 0, v: 0.5 } }) });
  } else if (key === 'brainstorm') {
    const t = w.brainstorm, C = ['gold', 'orange', 'pink', 'violet', 'blue', 'teal']; frame(0, 0, 1300, 780, t[0].replace('…', '')); title(44, 36, t[0], 60); text(46, 118, t[1], 20, { c: 'gray' });
    for (let i = 0; i < 12; i++) note(44 + (i % 6) * 206, 190 + Math.floor(i / 6) * 206, C[i % 6], '', 190); box(44, 610, 1212, 136, 'gray', '', 'round', 0, { d: 1 }); text(66, 626, t[2], 18, { c: 'gray' });
  } else if (key === 'mindmap') {
    const t = w.mindmap, m = box(-150, -60, 300, 120, 'teal', t[0], 'pill', 2, { fs: 28 }), C = ['red', 'blue', 'gold', 'green', 'orange', 'violet'], P = [[-560, -250], [340, -250], [-620, -40], [400, -40], [-560, 170], [340, 170]];
    P.forEach(([x, y], i) => { const b = box(x, y, 220, 80, C[i], t[i + 1], 'pill', 1, { fs: 22 }); link(m, b, { c: C[i], m2: undefined, s: 3, e1: { i: m.id, u: i % 2 ? 1 : 0, v: 0.5 }, e2: { i: b.id, u: i % 2 ? 0 : 1, v: 0.5 } }); });
  } else if (key === 'causes') {
    const t = w.causes; title(0, -110, t[6]); const p = box(350, 280, 400, 110, 'red', t[0], 'round', 2, { fs: 30 });
    text(0, 0, t[1], 18, { c: 'gray' }); text(0, 440, t[2], 18, { c: 'gray' });
    for (let i = 0; i < 3; i++) { const e = box(i * 400, 60, 300, 90, 'orange', t[3]), c = box(i * 400, 500, 300, 90, 'blue', t[4]), d = box(i * 400, 700, 300, 90, 'violet', t[5]); link(p, e, { rt: 'e' }); link(c, p, { rt: 'e' }); link(d, c, { rt: 'e' }); }
  } else if (key === 'stakeholders' || key === 'impact') {
    const t = key === 'impact' ? w.impact : w.stakeholders, C = key === 'impact' ? ['green', 'blue', 'gold', 'gray'] : ['gold', 'teal', 'gray', 'blue'], g = 12, W = 460, H = 330; title(0, -110, t[0]);
    for (let i = 0; i < 4; i++) { const x = (i % 2) * (W + g), y = Math.floor(i / 2) * (H + g); box(x, y, W, H, C[i], '', 'round', 1, { s: 1.5 }); text(x + 22, y + 18, t[i + 1], 24, { ff: 'serif' }); }
    rule(-24, H * 2 + g + 24, W * 2 + g + 30, 0, 1); rule(-24, H * 2 + g + 24, 0, -(H * 2 + g + 40), 1); text(W + g / 2, H * 2 + g + 36, t[5], 18, { c: 'gray', a: 'c' });
    const v = text(-62, H, t[6], 18, { c: 'gray' }); out[out.length - 1] = { ...v, x: -52 - v.w / 2, y: H + g / 2 - v.h / 2, r: -Math.PI / 2 };
    if (key === 'stakeholders') [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([a, b], i) => note(a * (W + g) + 40 + (i % 2) * 130, b * (H + g) + 110, C[b * 2 + a] === 'gray' ? 'white' : C[b * 2 + a], t[7 + i], 150)); else for (let i = 0; i < 4; i++) note((i % 2) * (W + g) + 40, Math.floor(i / 2) * (H + g) + 110, C[i] === 'gray' ? 'white' : C[i], '', 150);
  } else if (key === 'swot') {
    const t = w.swot, C = ['green', 'red', 'blue', 'orange'];
    for (let i = 0; i < 4; i++) { const x = (i % 2) * 612, y = Math.floor(i / 2) * 432; box(x, y, 600, 420, C[i], '', 'round', 1, { s: 1.5 }); title(x + 28, y + 20, t[i], 44); text(x + 30, y + 76, t[i + 4], 17, { c: 'gray' }); for (let n = 0; n < 3; n++) note(x + 28 + n * 184, y + 130, C[i], '', 170); }
  } else if (key === 'kanban') {
    const t = w.kanban, C = ['gray', 'blue', 'orange', 'green'];
    for (let i = 0; i < 4; i++) { box(i * 320, 0, 300, 760, 'white', '', 'round', 1, { s: 1 }); box(i * 320 + 16, 16, 268, 52, C[i], t[i], 'round', 1, { fs: 20, s: 1.5 }); if (i < 2) for (let n = 0; n < 2 - i; n++) put('note', i * 320 + 16, 84 + n * 122, 268, 110, { c: C[i] === 'gray' ? 'gold' : C[i], t: n || i ? t[5] : t[4], fs: 20, a: 'l', va: 't' }); }
  } else if (key === 'timeline') {
    const t = w.timeline, C = ['teal', 'blue', 'violet', 'orange', 'green']; title(0, -190, t[0]); rule(0, 160, 1400, 0, 1);
    for (let i = 0; i < 5; i++) { const x = 100 + i * 270, up = i % 2 === 0; box(x - 14, 146, 28, 28, C[i], '', 'ellipse', 2); text(x, up ? 190 : 100, t[i + 1], 22, { a: 'c', b: 1 }); note(x - 80, up ? -40 : 220, C[i], t[i + 6], 160); }
  } else if (key === 'retro') {
    const t = w.retro, C = ['green', 'red', 'blue', 'gold']; for (let i = 0; i < 4; i++) { box(i * 440, 0, 420, 500, 'white', '', 'round', 1, { s: 1 }); title(i * 440 + 24, 20, t[i], 40); for (let n = 0; n < 4; n++) note(i * 440 + 24 + (n % 2) * 190, 96 + Math.floor(n / 2) * 190, C[i], '', 180); }
  } else if (key === 'flow') {
    const t = w.flow, a = box(0, 60, 170, 80, 'green', t[0], 'pill', 2), b = box(250, 50, 210, 100, 'blue', t[1]), c = box(550, 20, 200, 160, 'gold', t[2], 'diamond'), d = box(850, 50, 210, 100, 'teal', t[3]), e = box(1150, 50, 190, 100, 'violet', t[4]);
    link(a, b, { rt: 'e' }); link(b, c, { rt: 'e' }); link(c, d, { rt: 'e', t: t[5] }); link(d, e, { rt: 'e' }); link(c, b, { rt: 'e', t: t[6], e1: { i: c.id, u: 0.5, v: 1 }, e2: { i: b.id, u: 0.5, v: 1 } });
  } else {
    const t = w.meeting; frame(0, 0, 1240, 720, t[0]); title(40, 32, t[0], 56); const cols: [number, number, number, number, string, string][] = [[40, 130, 370, 550, t[1], 'teal'], [430, 130, 370, 550, t[2], 'gray'], [820, 130, 380, 265, t[3], 'gold'], [820, 415, 380, 265, t[4], 'blue']];
    cols.forEach(([x, y, W, H, s, c], i) => { box(x, y, W, H, c, '', 'round', 1, { s: 1.5 }); text(x + 22, y + 16, s, 26, { ff: 'serif' }); if (i === 0) text(x + 22, y + 66, t[5], 19, { w: W - 44 }); if (i === 3) text(x + 22, y + 66, t[6], 17, { c: 'gray', w: W - 44 }); });
  }
  return out;
}
