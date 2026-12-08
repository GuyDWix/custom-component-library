// Lean copy of the zero-config manifest rules (props + CSS vars → Studio panels).
// Rules and sources: projects/custom-component-library/inspector-fidelity-spec.md §2.

export type Option = { value: string; label: string };

export type Control =
  | { kind: 'text' | 'richText' | 'toggle' | 'image' | 'video' | 'link' | 'date' | 'time' }
  | { kind: 'number'; min?: number; max?: number }
  | { kind: 'select'; options: Option[] }
  | { kind: 'list'; fields: Field[]; item?: Control };

export type Field = { name: string; label: string; control: Control };

export type DesignKind = 'color' | 'length' | 'number' | 'angle' | 'select' | 'font' | 'text' | 'unsupported';

export type CssVar = {
  name: string;
  label: string;
  kind: DesignKind;
  type: string;
  options?: Option[];
  value: string;
  selector: string;
};

export type Schema = {
  settings: Field[];
  items: Field[];
  design: CssVar[];
  defaults: Record<string, string>;
};

const words = (s: string) =>
  s
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z\d]+/)
    .filter(Boolean);

export function label(name: string) {
  if (name === 'a11y') return 'Accessibility';
  let w = words(name.replace(/^--/, '')).map((x) => x[0].toUpperCase() + x.slice(1).toLowerCase());
  while (w.length > 1 && w.join(' ').length > 50) w = w.slice(1);
  return w.join(' ');
}

const options = (values: string[]): Option[] => values.map((value) => ({ value, label: label(value) }));

// Walks s and calls visit(index, depth) for every char outside strings and comments.
function scan(s: string, visit: (i: number, depth: number) => boolean | void) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '/') { i = s.indexOf('\n', i); if (i < 0) return; continue; }
    if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i + 2) + 1; if (i <= 0) return; continue; }
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < s.length && s[i] !== c; i++) if (s[i] === '\\') i++;
      continue;
    }
    if ('([{<'.includes(c)) depth++;
    if (')]}'.includes(c) || (c === '>' && s[i - 1] !== '=')) depth--;
    if (visit(i, depth)) return;
  }
}

function matching(s: string, open: number) {
  let end = -1;
  scan(s.slice(open), (i, depth) => {
    if (depth === 0) { end = open + i; return true; }
  });
  return end;
}

