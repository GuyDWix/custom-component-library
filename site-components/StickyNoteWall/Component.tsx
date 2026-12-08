import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export type StickyFont = 'handwritten' | 'clean';

export interface StickyItem {
  text: string;
  heading: string;
  /** Color of this note's paper. Leave empty to use the default paper color. */
  bodyColor: string;
  /** Color of this note's top heading strip. Leave empty to use the default strip color. */
  stripColor: string;
  /** Left edge, in percent of the board width */
  x: number;
  /** Top edge, in percent of the board height */
  y: number;
  /** Rotation in degrees */
  tilt: number;
}

export interface StickyNotesBoardProps {
  notes?: StickyItem[];
  draggable?: boolean;
  font?: StickyFont;
  noteSize?: number;
  /** Paper color for every note at once. Leave empty to use each note's own color. */
  noteColor?: string;
  /** Heading strip color for every note at once. Leave empty to use each note's own strip color. */
  stripColor?: string;
  /** Width and height of one background grid square, in px */
  gridSize?: number;
  /** Size of the note text in px (headings stay the same) */
  textSize?: number;
  /** Visitors can double-click a note to edit its text and add a heading */
  editable?: boolean;
  /** Placeholder shown on the strip of a note that has no heading yet */
  addHeadingLabel?: string;
  className?: string;
}

const DEFAULT_NOTES: StickyItem[] = [
  { text: 'Brand workshop with the client: values, audience and tone of voice', heading: 'Strategy', bodyColor: '', stripColor: '#fcc209', x: 36, y: 6, tilt: -0.8 },
  { text: 'Sketch ten more logo marks', heading: 'Logo', bodyColor: '', stripColor: '#fe94fd', x: 51, y: 30, tilt: 1.2 },
  { text: 'Moodboard: warm neutrals, bold type, tactile paper, lots of white space', heading: 'Direction', bodyColor: '', stripColor: '#f3ff64', x: 6, y: 26, tilt: 0.4 },
  { text: 'Lock the final color palette', heading: '', bodyColor: '', stripColor: '#7fd1ff', x: 21, y: 50, tilt: -0.6 },
  { text: 'Send the brand guidelines to the client after Friday\'s review', heading: 'Delivery', bodyColor: '', stripColor: '#8efe5a', x: 68, y: 56, tilt: 1.6 },
];

interface Pos {
  x: number;
  y: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

export default function StickyNotesBoard({
  notes = DEFAULT_NOTES,
  draggable = true,
  font = 'clean',
  noteSize = 17,
  noteColor = '',
  stripColor = '',
  gridSize = 160,
  textSize = 20,
  editable = true,
  addHeadingLabel = 'Add heading',
  className,
}: StickyNotesBoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ index: number; pointerId: number; startX: number; startY: number; origin: Pos; rotated: boolean } | null>(null);
  const [positions, setPositions] = useState<Pos[]>(() => notes.map((n) => ({ x: n.x, y: n.y })));
  const [tilts, setTilts] = useState<number[]>(() => notes.map((n) => n.tilt));
  const [order, setOrder] = useState<number[]>(() => notes.map((_, i) => i));
  const [dragging, setDragging] = useState<number | null>(null);
  const [texts, setTexts] = useState<{ text: string; heading: string }[]>(() => notes.map((n) => ({ text: n.text, heading: n.heading })));
  const [editing, setEditing] = useState<number | null>(null);
  const [focusReq, setFocusReq] = useState<{ index: number; field: 'body' | 'tag'; n: number } | null>(null);

