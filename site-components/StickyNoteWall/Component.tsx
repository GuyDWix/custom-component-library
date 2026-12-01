import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export type StickyColor = 'gold' | 'pink' | 'yellow' | 'blue' | 'green' | 'orange' | 'purple' | 'coral' | 'teal';
export type StickyFont = 'handwritten' | 'clean';

export interface StickyItem {
  text: string;
  tag: string;
  color: StickyColor;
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
  className?: string;
}

const DEFAULT_NOTES: StickyItem[] = [
  { text: 'Try a bolder headline', tag: 'Task', color: 'gold', x: 43, y: 5, tilt: -0.8 },
  { text: 'Add some sparkle', tag: 'Task', color: 'pink', x: 58, y: 31, tilt: 1.2 },
  { text: 'Brand ideas', tag: 'Context', color: 'yellow', x: 2, y: 38, tilt: 0.4 },
  { text: 'Same vibe, new twist', tag: '', color: 'blue', x: 37, y: 55, tilt: -0.6 },
  { text: 'Ship it on Friday', tag: 'P2', color: 'green', x: 65, y: 67, tilt: 1.6 },
];

const COLOR_CLASS: Record<StickyColor, string> = {
  gold: styles.colorGold,
  pink: styles.colorPink,
  yellow: styles.colorYellow,
  blue: styles.colorBlue,
  green: styles.colorGreen,
  orange: styles.colorOrange,
  purple: styles.colorPurple,
  coral: styles.colorCoral,
  teal: styles.colorTeal,
};

interface Pos {
  x: number;
  y: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

export default function StickyNotesBoard({
  notes = DEFAULT_NOTES,
  draggable = true,
  font = 'handwritten',
  noteSize = 30,
  className,
}: StickyNotesBoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ index: number; pointerId: number; startX: number; startY: number; origin: Pos } | null>(null);
  const [positions, setPositions] = useState<Pos[]>(() => notes.map((n) => ({ x: n.x, y: n.y })));
  const [order, setOrder] = useState<number[]>(() => notes.map((_, i) => i));
  const [dragging, setDragging] = useState<number | null>(null);

  const signature = notes.map((n) => `${n.x},${n.y}`).join('|');
  useEffect(() => {
    setPositions(notes.map((n) => ({ x: n.x, y: n.y })));
    setOrder(notes.map((_, i) => i));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const width = clamp(Number.isFinite(noteSize) ? noteSize : 30, 16, 48);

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
    if (!draggable || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const pos = positions[index] ?? { x: 0, y: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { index, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, origin: pos };
    raise(index);
    setDragging(index);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const board = boardRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !board) return;
    const rect = board.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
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
    place(index, e.currentTarget, x, y);
  };

  const rootClass = [styles.root, font === 'clean' ? styles.fontClean : styles.fontHand, className].filter(Boolean).join(' ');

  return (
    <section aria-label="Sticky notes" className={rootClass}>
      <div ref={boardRef} className={styles.board}>
        {notes.map((note, i) => {
          const pos = positions[i] ?? { x: note.x, y: note.y };
          const z = order.indexOf(i) + 1;
          const isDragging = dragging === i;
          const cls = [
            styles.note,
            COLOR_CLASS[note.color] ?? styles.colorYellow,
            draggable ? styles.movable : '',
            isDragging ? styles.lifted : '',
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
                inlineSize: `${width}%`,
                rotate: `${note.tilt}deg`,
                zIndex: z,
              }}
              role="group"
              aria-roledescription="sticky note"
              aria-label={note.tag ? `${note.text}, ${note.tag}` : note.text}
              aria-description={draggable ? 'Drag, or use the arrow keys to move this note' : undefined}
              tabIndex={draggable ? 0 : undefined}
              onPointerDown={(e) => onPointerDown(e, i)}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              {note.tag && <span className={styles.tag}>{note.tag}</span>}
              <p className={styles.text}>{note.text}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
