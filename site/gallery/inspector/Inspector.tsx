import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Code } from '../edits';
import Segmented from '../Segmented';
import type { SandboxOverrides } from '../SandboxFrame';
import { defaultsSnippet, overrideCss, parseSchema, type Control, type CssVar, type Field, type Schema } from './parse';

type Values = Record<string, unknown>;
type Overrides = { props: Values; vars: Record<string, string> };
type Item = Record<string, unknown>;

export type InspectorFrame = {
  extraTsx: string;
  overrides: SandboxOverrides;
  onDefaults: (values: Values) => void;
};

const EMPTY: Overrides = { props: {}, vars: {} };

export function useInspector(code?: Code | null) {
  const schema = useMemo(() => (code ? parseSchema(code.tsx, code.css) : undefined), [code]);
  const [defaults, setDefaults] = useState<Values>({});
  const [overrides, setOverrides] = useState<Overrides>(EMPTY);
  useEffect(() => {
    setOverrides(EMPTY);
    setDefaults({});
  }, [code]);

  const extraTsx = useMemo(() => (schema ? defaultsSnippet(schema.defaults) : ''), [schema]);
  const frame = useMemo<InspectorFrame | undefined>(
    () =>
      schema && {
        extraTsx,
        overrides: { props: overrides.props, css: overrideCss(schema.design, overrides.vars) },
        onDefaults: setDefaults,
      },
    [schema, extraTsx, overrides],
  );
  const dirty = Object.keys(overrides.props).length + Object.keys(overrides.vars).length > 0;
  return {
    schema,
    frame,
    dirty,
    prop: (name: string) => (name in overrides.props ? overrides.props[name] : defaults[name]),
    cssVar: (v: CssVar) => overrides.vars[v.name] ?? v.value,
    setProp: (name: string, value: unknown) => setOverrides((o) => ({ ...o, props: { ...o.props, [name]: value } })),
    setVar: (name: string, value: string) => setOverrides((o) => ({ ...o, vars: { ...o.vars, [name]: value } })),
    reset: () => setOverrides(EMPTY),
  };
}

export type InspectorState = ReturnType<typeof useInspector>;

const text = (v: unknown) => (v === undefined || v === null ? '' : String(v));

function Row({ label, inline, children }: { label: string; inline?: boolean; children: ReactNode }) {
  return (
    <label className={inline ? 'g-insp__row g-insp__row--inline' : 'g-insp__row'}>
      <span className="g-insp__label">{label}</span>
      {children}
    </label>
  );
}