  const textSignature = notes.map((n) => `${n.text}\u0001${n.heading}`).join('|');
  useEffect(() => {
    setTexts(notes.map((n) => ({ text: n.text, heading: n.heading })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textSignature]);

  useEffect(() => {
    if (!focusReq) return;
    const el = boardRef.current?.querySelector<HTMLElement>(`[data-note="${focusReq.index}"] [data-field="${focusReq.field}"]`);
    if (!el) return;
    el.focus();
    if (el instanceof HTMLInputElement) {
      el.setSelectionRange(el.value.length, el.value.length);
    } else {
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  }, [focusReq]);

  const startEdit = (index: number, field: 'body' | 'tag') => {
    if (!editable) return;
    dragRef.current = null;
    setDragging(null);
    raise(index);
    setEditing(index);
    setFocusReq((r) => ({ index, field, n: (r?.n ?? 0) + 1 }));
  };

  const stopEdit = (index: number, refocus: boolean) => {
    setEditing((e) => (e === index ? null : e));
    if (refocus) boardRef.current?.querySelector<HTMLElement>(`[data-note="${index}"]`)?.focus();
  };

  const signature = notes.map((n) => `${n.x},${n.y},${n.tilt}`).join('|');
  useEffect(() => {
    setPositions(notes.map((n) => ({ x: n.x, y: n.y })));
    setTilts(notes.map((n) => n.tilt));
    setOrder(notes.map((_, i) => i));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const gridId = `grid${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const cell = clamp(Number.isFinite(gridSize) ? gridSize : 160, 40, 600);
  const bodySize = clamp(Number.isFinite(textSize) ? textSize : 20, 12, 40);
  const bodyScale = font === 'handwritten' ? 1.3 : 1;
  const bodyFontSize = `clamp(${Math.min(14, bodySize) * bodyScale}px, ${((bodySize * 10.5) / 24) * bodyScale}cqi, ${bodySize * bodyScale}px)`;
  const width = clamp(Number.isFinite(noteSize) ? noteSize : 17, 10, 40);

  const place = (index: number, el: HTMLElement, x: number, y: number) => {
    const board = boardRef.current;
    if (!board) return;
    const rect = board.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const wPct = (el.offsetWidth / rect.width) * 100;
    const hPct = (el.offsetHeight / rect.height) * 100;
    const next = { x: clamp(x, 0, 100 - wPct), y: clamp(y, 0, 100 - hPct) };
    setPositions((prev) => prev.map((p, i) => (i === index ? next : p)));
  };

  const raise = (index: number) => setOrder((o) => [...o.filter((k) => k !== index), index]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>, index: number) => {
    if (editing === index || !draggable || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const pos = positions[index] ?? { x: 0, y: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { index, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, origin: pos, rotated: false };
    raise(index);
    setDragging(index);
  };

  // Each time a note is moved it settles at a new, very slight angle (between -5 and +5 degrees).
  const retilt = (index: number) => {
    const next = Math.round((Math.random() * 10 - 5) * 10) / 10;
    setTilts((prev) => prev.map((v, i) => (i === index ? next : v)));
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const board = boardRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !board) return;
    const rect = board.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (!drag.rotated && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 3) {
      drag.rotated = true;
      retilt(drag.index);
    }
    const dx = ((e.clientX - drag.startX) / rect.width) * 100;
    const dy = ((e.clientY - drag.startY) / rect.height) * 100;
    place(drag.index, e.currentTarget, drag.origin.x + dx, drag.origin.y + dy);
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, index: number) => {
    if (editing === index) {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopEdit(index, true);
      }
      return;
    }
    if (editable && e.key === 'Enter') {
      e.preventDefault();
      startEdit(index, 'body');
      return;
    }
    if (!draggable) return;
    const step = e.shiftKey ? 6 : 2;
    const pos = positions[index] ?? { x: 0, y: 0 };
    let { x, y } = pos;
    if (e.key === 'ArrowLeft') x -= step;
    else if (e.key === 'ArrowRight') x += step;
    else if (e.key === 'ArrowUp') y -= step;
    else if (e.key === 'ArrowDown') y += step;
    else return;
    e.preventDefault();
    raise(index);
    retilt(index);
    place(index, e.currentTarget, x, y);
  };

  const rootClass = [styles.root, font === 'clean' ? styles.fontClean : styles.fontHand, className].filter(Boolean).join(' ');

  return (
    <section aria-label="Sticky notes" className={rootClass}>
      <div ref={boardRef} className={styles.board}>
        <svg className={styles.grid} aria-hidden="true" focusable="false">
          <defs>
            <pattern id={gridId} width={cell} height={cell} patternUnits="userSpaceOnUse" x={-1} y={-1}>
              <rect width={cell} height={1} fill="currentColor" />
              <rect width={1} height={cell} fill="currentColor" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${gridId})`} />
        </svg>
        {notes.map((note, i) => {
          const pos = positions[i] ?? { x: note.x, y: note.y };
          const z = order.indexOf(i) + 1;
          const isDragging = dragging === i;
          const isEditing = editing === i;
          const current = texts[i] ?? { text: note.text, heading: note.heading };
          const cls = [
            styles.note,
            draggable && !isEditing ? styles.movable : '',
            isDragging ? styles.lifted : '',
            isEditing ? styles.editing : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <div
              key={i}
              className={cls}
              style={{
                insetInlineStart: `${pos.x}%`,
                insetBlockStart: `${pos.y}%`,
                ['--note-width' as string]: `${width}%`,
                backgroundColor: noteColor || note.bodyColor || undefined,
                rotate: `${tilts[i] ?? note.tilt}deg`,
                zIndex: z,
              }}
              data-note={i}
              role="group"
              aria-roledescription="sticky note"
              aria-label={current.heading ? `${current.text}, ${current.heading}` : current.text}
              aria-description={
                [draggable ? 'Drag, or use the arrow keys to move this note' : '', editable ? 'Press Enter to edit' : '']
                  .filter(Boolean)
                  .join('. ') || undefined
              }
              tabIndex={draggable || editable ? 0 : undefined}
              onDoubleClick={() => startEdit(i, 'body')}
              onBlur={(e) => {
                if (isEditing && !e.currentTarget.contains(e.relatedTarget as Node | null)) stopEdit(i, false);
              }}
              onPointerDown={(e) => onPointerDown(e, i)}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              <div className={styles.strip} style={{ backgroundColor: stripColor || note.stripColor || undefined }} aria-hidden="true" />
              <div className={styles.content}>
                {current.heading || isEditing ? (
                  <input
                    className={`${styles.tag} ${styles.tagInput}`}
                    data-field="tag"
                    value={current.heading}
                    readOnly={!isEditing}
                    tabIndex={-1}
                    placeholder={addHeadingLabel}
                    aria-label="Heading"
                    onChange={(e) => {
                      const v = e.target.value;
                      setTexts((prev) => prev.map((t0, k) => (k === i ? { ...t0, heading: v } : t0)));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        startEdit(i, 'body');
                      }
                    }}
                  />
                ) : editable ? (
                  <button
                    type="button"
                    className={`${styles.tag} ${styles.addHeading}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => startEdit(i, 'tag')}
                  >
                    {addHeadingLabel}
                  </button>
                ) : null}
                <p
                  className={styles.text}
                  data-field="body"
                  style={{ fontSize: bodyFontSize }}
                  contentEditable={isEditing ? 'plaintext-only' : undefined}
                  suppressContentEditableWarning
                  aria-label={isEditing ? 'Note text' : undefined}
                  onBlur={(e) => {
                    if (!isEditing) return;
                    const v = e.currentTarget.innerText;
                    setTexts((prev) => prev.map((t0, k) => (k === i ? { ...t0, text: v } : t0)));
                  }}
                >
                  {current.text}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
