import { afterEach, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import french from '../../../content/last-light-fr.json';
import { setLanguage } from '../../../content/last-light-locale';
import { TRACKS } from '../src/race/tracks';

afterEach(() => setLanguage('en'));
/** Every sentence the race can show: what is passed to t(), and the tables that feed it. */
function sentences(file: string) {
  const source = ts.createSourceFile(file, readFileSync(new URL(`../src/race/${file}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS), out = new Set<string>();
  const strings = (n: ts.Node) => { if (ts.isBinaryExpression(n)) return; if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.add(n.text); else if (ts.isPropertyAssignment(n)) strings(n.initializer); else if (ts.isElementAccessExpression(n)) strings(n.expression); else if (ts.isConditionalExpression(n)) { strings(n.whenTrue); strings(n.whenFalse); } else if (!ts.isCallExpression(n)) n.forEachChild(strings); };
  const walk = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'formatText'].includes(n.expression.text) && n.arguments[0]) strings(n.arguments[0]);
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && ['ERRORS', 'MEDAL', 'say'].includes(n.name.text) && n.initializer) strings(n.initializer);
    n.forEachChild(walk);
  };
  walk(source); return [...out].filter((s) => /[A-Za-z]{2}/.test(s));
}
it('has a French line for everything the race says', () => {
  const said = [...sentences('RaceApp.tsx'), ...sentences('session.ts'), ...TRACKS.flatMap((t) => [t.line, t.place])];
  expect(said.length).toBeGreaterThan(80);
  expect(said.filter((s) => !(s.trim() in french))).toEqual([]);
});