function UrlInput({ value, onChange, placeholder }: { value: unknown; onChange: (v: string) => void; placeholder: string }) {
  return <input className="g-insp__input" type="url" value={text(value)} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

function PropControl({ field, value, onChange }: { field: Field; value: unknown; onChange: (v: unknown) => void }) {
  const c = field.control;
  switch (c.kind) {
    case 'toggle':
      return (
        <Row label={field.label} inline>
          <input className="g-insp__switch" type="checkbox" role="switch" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
        </Row>
      );
    case 'number':
      return (
        <Row label={field.label}>
          <input
            className="g-insp__input"
            type="number"
            min={c.min}
            max={c.max}
            value={text(value)}
            onChange={(e) => {
              const n = e.target.valueAsNumber;
              onChange(Number.isNaN(n) ? undefined : Math.min(c.max ?? Infinity, Math.max(c.min ?? -Infinity, n)));
            }}
          />
        </Row>
      );
    case 'select':
      return (
        <Row label={field.label}>
          <select className="g-insp__input" value={text(value)} disabled={!c.options.length} onChange={(e) => onChange(e.target.value)}>
            {!c.options.length && <option>No options (TS enum)</option>}
            {c.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Row>
      );
    case 'image':
      return (
        <Row label={field.label}>
          <span className="g-insp__media">
            <span className="g-insp__thumb" style={value ? { backgroundImage: `url("${text(value).replace(/"/g, '%22')}")` } : undefined} />
            <UrlInput value={value} onChange={onChange} placeholder="Image URL" />
          </span>
        </Row>
      );
    case 'video':
      return <Row label={field.label}><UrlInput value={value} onChange={onChange} placeholder="Video URL" /></Row>;
    case 'link':
      return <Row label={field.label}><UrlInput value={value} onChange={onChange} placeholder="Web address" /></Row>;
    case 'date':
    case 'time':
      return <Row label={field.label}><input className="g-insp__input" type={c.kind} value={text(value)} onChange={(e) => onChange(e.target.value)} /></Row>;
    case 'richText':
      return <Row label={field.label}><textarea className="g-insp__input g-insp__input--area" value={text(value)} onChange={(e) => onChange(e.target.value)} /></Row>;
    case 'list':
      return null;
    default:
      return <Row label={field.label}><input className="g-insp__input" value={text(value)} onChange={(e) => onChange(e.target.value)} /></Row>;
  }
}

const blankItem = (fields: Field[], index: number): Item =>
  Object.fromEntries(fields.map((f) => [f.name, f.name === 'name' ? `Item ${index + 1}` : f.control.kind === 'toggle' ? false : '']));

function ItemList({ field, value, onChange }: { field: Field; value: unknown; onChange: (v: unknown[]) => void }) {
  const c = field.control as Extract<Control, { kind: 'list' }>;
  const items = Array.isArray(value) ? value : [];
  const [open, setOpen] = useState<number>();
  const update = (next: unknown[]) => onChange(next);
  const move = (i: number, step: number) => {
    const next = [...items];
    [next[i], next[i + step]] = [next[i + step], next[i]];
    update(next);
    if (open === i) setOpen(i + step);
  };
  const remove = (i: number) => {
    update(items.filter((_, j) => j !== i));
    setOpen(undefined);
  };
  const title = (item: unknown, i: number) => {
    const name = c.fields.length ? (item as Item | null)?.name : item;
    return text(name).trim() || `Item ${i + 1}`;
  };

  return (
    <div className="g-insp__list">
      <div className="g-insp__list-head">
        <span className="g-insp__label">{field.label}</span>
        <span className="g-muted">{items.length}</span>
      </div>
      <ol className="g-insp__items">
        {items.map((item, i) => (
          <li key={i} className="g-insp__item">
            <div className="g-insp__item-bar">
              <button type="button" className="g-insp__item-title" aria-expanded={open === i} onClick={() => setOpen(open === i ? undefined : i)}>
                {title(item, i)}
              </button>
              <button type="button" className="g-insp__icon" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="g-insp__icon" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button type="button" className="g-insp__icon" aria-label="Remove item" onClick={() => remove(i)}>×</button>
            </div>
            {open === i && (
              <div className="g-insp__item-body">
                {c.fields.length
                  ? c.fields.map((f) => (
                      <PropControl
                        key={f.name}
                        field={f}
                        value={(item as Item | null)?.[f.name]}
                        onChange={(v) => update(items.map((it, j) => (j === i ? { ...(it as Item), [f.name]: v } : it)))}
                      />
                    ))
                  : c.item && (
                      <PropControl
                        field={{ name: field.name, label: 'Value', control: c.item }}
                        value={item}
                        onChange={(v) => update(items.map((it, j) => (j === i ? v : it)))}
                      />
                    )}
              </div>
            )}
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="g-btn g-btn--ghost g-btn--sm"
        onClick={() => {
          update([...items, c.fields.length ? blankItem(c.fields, items.length) : '']);
          setOpen(items.length);
        }}
      >
        + Add item
      </button>
    </div>
  );
}

let probe: CanvasRenderingContext2D | null | undefined;

function toHex(color: string) {
  probe ??= document.createElement('canvas').getContext('2d');
  if (!probe) return '#000000';
  probe.fillStyle = '#000000';
  probe.fillStyle = color;
  return /^#[0-9a-f]{6}$/i.test(probe.fillStyle) ? probe.fillStyle : '#000000';
}

const UNITS = ['px', '%', 'em', 'rem', 'vw', 'vh'];

function DesignControl({ v, value, onChange }: { v: CssVar; value: string; onChange: (s: string) => void }) {
  const raw = <input className="g-insp__input" value={value} onChange={(e) => onChange(e.target.value)} />;
  const measure = value.trim().match(/^(-?(?:\d*\.)?\d+)([a-z%]*)$/i);
  switch (v.kind) {
    case 'color':
      return (
        <Row label={v.label}>
          <span className="g-insp__media">
            <input className="g-insp__swatch" type="color" value={toHex(value)} aria-label={`${v.label} colour`} onChange={(e) => onChange(e.target.value)} />
            {raw}
          </span>
        </Row>
      );
    case 'length':
    case 'angle': {
      if (!measure) return <Row label={v.label}>{raw}</Row>;
      const units = v.kind === 'angle' ? ['deg'] : UNITS.includes(measure[2]) || !measure[2] ? UNITS : [measure[2], ...UNITS];
      const unit = measure[2] || units[0];
      return (
        <Row label={v.label}>
          <span className="g-insp__media">
            <input className="g-insp__input" type="number" value={measure[1]} onChange={(e) => onChange(`${e.target.value || 0}${unit}`)} />
            <select className="g-insp__input g-insp__unit" value={unit} aria-label={`${v.label} unit`} onChange={(e) => onChange(`${measure[1]}${e.target.value}`)}>
              {units.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </span>
        </Row>
      );
    }
    case 'number':
      return <Row label={v.label}><input className="g-insp__input" type="number" value={value} onChange={(e) => onChange(e.target.value)} /></Row>;
    case 'select':
      return (
        <Row label={v.label}>
          <select className="g-insp__input" value={value} onChange={(e) => onChange(e.target.value)}>
            {v.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Row>
      );
    case 'text':
      return <Row label={v.label}>{raw}</Row>;
    case 'font': {
      const family = value.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
      return (
        <Row label={v.label}>
          <select className="g-insp__input" value={family} disabled title="Font picker in Studio; not editable in this preview">
            <option value={family}>{family}</option>
          </select>
        </Row>
      );
    }
    default:
      return (
        <div className="g-insp__row g-insp__row--off">
          <span className="g-insp__label">{v.label}</span>
          <span className="g-muted">No control in Studio ({v.type})</span>
        </div>
      );
  }
}

const partName = (selector: string) => selector.replace(/^\./, '');

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="g-insp__section">
      <h3 className="g-insp__heading">{title}</h3>
      <div className="g-insp__body">{children}</div>
    </section>
  );
}

export const controlCount = (schema: Schema) => schema.settings.length + schema.items.length + schema.design.length;

type InspectorTab = 'design' | 'settings';
const TABS = [{ value: 'design', label: 'Design' }, { value: 'settings', label: 'Settings' }] as const;

export default function Inspector({ schema, inspector }: { schema: Schema; inspector: InspectorState }) {
  const parts = [...new Set(schema.design.map((v) => v.selector))];
  const [tab, setTab] = useState<InspectorTab>(parts.length ? 'design' : 'settings');
  const empty = tab === 'design' ? !parts.length : !schema.settings.length && !schema.items.length;

  return (
    <div className="g-insp">
      <div className="g-insp__bar">
        <p className="g-muted">As Studio would show them. Changes play in the preview and are not saved.</p>
        <button type="button" className="g-btn g-btn--ghost g-btn--sm" disabled={!inspector.dirty} onClick={inspector.reset}>Reset</button>
      </div>
      <Segmented label="Inspector panel" value={tab} options={TABS} onChange={setTab} />
      {empty && <p className="g-muted">No {tab} controls in Studio.</p>}
      {tab === 'settings' && schema.settings.length > 0 && (
        <Section title="Settings">
          {schema.settings.map((f) => (
            <PropControl key={f.name} field={f} value={inspector.prop(f.name)} onChange={(v) => inspector.setProp(f.name, v)} />
          ))}
        </Section>
      )}
      {tab === 'settings' && schema.items.length > 0 && (
        <Section title="Manage Items">
          {schema.items.map((f) => (
            <ItemList key={f.name} field={f} value={inspector.prop(f.name)} onChange={(v) => inspector.setProp(f.name, v)} />
          ))}
        </Section>
      )}
      {tab === 'design' && parts.length > 0 && (
        <Section title="Design">
          {parts.map((part) => (
            <div key={part} className="g-insp__part">
              {parts.length > 1 && <p className="g-insp__part-name">{partName(part)}</p>}
              {schema.design.filter((v) => v.selector === part).map((v) => (
                <DesignControl key={v.name} v={v} value={inspector.cssVar(v)} onChange={(s) => inspector.setVar(v.name, s)} />
              ))}
            </div>
          ))}
        </Section>
      )}
    </div>
  );
}