function splitTop(s: string, seps: string) {
  const parts: string[] = [];
  let start = 0;
  scan(s, (i, depth) => {
    const atTop = depth === 0 && !(s[i] === '>' && s[i - 1] !== '=');
    if (atTop && seps.includes(s[i])) {
      parts.push(s.slice(start, i));
      start = i + 1;
    }
  });
  parts.push(s.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

function topIndex(s: string, test: (i: number) => boolean) {
  let found = -1;
  scan(s, (i, depth) => {
    if (depth === 0 && test(i)) { found = i; return true; }
  });
  return found;
}

const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1');
const assignAt = (s: string) => topIndex(s, (i) => s[i] === '=' && !'=<>!'.includes(s[i - 1]) && !'=>'.includes(s[i + 1]));

type Member = { name: string; type: string; tags: Record<string, string> };

function members(src: string, body: string, depth: number): Member[] {
  const chunks: string[] = [];
  let buf = '';
  for (const part of splitTop(body, ';,\n')) {
    const code = stripComments(part).trim();
    const open = stripComments(buf).trim();
    if (!buf || !open || /^[|&]/.test(code) || /[|&:(<]$|=>$/.test(open)) buf = buf ? `${buf}\n${part}` : part;
    else { chunks.push(buf); buf = part; }
  }
  if (buf) chunks.push(buf);
  const out: Member[] = [];
  for (const chunk of chunks) {
    const tags: Record<string, string> = {};
    for (const doc of chunk.match(/\/\*\*[\s\S]*?\*\//g) ?? []) {
      for (const [, tag, value] of doc.matchAll(/@(\w+)[ \t]*([^\n*]*)/g)) tags[tag] = value.trim();
    }
    const text = stripComments(chunk).trim();
    const m = text.match(/^(?:readonly\s+)?(['"]?)([\w$-]+)\1\??\s*([:(])\s*([\s\S]*)$/);
    if (!m) {
      const spread = text.match(/^\.\.\.\s*(.+)$/);
      if (spread) out.push(...typeMembers(src, spread[1], depth + 1));
      continue;
    }
    if (m[3] === '(') continue;
    out.push({ name: m[2], type: m[4].trim(), tags });
  }
  return out;
}

const unwrap = (t: string) => {
  t = t.trim().replace(/^\|/, '').trim();
  while (t.startsWith('(') && matching(t, 0) === t.length - 1) t = t.slice(1, -1).trim();
  return t;
};

const escapeRe = (s: string) => s.replace(/[$.]/g, '\\$&');

function declaration(src: string, name: string) {
  const n = escapeRe(name);
  const iface = new RegExp(`\\binterface\\s+${n}\\s*(?:<[^{]*?>)?\\s*(?:extends\\s+([^{]+))?\\{`).exec(src);
  if (iface) {
    const open = iface.index + iface[0].length - 1;
    return { kind: 'interface' as const, body: src.slice(open + 1, matching(src, open)), extends: iface[1] };
  }
  const alias = new RegExp(`\\btype\\s+${n}\\s*(?:<[^=]*?>)?\\s*=`).exec(src);
  if (alias) {
    const start = alias.index + alias[0].length;
    let end = src.length;
    scan(src.slice(start), (i, depth) => {
      const c = src[start + i];
      if (depth === 0 && (c === ';' || (c === '\n' && !/^\s*[|&]/.test(src.slice(start + i + 1))))) {
        if (src.slice(start, start + i).trim()) { end = start + i; return true; }
      }
    });
    return { kind: 'alias' as const, body: src.slice(start, end).trim() };
  }
  const en = new RegExp(`\\benum\\s+${n}\\s*\\{`).exec(src);
  if (en) return { kind: 'enum' as const, body: '' };
  return undefined;
}

const UTILITY = /^(?:Readonly|Partial|Required)<([\s\S]+)>$/;

function typeMembers(src: string, type: string, depth = 0): Member[] {
  if (depth > 6) return [];
  type = unwrap(type);
  const util = type.match(UTILITY);
  if (util) return typeMembers(src, util[1], depth + 1);
  const parts = splitTop(type, '&');
  if (parts.length > 1) return parts.flatMap((p) => typeMembers(src, p, depth + 1));
  if (type.startsWith('{')) return members(src, type.slice(1, matching(type, 0)), depth);
  const decl = declaration(src, type.replace(/<[\s\S]*$/, ''));
  if (!decl) return [];
  if (decl.kind === 'alias') return typeMembers(src, decl.body, depth + 1);
  if (decl.kind === 'enum') return [];
  const inherited = decl.extends ? splitTop(decl.extends, ',').flatMap((p) => typeMembers(src, p, depth + 1)) : [];
  return [...inherited, ...members(src, decl.body, depth)];
}

const IMAGE_WORDS = ['image', 'photo', 'src', 'cover', 'avatar', 'picture', 'thumbnail', 'img', 'logo'];
const LINK_WORDS = ['link', 'href', 'url'];

function stringControl(name: string): Control {
  const w = words(name).map((x) => x.toLowerCase());
  const last = w[w.length - 1];
  if (last === 'video') return { kind: 'video' };
  if (IMAGE_WORDS.includes(last) || (last === 'url' && w.some((x) => IMAGE_WORDS.includes(x)))) return { kind: 'image' };
  if (LINK_WORDS.includes(last)) return { kind: 'link' };
  return { kind: 'text' };
}

const WIX_TYPES: Record<string, Control['kind']> = {
  Image: 'image', VectorArt: 'image', Video: 'video', Link: 'link', WebUrl: 'text', Email: 'text', Phone: 'text',
  LocalDate: 'date', LocalTime: 'time', RichText: 'richText',
};
const HIDDEN_TYPE = /^(?:React\.)?(?:ReactNode|ReactElement|CSSProperties|Ref|RefObject|ComponentType)\b|^JSX\.|^ActiveItemIndex\b|^Function$/;
const isLiteral = (t: string) => /^(['"`]).*\1$/.test(t);

function control(src: string, type: string, name: string, tags: Record<string, string>, depth = 0): Control | null {
  if (depth > 6) return { kind: 'text' };
  const t = unwrap(type);
  if (topIndex(t, (i) => t[i] === '=' && t[i + 1] === '>') >= 0) return null;
  const union = splitTop(t, '|').filter((m) => m !== 'undefined' && m !== 'null');
  if (union.length > 1) {
    if (union.every(isLiteral)) return { kind: 'select', options: options(union.map((m) => m.slice(1, -1))) };
    if (union.every((m) => m === 'true' || m === 'false')) return { kind: 'toggle' };
    return control(src, union[0], name, tags, depth + 1);
  }
  const single = union[0] ?? t;
  if (isLiteral(single) || single === 'true' || single === 'false') return null;
  if (/^-?\d/.test(single)) return { kind: 'number' };
  const array = single.match(/^(?:readonly\s+)?([\s\S]+)\[\]$/) ?? single.match(/^(?:Readonly)?Array<([\s\S]+)>$/);
  if (array) return listControl(src, array[1], name, depth);
  if (single === 'string') return stringControl(name);
  if (single === 'number') return { kind: 'number', min: num(tags.min), max: num(tags.max) };
  if (single === 'boolean') return { kind: 'toggle' };
  if (HIDDEN_TYPE.test(single)) return null;
  const base = single.replace(/<[\s\S]*$/, '').replace(/^[\w$]+\./, '');
  if (WIX_TYPES[base]) return { kind: WIX_TYPES[base] } as Control;
  const decl = declaration(src, single.replace(/<[\s\S]*$/, ''));
  if (decl?.kind === 'enum') return { kind: 'select', options: [] };
  if (decl?.kind === 'alias') return control(src, decl.body, name, tags, depth + 1);
  return { kind: 'text' };
}

const num = (s?: string) => (s && !Number.isNaN(Number(s)) ? Number(s) : undefined);

function listControl(src: string, element: string, name: string, depth: number): Control {
  const el = unwrap(element);
  const isObject = el.startsWith('{') || ['interface', 'alias'].includes(declaration(src, el)?.kind ?? '');
  const fields = isObject ? toFields(src, typeMembers(src, el), depth + 1) : [];
  if (fields.length) return { kind: 'list', fields };
  return { kind: 'list', fields: [], item: control(src, el, name, {}, depth + 1) ?? { kind: 'text' } };
}

const HIDDEN_PROPS = new Set(['id', 'className', 'elementProps', 'wix']);

function toFields(src: string, list: Member[], depth = 0): Field[] {
  const fields: Field[] = [];
  for (const m of list) {
    if (HIDDEN_PROPS.has(m.name) || 'ignore' in m.tags || 'private' in m.tags) continue;
    const c = control(src, m.type, m.name, m.tags, depth);
    if (c && !fields.some((f) => f.name === m.name)) fields.push({ name: m.name, label: label(m.name), control: c });
  }
  const images = new Set(fields.filter((f) => f.control.kind === 'image').map((f) => f.name));
  return fields.filter((f) => !(f.control.kind === 'text' && (images.has(f.name.replace(/Alt$/, '')) || (f.name === 'alt' && images.size))));
}

function defaultExport(src: string) {
  const direct = /export\s+default\s+(?:async\s+)?function\s*[\w$]*\s*(?:<[^(]*>)?\s*\(/.exec(src);
  if (direct) return { open: direct.index + direct[0].length - 1 };
  const named = /export\s+default\s+(?:React\.)?(?:memo|forwardRef)?\(?\s*([\w$]+)\s*\)?\s*;?/.exec(src);
  if (!named) return undefined;
  const n = escapeRe(named[1]);
  const fn = new RegExp(`function\\s+${n}\\s*(?:<[^(]*>)?\\s*\\(`).exec(src);
  if (fn) return { open: fn.index + fn[0].length - 1 };
  const arrow = new RegExp(`(?:const|let)\\s+${n}\\s*(?::\\s*([^=]+))?=\\s*(?:React\\.)?(?:memo|forwardRef)?\\s*(?:<[^(]*>)?\\(?\\s*(?:function\\s*[\\w$]*)?\\s*(?:<[^(]*>)?\\(`).exec(src);
  if (!arrow) return undefined;
  return { open: arrow.index + arrow[0].length - 1, annotation: arrow[1]?.match(/<([\s\S]+)>/)?.[1] };
}

function propsAndDefaults(src: string) {
  const found = defaultExport(src);
  if (!found) return { type: undefined, defaults: {} };
  const params = src.slice(found.open + 1, matching(src, found.open));
  const first = splitTop(params, ',')[0] ?? '';
  const defaults: Record<string, string> = {};
  let rest = first;
  if (first.startsWith('{')) {
    const close = matching(first, 0);
    for (const entry of splitTop(first.slice(1, close), ',')) {
      if (entry.startsWith('...')) continue;
      const eq = assignAt(entry);
      const key = (eq < 0 ? entry : entry.slice(0, eq)).split(':')[0].trim();
      if (eq >= 0 && /^[\w$]+$/.test(key)) defaults[key] = entry.slice(eq + 1).trim();
    }
    rest = first.slice(close + 1);
  } else {
    rest = rest.replace(/^[\w$]+\s*/, '');
  }
  const colon = rest.match(/^\s*:\s*([\s\S]+)$/);
  const annotated = colon ? colon[1].slice(0, assignAt(colon[1]) < 0 ? undefined : assignAt(colon[1])).trim() : undefined;
  return { type: annotated ?? found.annotation, defaults };
}

const tagDefault = (value: string) => /^(['"`]).*\1$|^-?\d|^(true|false|null)$|^[\[{]/.test(value) ? value : JSON.stringify(value);

export function parseProps(tsx: string) {
  const src = tsx.replace(/\r/g, '');
  const { type, defaults } = propsAndDefaults(src);
  const list = type ? typeMembers(src, type) : [];
  for (const m of list) if (m.tags.default && !(m.name in defaults)) defaults[m.name] = tagDefault(m.tags.default);
  const fields = toFields(src, list);
  return {
    settings: fields.filter((f) => f.control.kind !== 'list'),
    items: fields.filter((f) => f.control.kind === 'list'),
    defaults: Object.fromEntries(fields.filter((f) => f.name in defaults).map((f) => [f.name, defaults[f.name]])),
  };
}

const wordSet = (s: string) => new Set(s.trim().split(/\s+/));
// @wix/react-component-schema CSS_PROPERTY_TYPE: zero-config types a var by its usage property when it is one of these
const CSS_PROPERTY_TYPES = wordSet(`
  background backgroundSize backgroundColor backgroundImage backgroundClip backgroundOrigin backgroundPosition backgroundRepeat backgroundAttachment
  margin marginTop marginRight marginBottom marginLeft marginInlineStart marginInlineEnd
  padding paddingTop paddingRight paddingBottom paddingLeft paddingInlineStart paddingInlineEnd
  border borderWidth borderStyle borderColor borderTop borderTopColor borderTopWidth borderTopStyle borderRight borderRightColor borderRightWidth borderRightStyle
  borderBottom borderBottomColor borderBottomWidth borderBottomStyle borderLeft borderLeftColor borderLeftWidth borderLeftStyle
  borderInlineStart borderInlineStartColor borderInlineStartWidth borderInlineStartStyle borderInlineEnd borderInlineEndColor borderInlineEndWidth borderInlineEndStyle
  borderRadius borderTopLeftRadius borderTopRightRadius borderBottomRightRadius borderBottomLeftRadius borderStartStartRadius borderStartEndRadius borderEndStartRadius borderEndEndRadius
  font fontFamily fontSize fontStretch fontStyle fontVariant fontWeight lineHeight color letterSpacing writingMode textAlign textTransform textShadow textOverflow textIndent
  textDecoration textDecorationColor textDecorationLine textDecorationStyle textDecorationThickness boxShadow opacity overflow display alignSelf justifyContent alignItems flexDirection
  height width gap columnGap rowGap filter backdropFilter objectFit objectPosition mixBlendMode isolation stroke strokeWidth strokeOpacity fill fillOpacity fillRule
  mask maskImage maskMode maskRepeat maskPosition maskClip maskOrigin maskSize maskComposite
`);
// editor-elements-panel-service supportedTypesData: the property types Studio's Design panel draws
const DESIGN_TYPES = wordSet(`
  backdropFilter background backgroundColor backgroundImage border borderBottom borderBottomColor borderBottomLeftRadius borderBottomRightRadius borderBottomStyle borderBottomWidth
  borderColor borderEndEndRadius borderEndStartRadius borderInlineEnd borderInlineEndColor borderInlineEndStyle borderInlineEndWidth borderInlineStart borderInlineStartColor
  borderInlineStartStyle borderInlineStartWidth borderLeft borderLeftColor borderLeftStyle borderLeftWidth borderRadius borderRight borderRightColor borderRightStyle borderRightWidth
  borderStartEndRadius borderStartStartRadius borderStyle borderTop borderTopColor borderTopLeftRadius borderTopRightRadius borderTopStyle borderTopWidth borderWidth boxShadow
  color columnGap fill fillOpacity filter flexDirection font fontFamily fontSize fontStyle fontWeight gap height justifyContent letterSpacing lineHeight opacity
  padding paddingBottom paddingInlineEnd paddingInlineStart paddingLeft paddingRight paddingTop rowGap stroke strokeOpacity strokeWidth textAlign textDecorationLine
  textIndent textShadow textTransform width
`);
const camel = (prop: string) => prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

const NAMED_COLORS = new Set(
  'transparent currentcolor black white red green blue yellow orange purple pink gray grey silver maroon olive lime teal navy aqua fuchsia brown gold beige ivory khaki coral salmon tomato crimson indigo violet orchid plum tan wheat linen snow azure lavender mintcream'.split(' '),
);
const COLOR_FN = /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i;
const LENGTH_UNITS = '(px|em|rem|ex|ch|lh|rlh|vw|vh|vi|vb|vmin|vmax|svh|lvh|dvh|svw|lvw|dvw|cqw|cqh|cqi|cqb|cm|mm|q|in|pt|pc)';
const NUMBER = '-?(\\d*\\.)?\\d+';

function valueKind(v: string): { kind: DesignKind; type: string } {
  const value = v.trim().toLowerCase();
  if (value.includes('var(')) return { kind: 'unsupported', type: 'string' };
  if (/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(value) || COLOR_FN.test(value) || NAMED_COLORS.has(value)) return { kind: 'color', type: 'color' };
  if (new RegExp(`^${NUMBER}${LENGTH_UNITS}$`).test(value) || value === '0') return { kind: 'length', type: 'length' };
  if (/^(calc|clamp|min|max|round|abs|mod|rem)\(/.test(value)) return { kind: 'length', type: 'length' };
  if (new RegExp(`^${NUMBER}(deg|rad|grad|turn)$`).test(value)) return { kind: 'angle', type: 'angle' };
  if (new RegExp(`^${NUMBER}m?s$`).test(value)) return { kind: 'unsupported', type: 'time' };
  if (new RegExp(`^${NUMBER}$`).test(value)) return { kind: 'number', type: 'number' };
  if (new RegExp(`^${NUMBER}%$`).test(value)) return { kind: 'unsupported', type: 'percentage' };
  return { kind: 'unsupported', type: 'string' };
}

function propertyKind(prop: string): { kind: DesignKind; type: string } | undefined {
  const type = camel(prop);
  if (!CSS_PROPERTY_TYPES.has(type)) return undefined;
  if (!DESIGN_TYPES.has(type)) return { kind: 'unsupported', type };
  if (/Color$|^(color|fill|stroke)$/.test(type)) return { kind: 'color', type };
  if (/Opacity$|^opacity$/.test(type)) return { kind: 'number', type };
  if (/Width$|Radius$|^(width|height|fontSize|letterSpacing|textIndent|gap|rowGap|columnGap|padding\w*)$/.test(type)) return { kind: 'length', type };
  if (type === 'fontFamily') return { kind: 'font', type };
  return { kind: 'text', type };
}

function syntaxKind(syntax: string): { kind: DesignKind; type: string; options?: Option[] } | undefined {
  const s = syntax.trim().replace(/^['"]|['"]$/g, '');
  const known: Record<string, { kind: DesignKind; type: string }> = {
    '<color>': { kind: 'color', type: 'color' },
    '<length>': { kind: 'length', type: 'length' },
    '<number>': { kind: 'number', type: 'number' },
    '<integer>': { kind: 'number', type: 'number' },
    '<angle>': { kind: 'angle', type: 'angle' },
    '<percentage>': { kind: 'unsupported', type: 'percentage' },
    '<length-percentage>': { kind: 'unsupported', type: 'length-percentage' },
    '<time>': { kind: 'unsupported', type: 'time' },
  };
  const first = s.split('|').map((x) => x.trim().replace(/[+#]$/, '')).find((x) => known[x]);
  if (first) return known[first];
  const idents = s.split('|').map((x) => x.trim());
  if (idents.length >= 2 && idents.every((x) => /^[a-z][\w-]*$/i.test(x))) return { kind: 'select', type: 'enum', options: options(idents) };
  return undefined;
}

const STATE_SELECTOR = /:(hover|focus|focus-visible|focus-within|active|checked|disabled|target|visited)\b/;

type Rule = { selector: string; decls: [string, string][]; secondary: boolean };

export function cssRules(css: string, parent = '', inAtRule = false): { rules: Rule[]; registered: Record<string, string> } {
  const rules: Rule[] = [];
  const registered: Record<string, string> = {};
  const decls: [string, string][] = [];
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") { i = css.indexOf(c, i + 1); if (i < 0) break; continue; }
    if (c === ';' || c === '}') {
      const d = css.slice(start, i).trim();
      const colon = d.indexOf(':');
      if (colon > 0 && !d.startsWith('@')) decls.push([d.slice(0, colon).trim().toLowerCase(), d.slice(colon + 1).trim()]);
      start = i + 1;
    } else if (c === '{') {
      const close = matching(css, i);
      const prelude = css.slice(start, i).trim();
      const body = css.slice(i + 1, close < 0 ? css.length : close);
      i = start = close < 0 ? css.length : close + 1;
      i--;
      const prop = prelude.match(/^@property\s+(--[\w-]+)/);
      if (prop) {
        const syntax = body.match(/syntax\s*:\s*([^;]+)/);
        if (syntax) registered[prop[1]] = syntax[1];
        continue;
      }
      if (/^@(keyframes|font-face|-webkit-keyframes)/.test(prelude)) continue;
      const selector = prelude.startsWith('@') ? parent : prelude.includes('&') ? prelude.replace(/&/g, parent) : parent ? `${parent} ${prelude}` : prelude;
      const inner = cssRules(body, selector, inAtRule || prelude.startsWith('@'));
      rules.push(...inner.rules);
      Object.assign(registered, inner.registered);
    }
  }
  const tail = css.slice(start).trim();
  const colon = tail.indexOf(':');
  if (colon > 0) decls.push([tail.slice(0, colon).trim().toLowerCase(), tail.slice(colon + 1).trim()]);
  if (parent && decls.length) rules.unshift({ selector: parent, decls, secondary: inAtRule || STATE_SELECTOR.test(parent) });
  return { rules, registered };
}

export function parseCssVars(css: string): CssVar[] {
  const { rules, registered } = cssRules(css.replace(/\/\*[\s\S]*?\*\//g, ''));
  const declared = new Map<string, { value: string; selector: string; secondary: boolean }>();
  const uses = new Map<string, Set<string>>();
  for (const rule of rules) {
    for (const [prop, value] of rule.decls) {
      const prev = declared.get(prop);
      if (prop.startsWith('--') && (!prev || (prev.secondary && !rule.secondary) || prev.selector === rule.selector))
        declared.set(prop, { value, selector: rule.selector, secondary: rule.secondary });
      for (const [, v] of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (!uses.has(v)) uses.set(v, new Set());
        uses.get(v)!.add(prop);
      }
    }
  }
  return [...declared].map(([name, { value, selector }]) => {
    const used = [...(uses.get(name) ?? [])];
    const kind = (registered[name] && syntaxKind(registered[name])) || (used.length === 1 && propertyKind(used[0])) || valueKind(value);
    return { name, label: label(name), value, selector, ...kind };
  });
}

export function parseSchema(tsx: string, css: string): Schema {
  return { ...parseProps(tsx), design: parseCssVars(css) };
}

export function defaultsSnippet(defaults: Record<string, string>) {
  const body = Object.entries(defaults)
    .map(([k, expr]) => `try { o[${JSON.stringify(k)}] = (${expr}); } catch (e) {}`)
    .join('\n');
  return `\nexport const __inspectorDefaults = () => {\nconst o = {};\n${body}\nreturn o;\n};\n`;
}

export function overrideCss(design: CssVar[], values: Record<string, string>) {
  const bySelector = new Map<string, string[]>();
  for (const v of design) {
    if (values[v.name] === undefined) continue;
    bySelector.set(v.selector, [...(bySelector.get(v.selector) ?? []), `${v.name}: ${values[v.name]} !important;`]);
  }
  return [...bySelector].map(([sel, decls]) => `${sel} { ${decls.join(' ')} }`).join('\n');
}
