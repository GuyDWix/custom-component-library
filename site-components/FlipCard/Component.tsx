import { useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './Component.module.css';

export interface GiftCardFlipProps {
  image?: string;
  imageAlt?: string;
  brandName?: string;
  amount?: string;
  cardLabel?: string;
  recipient?: string;
  valueLabel?: string;
  validityLabel?: string;
  validity?: string;
  codeLabel?: string;
  code?: string;
  copyLabel?: string;
  copiedLabel?: string;
  copyFailedLabel?: string;
  terms?: string;
  frontLabel?: string;
  backLabel?: string;
  flipTrigger?: 'click' | 'hover';
  flipSpeed?: 'slow' | 'normal' | 'fast';
  className?: string;
}

export default function GiftCardFlip({
  image = 'https://static.wixstatic.com/media/2245eb_8522940185c944a59eb09fe5f063e7bf~mv2.png',
  imageAlt = 'Woman in a cream jacket crouching on a rock against a blue sky',
  brandName = 'Lumen Studio',
  amount = '$50',
  cardLabel = 'Gift Card',
  recipient = 'For you, from us. Redeem online and in our stores',
  valueLabel = 'Value',
  validityLabel = 'Valid for',
  validity = '12 months',
  codeLabel = 'Code',
  code = 'LUMN-4K7Q-92XD',
  copyLabel = 'Copy code',
  copiedLabel = 'Copied',
  copyFailedLabel = 'Press Ctrl+C',
  terms = 'Redeem online or in store. Cannot be exchanged for cash.',
  frontLabel = 'Card',
  backLabel = 'Details',
  flipTrigger = 'hover',
  flipSpeed = 'normal',
  className,
}: GiftCardFlipProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [touched, setTouched] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'failed'>('idle');
  const [copyCount, setCopyCount] = useState(0);
  const copied = copyState === 'done';
  // Shrink the headline so its longest word never breaks mid-word.
  const longestWord = Math.max(4, ...cardLabel.split(/\s+/).map((w) => w.length));
  const headlineSize = Math.max(2.6, Math.min(5.4, 24 / (longestWord * 0.5)));
  const rootRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const leaveTimer = useRef<number | undefined>(undefined);
  const lastPointer = useRef('mouse');
  const pinned = useRef(false);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(leaveTimer.current);
    },
    [],
  );

  const flip = (next: boolean) => {
    setTouched(true);
    setFlipped(next);
  };

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = tiltRef.current;
    if (!el || e.pointerType !== 'mouse') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--rx', `${(-y * 3.5).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(x * 4.5).toFixed(2)}deg`);
    el.style.setProperty('--px', x.toFixed(3));
    el.style.setProperty('--py', y.toFixed(3));
  };

  const onLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = tiltRef.current;
    if (el) {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
      el.style.setProperty('--px', '0');
      el.style.setProperty('--py', '0');
    }
    if (flipTrigger === 'hover' && e.pointerType === 'mouse' && !pinned.current) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = window.setTimeout(() => flip(false), 160);
    }
  };

  const onEnter = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (flipTrigger === 'hover' && e.pointerType === 'mouse' && !pinned.current) {
      window.clearTimeout(leaveTimer.current);
      flip(true);
    }
  };

  const onFlipClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    // With hover, a real mouse click would undo the hover flip; keyboard and touch still toggle.
    if (flipTrigger === 'hover' && e.detail > 0 && lastPointer.current === 'mouse') return;
    pinned.current = false;
    flip(!flipped);
  };

  const choose = (back: boolean) => {
    // The toggle holds its choice even when the pointer leaves the card.
    window.clearTimeout(leaveTimer.current);
    pinned.current = back;
    flip(back);
  };

  const showCopyResult = (ok: boolean) => {
    setCopyState(ok ? 'done' : 'failed');
    setCopyCount((n) => n + 1);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopyState('idle'), ok ? 1800 : 2600);
  };

  const copy = async () => {
    // 1. Copy event: runs inside the click, works in most embedded pages.
    let ok = false;
    const onCopyEvent = (e: ClipboardEvent) => {
      e.clipboardData?.setData('text/plain', code);
      e.preventDefault();
    };
    document.addEventListener('copy', onCopyEvent);
    try {
      const field = document.createElement('textarea');
      field.value = code;
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      (rootRef.current ?? document.body).appendChild(field);
      field.select();
      ok = document.execCommand('copy');
      field.remove();
    } catch {
      ok = false;
    }
    document.removeEventListener('copy', onCopyEvent);
    // 2. Modern clipboard API.
    if (!ok) {
      try {
        await navigator.clipboard.writeText(code);
        ok = true;
      } catch {
        ok = false;
      }
    }
    // 3. Blocked everywhere: select the code so a visitor can press copy themselves.
    if (!ok && codeRef.current) {
      const range = document.createRange();
      range.selectNodeContents(codeRef.current);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    showCopyResult(ok);
  };

  return (
    <div
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      data-speed={flipSpeed}
      data-flipped={flipped}
      data-touched={touched}
    >
      <div className={styles.stage}>
        <div
          className={styles.hit}
          onPointerMove={onMove}
          onPointerLeave={onLeave}
          onPointerEnter={onEnter}
          onPointerDown={(e) => {
            lastPointer.current = e.pointerType;
          }}
        >
          <div className={styles.rise}>
            <div className={styles.tilt} ref={tiltRef}>
              <div className={styles.flip}>
                <div className={styles.front} aria-hidden={flipped}>
                  <span className={styles.media} aria-hidden={!image || imageFailed ? true : undefined}>
                    {image && !imageFailed ? (
                      <img className={styles.photo} src={image} alt={imageAlt} onError={() => setImageFailed(true)} />
                    ) : null}
                  </span>
                  <span className={styles.scrim} aria-hidden="true" />
                  <span className={styles.brand}>{brandName}</span>
                  <span className={styles.headline} style={{ fontSize: `${headlineSize.toFixed(2)}em` }}>
                    <span className={styles.label}>{cardLabel}</span>
                    <span className={styles.amount}>{amount}</span>
                  </span>
                  <span className={styles.recipient}>{recipient}</span>
                  <span className={styles.validity}>
                    {validityLabel}
                    <br />
                    {validity}
                  </span>
                </div>
                <div className={styles.back} aria-hidden={!flipped}>
                  <span className={styles.backBrand}>{brandName}</span>
                  <span className={styles.backLabel}>{cardLabel}</span>
                  <span className={styles.backAmount}>{amount}</span>
                  <dl className={styles.rows}>
                    <div className={styles.row}>
                      <dt>{valueLabel}</dt>
                      <dd>{amount}</dd>
                    </div>
                    <div className={styles.row}>
                      <dt>{validityLabel}</dt>
                      <dd>{validity}</dd>
                    </div>
                    <div className={styles.row}>
                      <dt>{codeLabel}</dt>
                      <dd className={styles.code} ref={codeRef}>
                        {code}
                      </dd>
                    </div>
                  </dl>
                  <span className={styles.terms}>{terms}</span>
                </div>
              </div>
              <button
                type="button"
                className={styles.flipper}
                aria-pressed={flipped}
                aria-label={`Flip gift card, showing the ${flipped ? 'back' : 'front'}`}
                onClick={onFlipClick}
              />
              <button
                type="button"
                className={[styles.copy, copyState === 'done' ? (copyCount % 2 ? styles.doneA : styles.doneB) : copyState === 'failed' ? (copyCount % 2 ? styles.failA : styles.failB) : ''].filter(Boolean).join(' ')}
                tabIndex={flipped ? 0 : -1}
                aria-hidden={!flipped}
                onClick={copy}
              >
                {copied ? (
                  <>
                    <svg className={styles.check} viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M3 8.6l3.1 3.1L13 4.9" />
                    </svg>
                    {copiedLabel}
                  </>
                ) : copyState === 'failed' ? (
                  copyFailedLabel
                ) : (
                  copyLabel
                )}
              </button>
            </div>
          </div>
          <span className={styles.shadow} aria-hidden="true" />
        </div>
        <div className={styles.toggle} role="group" aria-label="Card side">
          <span className={styles.knob} aria-hidden="true" />
          <button type="button" className={styles.side} aria-pressed={!flipped} onClick={() => choose(false)}>
            {frontLabel}
          </button>
          <button type="button" className={styles.side} aria-pressed={flipped} onClick={() => choose(true)}>
            {backLabel}
          </button>
        </div>
      </div>
      <span className={styles.live} role="status">
        {copied ? copiedLabel : copyState === 'failed' ? copyFailedLabel : ''}
      </span>
    </div>
  );
}
