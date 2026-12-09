// Owner-settings gate (SKILL.md paste-safe rules 2 + 4). Usage: node scripts/check-vars.mjs <Name>
// Prints ok/FAIL lines; exits 1 on any FAIL. Typing reuses the inspector's zero-config copy.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { cssRules, parseCssVars } from '../site/gallery/inspector/parse.ts';

const name = process.argv[2];
const dir = new URL(`../components/${name}/`, import.meta.url);
const tsx = readFileSync(new URL('Component.tsx', dir), 'utf8');
const css = readFileSync(new URL('Component.module.css', dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
let failed = false;
const report = (label, hits, level = 'FAIL') => {
  if (!hits.length) return console.log(`ok    ${label}: none`);
  if (level === 'FAIL') failed = true;
  console.log(`${level.padEnd(6)}${label}`);
  for (const h of hits.slice(0, 8)) console.log(`      ${h}`);
  if (hits.length > 8) console.log(`      … ${hits.length - 8} more`);
};

const isStatic = (n) => {
  if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n)) return isStatic(n.expression);
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isNumericLiteral(n)) return true;
  if (n.kind === ts.SyntaxKind.TrueKeyword || n.kind === ts.SyntaxKind.FalseKeyword) return true;
  if (ts.isPrefixUnaryExpression(n) && ts.isNumericLiteral(n.operand)) return true;
  if (ts.isArrayLiteralExpression(n)) return n.elements.every(isStatic);
  if (ts.isObjectLiteralExpression(n)) return n.properties.every((p) => ts.isPropertyAssignment(p) && isStatic(p.initializer));
  return false;
};
const src = ts.createSourceFile('Component.tsx', tsx, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const consts = new Map();
let component;
src.forEachChild((n) => {
  if (ts.isVariableStatement(n)) for (const d of n.declarationList.declarations) if (d.initializer) consts.set(d.name.getText(), d.initializer);
  if (ts.isFunctionDeclaration(n) && n.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) component = n;
});
const binding = component?.parameters[0]?.name;
const dynamicDefaults = [];
if (binding && ts.isObjectBindingPattern(binding))
  for (const el of binding.elements) {
    if (!el.initializer) continue;
    const init = ts.isIdentifier(el.initializer) ? consts.get(el.initializer.text) ?? el.initializer : el.initializer;
    if (!isStatic(init)) dynamicDefaults.push(`${el.name.getText()} = ${el.initializer.getText().slice(0, 60)}`);
  }
report('prop defaults Studio drops (calls, refs, spreads, ${}, imports)', dynamicDefaults);
report('local file imports', [...tsx.matchAll(/^import .* from '\.\/(?!Component\.module\.css).*';$/gm)].map((m) => m[0]));

const { rules } = cssRules(css);
const declaredIn = new Map();
const usedBy = new Map();
for (const { selector, decls } of rules)
  for (const [prop, value] of decls) {
    if (prop.startsWith('--')) declaredIn.set(prop, [...(declaredIn.get(prop) ?? []), selector]);
    for (const [, v] of value.matchAll(/var\(\s*(--[\w-]+)/g)) usedBy.set(v, new Set([...(usedBy.get(v) ?? []), prop]));
  }
const vars = parseCssVars(css);
const initials = name.replace(/[^A-Z]/g, '').toLowerCase();
const JS_READ = /getPropertyValue\(\s*['"`](--[\w-]+)['"`]\s*\)/g;
const jsRead = new Set([...tsx.matchAll(JS_READ)].map((m) => m[1]));
const tsxWrites = tsx.replace(JS_READ, '');
const jsWritten = (v) => tsxWrites.includes(`'${v}'`) || tsxWrites.includes(`"${v}"`) || tsxWrites.includes(`\`${v}`);

report('declared vars with no Studio control (string/time/percentage)', vars.filter((v) => v.kind === 'unsupported').map((v) => `${v.name}: ${v.value} (${v.type})`));
report('vars re-set in another rule (owner value shadowed)', [...declaredIn].filter(([, s]) => s.length > 1).map(([v, s]) => `${v}: ${[...new Set(s)].join(' | ')}`));
report('declared vars the JS writes', [...declaredIn.keys()].filter(jsWritten));
report('declared vars never read', [...declaredIn.keys()].filter((v) => !usedBy.has(v) && !jsWritten(v) && !jsRead.has(v)));
report('vars read in more than one property (no typed control)', [...declaredIn.keys()].filter((v) => (usedBy.get(v)?.size ?? 0) > 1).map((v) => `${v}: ${[...usedBy.get(v)].join(', ')}`), 'warn');
const catalog = new Set(readFileSync(new URL('../kit/skill/references/wix-fonts.md', import.meta.url), 'utf8')
  .split('\n').filter((l) => l && !/^(#|Source|Use )/.test(l)).flatMap((l) => l.split(',').map((s) => s.trim())));
const family = (v) => v.trim().replace(/^['"]|['"]$/g, '');
const fontVars = [...declaredIn.keys()].filter((v) => usedBy.get(v)?.has('font-family') || usedBy.get(v)?.has('font'));
const fontValue = (v) => rules.flatMap((r) => r.decls).find(([p]) => p === v)?.[1] ?? '';
report('font vars not holding exactly one Wix catalog family (Studio shows the value as one font name)', fontVars
  .filter((v) => fontValue(v).includes(',') || !catalog.has(family(fontValue(v))))
  .map((v) => `${v}: ${fontValue(v)} → use '<Family>' here, fallbacks at the usage`));
report('font-family naming a family outside the Wix catalog', [...new Set(rules.flatMap((r) => r.decls)
  .filter(([p, v]) => p === 'font-family' && !v.trim().startsWith('var(') && !/^(inherit|initial|unset)$/.test(v.trim()))
  .map(([, v]) => family(v.split(',')[0]))
  .filter((f) => !catalog.has(f)))]);
report('component-prefixed var names (they become editor labels)', [...declaredIn.keys()].filter((v) => {
  const [first, ...rest] = v.slice(2).split('-');
  return rest.length && first.length >= 2 && initials.startsWith(first);
}));

process.exit(failed ? 1 : 0);
