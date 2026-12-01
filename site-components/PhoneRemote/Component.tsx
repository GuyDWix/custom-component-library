import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import styles from './Component.module.css';

/** One slide of the showcase. */
export interface PhoneRemoteSlide {
  /** Photograph that fills the stage. Leave empty for a painted tone. */
  image?: string;
  /** Description of the photograph for screen readers. */
  alt?: string;
  /** Slide title, shown large over the photograph. */
  title?: string;
  /** Longer text shown when the visitor opens the details. */
  text?: string;
}

export interface PhoneRemoteProps {
  /** The slides, in order. */
  slides?: PhoneRemoteSlide[];
  /**
   * Address of a WebSocket relay (wss://...). With it, a phone on any network
   * drives the big screen. Without it the link only works between tabs and
   * windows of the same browser.
   */
  relayUrl?: string;
  /** Page the code should open on the phone. Defaults to the current page. */
  remoteUrl?: string;
  /** Line beside the code on the big screen. */
  scanLabel?: string;
  /** Status while no phone is paired. */
  waitingLabel?: string;
  /** Status once a phone is paired. */
  connectedLabel?: string;
  /** Status on the phone while it looks for the big screen. */
  searchingLabel?: string;
  /** Name of the previous-slide control. */
  previousLabel?: string;
  /** Name of the next-slide control. */
  nextLabel?: string;
  /** Name of the control that opens the slide text. */
  detailsLabel?: string;
  /** Name of the control that closes the slide text. */
  closeLabel?: string;
  /** Button on the phone that ends the pairing. */
  disconnectLabel?: string;
  /** Show the small on-screen remote docked on the stage. */
  showMiniRemote?: boolean;
  /** How the slides travel after a swipe. */
  glide?: 'crisp' | 'smooth' | 'floaty';
  className?: string;
}

const photo = (id: string) =>
  `https://images.unsplash.com/photo-${id}?w=1600&h=1000&fit=crop&q=80`;

const DEFAULT_SLIDES: PhoneRemoteSlide[] = [
  {
    image: photo('1515886657613-9f3515b0c78f'),
    alt: 'Model in a yellow tracksuit on an outdoor basketball court',
    title: 'The yellow set',
    text: 'Heavy loopback cotton, dyed in the piece so the colour sits deep. Cut wide through the leg with a drawcord waist.',
  },
  {
    image: photo('1509631179647-0177331693ae'),
    alt: 'Model in a white top and striped wide trousers against a green wall',
    title: 'Wide stripe',
    text: 'A high waist and a full leg in chalk-stripe twill. Made in small runs and pressed by hand.',
  },
  {
    image: photo('1529139574466-a303027c1d8b'),
    alt: 'Model in a red printed tee under a black jacket',
    title: 'Street layer',
    text: 'A boxy printed tee under a waxed cotton jacket. Light enough to carry, warm enough to keep on.',
  },
  {
    image: photo('1539109136881-3be0616acf4b'),
    alt: 'Model in a long blue coat with a pink belt bag in front of a cathedral',
    title: 'The long coat',
    text: 'Double-faced wool, left unlined so it hangs straight from the shoulder and moves when you do.',
  },
  {
    image: photo('1496747611176-843222e1e57c'),
    alt: 'Model in a floral wrap dress by the sea at dusk',
    title: 'Late summer',
    text: 'A wrap dress in printed viscose that dries in an hour and never needs an iron.',
  },
];

/* ------------------------------------------------------------------ */
/* QR code encoder: byte mode, error correction M, versions 1 to 10.  */
/* Returns a square grid of dark (true) and light (false) modules,    */
/* or null when the text is too long for version 10 (213 bytes).      */
/* ------------------------------------------------------------------ */
// QR-BEGIN
const QR_TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const QR_EC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const QR_BLOCK_COUNT = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const QR_ALIGNMENT = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

const QR_EXP: number[] = [];
const QR_LOG: number[] = [];
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    QR_EXP[i] = x;
    QR_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) QR_EXP[i] = QR_EXP[i - 255];
})();

function qrMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : QR_EXP[QR_LOG[a] + QR_LOG[b]];
}

function qrErrorWords(data: number[], ecLen: number): number[] {
  let gen = [1];
  for (let i = 0; i < ecLen; i++) {
    const next: number[] = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= qrMul(gen[j], QR_EXP[i]);
    }
    gen = next;
  }
  const res = data.concat(new Array(ecLen).fill(0));
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef === 0) continue;
    for (let j = 1; j < gen.length; j++) res[i + j] ^= qrMul(gen[j], coef);
  }
  return res.slice(data.length);
}

function qrUtf8(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < text.length) {
      const d = text.charCodeAt(i + 1);
      if (d >= 0xdc00 && d < 0xe000) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else
      out.push(
        0xf0 | (c >> 18),
        0x80 | ((c >> 12) & 63),
        0x80 | ((c >> 6) & 63),
        0x80 | (c & 63),
      );
  }
  return out;
}

function qrMaskBit(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function qrPenalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0;
  let dark = 0;
  const finderA = [true, false, true, true, true, false, true, false, false, false, false];
  const finderB = [false, false, false, false, true, false, true, true, true, false, true];
  for (let a = 0; a < n; a++) {
    for (let pass = 0; pass < 2; pass++) {
      let run = 1;
      for (let b = 0; b < n; b++) {
        const cur = pass === 0 ? m[a][b] : m[b][a];
        if (pass === 0 && cur) dark++;
        if (b > 0) {
          const prev = pass === 0 ? m[a][b - 1] : m[b - 1][a];
          if (cur === prev) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
        if (b + 11 <= n) {
          let isA = true;
          let isB = true;
          for (let k = 0; k < 11; k++) {
            const v = pass === 0 ? m[a][b + k] : m[b + k][a];
            if (v !== finderA[k]) isA = false;
            if (v !== finderB[k]) isB = false;
          }
          if (isA) score += 40;
          if (isB) score += 40;
        }
      }
    }
  }
  for (let y = 0; y < n - 1; y++) {
    for (let x = 0; x < n - 1; x++) {
      const c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
    }
  }
  score += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return score;
}

export function encodeQr(text: string): boolean[][] | null {
  const bytes = qrUtf8(text);
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    const dataWords = QR_TOTAL_CODEWORDS[v] - QR_EC_PER_BLOCK[v] * QR_BLOCK_COUNT[v];
    if (bytes.length <= dataWords - (v < 10 ? 2 : 3)) {
      version = v;
      break;
    }
  }
  if (!version) return null;

  /* Data bits: mode 0100, character count, the bytes, terminator, padding. */
  const ecLen = QR_EC_PER_BLOCK[version];
  const blockCount = QR_BLOCK_COUNT[version];
  const dataLen = QR_TOTAL_CODEWORDS[version] - ecLen * blockCount;
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(4, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, dataLen * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let k = 0; k < 8; k++) byte = (byte << 1) | bits[i + k];
    data.push(byte);
  }
  for (let pad = 0xec; data.length < dataLen; pad ^= 0xec ^ 0x11) data.push(pad);

  /* Split into blocks (short ones first), add error words, interleave. */
  const shortLen = Math.floor(dataLen / blockCount);
  const shortCount = blockCount - (dataLen % blockCount);
  const blocks: number[][] = [];
  const ecBlocks: number[][] = [];
  for (let b = 0, at = 0; b < blockCount; b++) {
    const len = shortLen + (b >= shortCount ? 1 : 0);
    const block = data.slice(at, at + len);
    at += len;
    blocks.push(block);
    ecBlocks.push(qrErrorWords(block, ecLen));
  }
  const words: number[] = [];
  for (let i = 0; i <= shortLen; i++) {
    for (const block of blocks) if (i < block.length) words.push(block[i]);
  }
  for (let i = 0; i < ecLen; i++) for (const block of ecBlocks) words.push(block[i]);

  /* Function patterns. */
  const n = version * 4 + 17;
  const grid: boolean[][] = [];
  const fixed: boolean[][] = [];
  for (let y = 0; y < n; y++) {
    grid.push(new Array(n).fill(false));
    fixed.push(new Array(n).fill(false));
  }
  const set = (x: number, y: number, dark: boolean) => {
    grid[y][x] = dark;
    fixed[y][x] = true;
  };
  for (let i = 0; i < n; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, d !== 2 && d !== 4);
      }
    }
  };
  finder(3, 3);
  finder(n - 4, 3);
  finder(3, n - 4);
  const align = QR_ALIGNMENT[version];
  for (const cy of align) {
    for (const cx of align) {
      const corner =
        (cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6);
      if (corner) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  const drawFormat = (target: boolean[][], mask: number) => {
    const value = mask; /* level M is 00, so the five data bits are just the mask */
    let rem = value;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const word = ((value << 10) | rem) ^ 0x5412;
    const bit = (i: number) => ((word >>> i) & 1) === 1;
    const put = (x: number, y: number, dark: boolean) => {
      target[y][x] = dark;
      fixed[y][x] = true;
    };
    for (let i = 0; i <= 5; i++) put(8, i, bit(i));
    put(8, 7, bit(6));
    put(8, 8, bit(7));
    put(7, 8, bit(8));
    for (let i = 9; i < 15; i++) put(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) put(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) put(8, n - 15 + i, bit(i));
    put(8, n - 8, true);
  };
  drawFormat(grid, 0);
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const word = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((word >>> i) & 1) === 1;
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }

  /* Data modules in the two-column zigzag, bottom right upwards. */
  let at = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? n - 1 - vert : vert;
        if (fixed[y][x]) continue;
        if (at < words.length * 8) {
          grid[y][x] = ((words[at >>> 3] >>> (7 - (at & 7))) & 1) === 1;
        }
        at++;
      }
    }
  }

  /* Try the eight masks, keep the one with the lowest penalty. */
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const trial = grid.map((row) => row.slice());
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!fixed[y][x] && qrMaskBit(mask, x, y)) trial[y][x] = !trial[y][x];
      }
    }
    drawFormat(trial, mask);
    const score = qrPenalty(trial);
    if (score < bestScore) {
      bestScore = score;
      best = trial;
    }
  }
  return best;
}
// QR-END

/** Rounded data modules as one path; the three finders are drawn apart. */
function qrDataPath(grid: boolean[][]): string {
  const n = grid.length;
  const o = 0.05;
  const s = 0.9;
  const r = 0.26;
  const e = s - 2 * r;
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!grid[y][x]) continue;
      const inFinder = (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
      if (inFinder) continue;
      d +=
        `M${(x + o + r).toFixed(2)} ${(y + o).toFixed(2)}h${e}a${r} ${r} 0 0 1 ${r} ${r}v${e}` +
        `a${r} ${r} 0 0 1 ${-r} ${r}h${-e}a${r} ${r} 0 0 1 ${-r} ${-r}v${-e}` +
        `a${r} ${r} 0 0 1 ${r} ${-r}z`;
    }
  }
  return d;
}

/* ------------------------------------------------------------------ */
/* Transport. Two devices cannot reach each other without a relay, so  */
/* the link is a tiny interface with two implementations.              */
/*                                                                    */
/* 1. BroadcastChannel (default): tabs and windows of ONE browser.     */
/* 2. WebSocket relay (when relayUrl is set): any two devices.         */
/*                                                                    */
/* Relay protocol, JSON text frames:                                   */
/*   first frame after the socket opens                                */
/*     {"type":"join","room":"<pairing code>"}                         */
/*   every later frame is one of the messages below with               */
/*     "room":"<pairing code>" added; the relay forwards it unchanged  */
/*     to every OTHER socket that joined the same room.                */
/*                                                                    */
/* Messages (all carry "from": sender id, "role": stage|remote|mini):  */
/*   hello   remote  -> stage   I am here, send me the state           */
/*   ping    remote  -> stage   still here (every 1.5s)                */
/*   bye     remote  -> stage   leaving                                */
/*   nav     remote  -> stage   {dir: 1|-1, v: pad widths per second}  */
/*   point   remote  -> stage   {x, y: 0..1, on: boolean}              */
/*   details remote  -> stage   toggle the slide text                  */
/*   state   stage   -> remotes {index, count, open, title}            */
/* ------------------------------------------------------------------ */
interface WireMessage {
  type: string;
  from: string;
  role: 'stage' | 'remote' | 'mini';
  room?: string;
  dir?: number;
  v?: number;
  x?: number;
  y?: number;
  on?: boolean;
  index?: number;
  count?: number;
  open?: boolean;
  title?: string;
}

interface Transport {
  send(message: WireMessage): void;
  close(): void;
}

type Listener = (message: WireMessage) => void;

/* Same-page fallback for browsers without BroadcastChannel. */
const localBus = new Map<string, Set<Listener>>();

function openChannel(room: string, onMessage: Listener): Transport {
  const name = `phone-remote:${room}`;
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(name);
    channel.onmessage = (event: MessageEvent) => {
      const m = event.data as WireMessage | null;
      if (m && typeof m.type === 'string') onMessage(m);
    };
    return {
      send: (message) => {
        try {
          channel.postMessage(message);
        } catch {
          /* channel already closed */
        }
      },
      close: () => channel.close(),
    };
  }
  let peers = localBus.get(name);
  if (!peers) {
    peers = new Set();
    localBus.set(name, peers);
  }
  const group = peers;
  group.add(onMessage);
  return {
    send: (message) => {
      group.forEach((peer) => {
        if (peer !== onMessage) window.setTimeout(() => peer(message), 0);
      });
    },
    close: () => {
      group.delete(onMessage);
    },
  };
}

function openRelay(url: string, room: string, onMessage: Listener): Transport {
  let socket: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let timer = 0;
  const queue: string[] = [];
  const retry = () => {
    if (closed) return;
    attempt = Math.min(attempt + 1, 4);
    timer = window.setTimeout(connect, 400 * 2 ** attempt);
  };
  function connect() {
    if (closed) return;
    let next: WebSocket;
    try {
      next = new WebSocket(url);
    } catch {
      retry();
      return;
    }
    socket = next;
    next.onopen = () => {
      attempt = 0;
      next.send(JSON.stringify({ type: 'join', room }));
      while (queue.length) next.send(queue.shift() as string);
    };
    next.onmessage = (event: MessageEvent) => {
      try {
        const m = JSON.parse(String(event.data)) as WireMessage | null;
        if (m && typeof m.type === 'string' && (!m.room || m.room === room)) onMessage(m);
      } catch {
        /* not ours */
      }
    };
    next.onclose = () => {
      if (socket === next) socket = null;
      retry();
    };
    next.onerror = () => {
      try {
        next.close();
      } catch {
        /* already closing */
      }
    };
  }
  connect();
  return {
    send: (message) => {
      const frame = JSON.stringify({ ...message, room });
      if (socket && socket.readyState === 1) socket.send(frame);
      else if (message.type !== 'point' && queue.length < 16) queue.push(frame);
    },
    close: () => {
      closed = true;
      window.clearTimeout(timer);
      if (socket) {
        socket.onclose = null;
        try {
          socket.close();
        } catch {
          /* already closed */
        }
      }
    },
  };
}

interface Snapshot {
  index: number;
  count: number;
  open: boolean;
  title: string;
}

type SendFn = (type: string, extra?: Partial<WireMessage>) => void;

/** A remote's end of the link: used by the phone AND by the on-screen mini remote. */
function useRemoteLink(room: string, role: 'remote' | 'mini', relayUrl: string) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [live, setLive] = useState(false);
  const linkRef = useRef<Transport | null>(null);
  const idRef = useRef('');

  useEffect(() => {
    if (!room) return undefined;
    if (!idRef.current) idRef.current = `${role}-${Math.random().toString(36).slice(2, 8)}`;
    const from = idRef.current;
    let heard = 0;
    const onMessage: Listener = (m) => {
      if (m.role !== 'stage' || m.type !== 'state') return;
      heard = Date.now();
      setLive(true);
      const next: Snapshot = {
        index: m.index ?? 0,
        count: m.count ?? 0,
        open: !!m.open,
        title: m.title ?? '',
      };
      setSnap((prev) =>
        prev &&
        prev.index === next.index &&
        prev.count === next.count &&
        prev.open === next.open &&
        prev.title === next.title
          ? prev
          : next,
      );
    };
    const link = relayUrl ? openRelay(relayUrl, room, onMessage) : openChannel(room, onMessage);
    linkRef.current = link;
    link.send({ type: 'hello', from, role });
    const beat = window.setInterval(() => {
      link.send({ type: 'ping', from, role });
      if (heard && Date.now() - heard > 5000) setLive(false);
    }, 1500);
    const bye = () => link.send({ type: 'bye', from, role });
    window.addEventListener('pagehide', bye);
    return () => {
      bye();
      window.clearInterval(beat);
      window.removeEventListener('pagehide', bye);
      link.close();
      linkRef.current = null;
      setLive(false);
    };
  }, [room, role, relayUrl]);

  const send: SendFn = useCallback(
    (type, extra) => {
      linkRef.current?.send({ type, from: idRef.current, role, ...extra });
    },
    [role],
  );

  return { snap, live, send };
}

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));
const mod = (a: number, n: number) => ((a % n) + n) % n;

function Chevron({ flip }: { flip?: boolean }) {
  return (
    <svg
      className={styles.icon}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
    >
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

function Plus({ turned }: { turned?: boolean }) {
  return (
    <svg
      className={turned ? `${styles.icon} ${styles.iconTurned}` : styles.icon}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

interface RemotePadProps {
  full: boolean;
  snap: Snapshot | null;
  live: boolean;
  send: SendFn;
  searchingLabel: string;
  previousLabel: string;
  nextLabel: string;
  detailsLabel: string;
  closeLabel: string;
}

/** The trackpad and its three keys. The phone and the mini remote are this same piece. */
function RemotePad({
  full,
  snap,
  live,
  send,
  searchingLabel,
  previousLabel,
  nextLabel,
  detailsLabel,
  closeLabel,
}: RemotePadProps) {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const fingerRef = useRef<HTMLSpanElement | null>(null);
  const [pressed, setPressed] = useState(false);
  const [flick, setFlick] = useState({ tick: 0, dir: 1 });
  const g = useRef({
    id: -1,
    sx: 0,
    sy: 0,
    st: 0,
    lx: 0,
    lt: 0,
    vx: 0,
    moved: 0,
    left: 0,
    top: 0,
    w: 1,
    h: 1,
    raf: 0,
    px: 0.5,
    py: 0.5,
  });

  useEffect(
    () => () => {
      if (g.current.raf) cancelAnimationFrame(g.current.raf);
    },
    [],
  );

  const nav = useCallback(
    (dir: number, v: number) => {
      if (!live) return;
      send('nav', { dir, v });
      setFlick((f) => ({ tick: f.tick + 1, dir }));
      try {
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(12);
      } catch {
        /* no haptics here */
      }
    },
    [live, send],
  );

  const details = useCallback(() => {
    if (live) send('details');
  }, [live, send]);

  const place = (clientX: number, clientY: number) => {
    const s = g.current;
    s.px = Math.min(1, Math.max(0, (clientX - s.left) / s.w));
    s.py = Math.min(1, Math.max(0, (clientY - s.top) / s.h));
    const el = fingerRef.current;
    if (el) el.style.transform = `translate3d(${s.px * s.w}px, ${s.py * s.h}px, 0)`;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !live) return;
    const el = surfaceRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = g.current;
    s.id = e.pointerId;
    s.left = rect.left;
    s.top = rect.top;
    s.w = rect.width || 1;
    s.h = rect.height || 1;
    s.sx = s.lx = e.clientX;
    s.sy = e.clientY;
    s.st = s.lt = e.timeStamp;
    s.vx = 0;
    s.moved = 0;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
    place(e.clientX, e.clientY);
    setPressed(true);
    send('point', { x: s.px, y: s.py, on: true });
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = g.current;
    if (e.pointerId !== s.id) return;
    const dt = e.timeStamp - s.lt;
    if (dt > 0) {
      const inst = (e.clientX - s.lx) / dt;
      s.vx = s.vx * 0.55 + inst * 0.45;
      s.lx = e.clientX;
      s.lt = e.timeStamp;
    }
    s.moved = Math.max(s.moved, Math.hypot(e.clientX - s.sx, e.clientY - s.sy));
    place(e.clientX, e.clientY);
    if (!s.raf) {
      s.raf = requestAnimationFrame(() => {
        s.raf = 0;
        if (s.id !== -1) send('point', { x: s.px, y: s.py, on: true });
      });
    }
  };

  const endPointer = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const s = g.current;
    if (e.pointerId !== s.id) return;
    s.id = -1;
    setPressed(false);
    const dx = e.clientX - s.sx;
    const dy = e.clientY - s.sy;
    const held = e.timeStamp - s.st;
    const vx = e.timeStamp - s.lt > 90 ? 0 : s.vx;
    send('point', { x: s.px, y: s.py, on: false });
    if (cancelled) return;
    if (Math.abs(vx) > 0.35 && Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy)) {
      nav(dx < 0 ? 1 : -1, (Math.abs(vx) * 1000) / s.w);
    } else if (s.moved < 8 && held < 400) {
      details();
    }
  };

  const count = snap ? snap.count : 0;
  const shown = snap && count > 0 ? pad2(snap.index + 1) : '--';
  const open = !!snap?.open;
  const keyClass = full ? `${styles.key} ${styles.keyFull}` : styles.key;

  return (
    <div className={full ? styles.padFull : styles.padMini} data-pad="true" data-live={live}>
      <div
        ref={surfaceRef}
        className={`${styles.surface} ${full ? styles.surfaceFull : styles.surfaceMini} ${
          live ? '' : styles.surfaceIdle
        }`}
        role="group"
        tabIndex={full ? 0 : -1}
        aria-label="Trackpad"
        aria-description="Swipe sideways to change slide, drag to point, tap to open the details. Arrow keys change slide, Enter opens the details."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, false)}
        onPointerCancel={(e) => endPointer(e, true)}
      >
        {live || !full ? (
          <span
            className={full ? `${styles.padCount} ${styles.padCountFull}` : styles.padCount}
            aria-hidden="true"
          >
            <span key={shown} className={styles.padNow}>
              {shown}
            </span>
            <span className={full ? `${styles.padOf} ${styles.padOfFull}` : styles.padOf}>
              {count > 0 ? ` / ${pad2(count)}` : ''}
            </span>
          </span>
        ) : (
          <span className={styles.padSearching} aria-hidden="true">
            {searchingLabel}
          </span>
        )}
        {full && live && snap?.title ? (
          <span className={styles.padTitle} aria-hidden="true">
            {snap.title}
          </span>
        ) : null}
        {flick.tick > 0 ? (
          <span
            key={flick.tick}
            className={flick.dir > 0 ? styles.flickNext : styles.flickPrev}
            aria-hidden="true"
          />
        ) : null}
        <span ref={fingerRef} className={styles.finger} data-on={pressed} aria-hidden="true" />
      </div>
      <div className={full ? `${styles.keys} ${styles.keysFull}` : styles.keys}>
        <button
          type="button"
          className={keyClass}
          aria-label={previousLabel}
          disabled={!live || count < 2}
          onClick={() => nav(-1, 0)}
        >
          <Chevron flip />
          {full ? <span className={styles.keyText}>{previousLabel}</span> : null}
        </button>
        <button
          type="button"
          className={keyClass}
          aria-label={open ? closeLabel : detailsLabel}
          aria-pressed={open}
          disabled={!live}
          onClick={details}
        >
          <Plus turned={open} />
        </button>
        <button
          type="button"
          className={keyClass}
          aria-label={nextLabel}
          disabled={!live || count < 2}
          onClick={() => nav(1, 0)}
        >
          {full ? <span className={styles.keyText}>{nextLabel}</span> : null}
          <Chevron />
        </button>
      </div>
    </div>
  );
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_KEY = 'phone-remote-code';
const GLIDE = {
  crisp: { k: 230, zeta: 1 },
  smooth: { k: 130, zeta: 0.78 },
  floaty: { k: 70, zeta: 0.6 },
};
const TONES = [styles.tone0, styles.tone1, styles.tone2, styles.tone3, styles.tone4];

function makeCode(): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export default function PhoneRemote({
  slides = DEFAULT_SLIDES,
  relayUrl = '',
  remoteUrl = '',
  scanLabel = 'Scan to take the remote',
  waitingLabel = 'Waiting for a phone',
  connectedLabel = 'Phone connected',
  searchingLabel = 'Looking for the big screen',
  previousLabel = 'Previous',
  nextLabel = 'Next',
  detailsLabel = 'Details',
  closeLabel = 'Close',
  disconnectLabel = 'Disconnect',
  showMiniRemote = true,
  glide = 'smooth',
  className,
}: PhoneRemoteProps) {
  const uid = useId();
  const count = slides.length;

  const [mode, setMode] = useState<'pending' | 'stage' | 'remote'>('pending');
  const [code, setCode] = useState('');
  const [room, setRoom] = useState('');
  const [target, setTarget] = useState('');
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [connected, setConnected] = useState(false);
  const [touched, setTouched] = useState(false);
  const [spotOn, setSpotOn] = useState(false);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const [paused, setPaused] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const slideEls = useRef<(HTMLDivElement | null)[]>([]);
  const photoEls = useRef<(HTMLDivElement | null)[]>([]);
  const spotEl = useRef<HTMLDivElement | null>(null);
  const motion = useRef({
    pos: 0,
    vel: 0,
    target: 0,
    raf: 0,
    last: 0,
    px: 0.5,
    py: 0.5,
    tx: 0.5,
    ty: 0.5,
    reduced: false,
    inView: true,
  });
  const latest = useRef({ index: 0, open: false, count, title: '' });
  const stageLinks = useRef<Transport[]>([]);
  const remotes = useRef(new Map<string, number>());
  const swipe = useRef({ id: -1, sx: 0, sy: 0, lx: 0, lt: 0, vx: 0, w: 1 });

  const safeIndex = count > 0 ? Math.min(index, count - 1) : 0;
  latest.current = {
    index: safeIndex,
    open,
    count,
    title: slides[safeIndex]?.title ?? '',
  };
  const spring = GLIDE[glide] ?? GLIDE.smooth;
  const springRef = useRef(spring);
  springRef.current = spring;

  /* Which mode is this page in? Read from the address, after mount. */
  const enterStage = useCallback(() => {
    let c = '';
    try {
      c = window.sessionStorage.getItem(CODE_KEY) || '';
    } catch {
      /* storage blocked */
    }
    if (!/^[A-Z0-9]{4}$/.test(c)) {
      c = makeCode();
      try {
        window.sessionStorage.setItem(CODE_KEY, c);
      } catch {
        /* storage blocked */
      }
    }
    setCode(c);
    setRoom('');
    setMode('stage');
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const asked = (params.get('remote') || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
    if (asked) {
      setRoom(asked);
      setMode('remote');
    } else {
      enterStage();
    }
  }, [enterStage]);

  /* The address the code opens: this page (or remoteUrl) plus ?remote=<code>. */
  useEffect(() => {
    if (!code) {
      setTarget('');
      return;
    }
    try {
      const url = new URL(remoteUrl || window.location.href, window.location.href);
      url.searchParams.set('remote', code);
      setTarget(url.toString());
    } catch {
      setTarget('');
    }
  }, [code, remoteUrl]);

  /* Long addresses (editor previews, tracking parameters) overflow the encoder;
     fall back to the same page with only the remote code. */
  const qr = useMemo(() => {
    if (!target) return null;
    const full = encodeQr(target);
    if (full) return full;
    try {
      const url = new URL(target);
      return encodeQr(`${url.origin}${url.pathname}?remote=${url.searchParams.get('remote') ?? ''}`);
    } catch {
      return null;
    }
  }, [target]);
  const qrPath = useMemo(() => (qr ? qrDataPath(qr) : ''), [qr]);

  /* ---------------- stage motion ---------------- */
  const layout = useCallback(() => {
    const m = motion.current;
    const n = latest.current.count;
    for (let i = 0; i < n; i++) {
      const el = slideEls.current[i];
      if (!el) continue;
      let d = n > 1 ? (i - m.pos) % n : 0;
      if (d < -n / 2) d += n;
      if (d >= n / 2) d -= n;
      if (Math.abs(d) >= 1) {
        if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        continue;
      }
      el.style.visibility = 'visible';
      el.style.transform = `translate3d(${(d * 100).toFixed(3)}%,0,0)`;
      const inner = photoEls.current[i];
      if (inner) inner.style.transform = `translate3d(${(-d * 30).toFixed(3)}%,0,0)`;
    }
    const spot = spotEl.current;
    if (spot) {
      spot.style.transform = `translate3d(${((m.px - 0.5) * 33.333).toFixed(3)}%,${(
        (m.py - 0.5) *
        33.333
      ).toFixed(3)}%,0)`;
    }
  }, []);

  const settle = useCallback(() => {
    const m = motion.current;
    m.pos = m.target;
    m.vel = 0;
    m.px = m.tx;
    m.py = m.ty;
    layout();
  }, [layout]);

  const kick = useCallback(() => {
    const m = motion.current;
    if (m.reduced || !m.inView || document.hidden) {
      settle();
      return;
    }
    if (m.raf) return;
    m.last = 0;
    const tick = (now: number) => {
      const dt = m.last ? Math.min(0.034, (now - m.last) / 1000) : 1 / 60;
      m.last = now;
      const { k, zeta } = springRef.current;
      const c = 2 * Math.sqrt(k) * zeta;
      const steps = 2;
      for (let s = 0; s < steps; s++) {
        const h = dt / steps;
        m.vel += (-k * (m.pos - m.target) - c * m.vel) * h;
        m.pos += m.vel * h;
      }
      if (!Number.isFinite(m.pos) || !Number.isFinite(m.vel)) {
        m.pos = m.target;
        m.vel = 0;
      }
      const ease = 1 - Math.exp(-dt * 11);
      m.px += (m.tx - m.px) * ease;
      m.py += (m.ty - m.py) * ease;
      const slideDone = Math.abs(m.pos - m.target) < 0.0006 && Math.abs(m.vel) < 0.006;
      const spotDone = Math.abs(m.tx - m.px) < 0.0008 && Math.abs(m.ty - m.py) < 0.0008;
      if (slideDone) {
        m.pos = m.target;
        m.vel = 0;
      }
      layout();
      if (slideDone && spotDone) {
        m.raf = 0;
        return;
      }
      m.raf = requestAnimationFrame(tick);
    };
    m.raf = requestAnimationFrame(tick);
  }, [layout, settle]);

  const go = useCallback(
    (dir: number, v: number) => {
      const n = latest.current.count;
      if (n < 2) return;
      const m = motion.current;
      const step = dir < 0 ? -1 : 1;
      m.target += step;
      m.vel += step * Math.min(Math.max(v || 0, 0), 6) * 0.85;
      setIndex(mod(m.target, n));
      setOpen(false);
      kick();
    },
    [kick],
  );

  /* Reduced motion, off-screen pause, cleanup. */
  useEffect(() => {
    const m = motion.current;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onQuery = () => {
      m.reduced = query.matches;
    };
    onQuery();
    query.addEventListener('change', onQuery);
    const root = rootRef.current;
    let observer: IntersectionObserver | null = null;
    if (root && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver((entries) => {
        const visible = entries[entries.length - 1]?.isIntersecting ?? true;
        m.inView = visible;
        setPaused(!visible);
        if (!visible && m.raf) {
          cancelAnimationFrame(m.raf);
          m.raf = 0;
          m.pos = m.target;
          m.vel = 0;
        }
      });
      observer.observe(root);
    }
    return () => {
      query.removeEventListener('change', onQuery);
      observer?.disconnect();
      if (m.raf) cancelAnimationFrame(m.raf);
      m.raf = 0;
    };
  }, []);

  /* Slide count changed: start over from the first slide. */
  useEffect(() => {
    const m = motion.current;
    m.pos = 0;
    m.vel = 0;
    m.target = 0;
    setIndex(0);
    setOpen(false);
    layout();
  }, [count, layout]);

  /* ---------------- stage end of the link ---------------- */
  const tellState = useCallback(() => {
    const s = latest.current;
    const message: WireMessage = {
      type: 'state',
      from: 'stage',
      role: 'stage',
      index: s.index,
      count: s.count,
      open: s.open,
      title: s.title,
    };
    stageLinks.current.forEach((link) => link.send(message));
  }, []);

  const goRef = useRef(go);
  goRef.current = go;
  const kickRef = useRef(kick);
  kickRef.current = kick;

  useEffect(() => {
    if (mode !== 'stage' || !code) return undefined;
    const seen = remotes.current;
    const refresh = () => {
      const now = Date.now();
      seen.forEach((t, id) => {
        if (now - t > 5000) seen.delete(id);
      });
      setConnected(seen.size > 0);
    };
    const onMessage: Listener = (m) => {
      if (m.role === 'stage') return;
      if (m.role === 'remote') {
        if (m.type === 'bye') {
          seen.delete(m.from);
        } else {
          const fresh = !seen.has(m.from);
          seen.set(m.from, Date.now());
          if (fresh && m.type !== 'hello') tellState();
        }
        refresh();
      }
      switch (m.type) {
        case 'hello':
          tellState();
          break;
        case 'nav':
          setTouched(true);
          goRef.current(m.dir ?? 1, m.v ?? 0);
          break;
        case 'details':
          setTouched(true);
          setOpen((o) => !o);
          break;
        case 'point': {
          setTouched(true);
          const mo = motion.current;
          mo.tx = Math.min(1, Math.max(0, m.x ?? 0.5));
          mo.ty = Math.min(1, Math.max(0, m.y ?? 0.5));
          if (m.on) {
            setSpotOn((was) => {
              if (!was) {
                mo.px = mo.tx;
                mo.py = mo.ty;
              }
              return true;
            });
            kickRef.current();
          } else {
            setSpotOn(false);
          }
          break;
        }
        default:
          break;
      }
    };
    const links = [openChannel(code, onMessage)];
    if (relayUrl) links.push(openRelay(relayUrl, code, onMessage));
    stageLinks.current = links;
    tellState();
    const beat = window.setInterval(() => {
      refresh();
      tellState();
    }, 2000);
    return () => {
      window.clearInterval(beat);
      links.forEach((link) => link.close());
      stageLinks.current = [];
      seen.clear();
      setConnected(false);
    };
  }, [mode, code, relayUrl, tellState]);

  /* Tell every remote when the slide or the details change. */
  useEffect(() => {
    if (mode === 'stage') tellState();
  }, [mode, safeIndex, open, count, tellState]);

  /* The on-screen controls talk over the very same link as a phone would. */
  const local = useRemoteLink(mode === 'stage' ? code : '', 'mini', '');
  const phone = useRemoteLink(mode === 'remote' ? room : '', 'remote', relayUrl);
  const active = mode === 'remote' ? phone : local;

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target as HTMLElement;
    const onButton = !!el.closest('button');
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      active.send('nav', { dir: e.key === 'ArrowRight' ? 1 : -1, v: 0 });
    } else if ((e.key === 'Enter' || e.key === ' ') && !onButton) {
      e.preventDefault();
      active.send('details');
    } else if (e.key === 'Escape' && (mode === 'remote' ? phone.snap?.open : open)) {
      active.send('details');
    }
  };

  /* Swiping the stage itself, for touch screens with no room for the mini remote. */
  const onStageDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button,[data-pad]')) return;
    const s = swipe.current;
    s.id = e.pointerId;
    s.sx = s.lx = e.clientX;
    s.sy = e.clientY;
    s.lt = e.timeStamp;
    s.vx = 0;
    s.w = e.currentTarget.getBoundingClientRect().width || 1;
  };
  const onStageMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (e.pointerId !== s.id) return;
    const dt = e.timeStamp - s.lt;
    if (dt > 0) {
      s.vx = s.vx * 0.55 + ((e.clientX - s.lx) / dt) * 0.45;
      s.lx = e.clientX;
      s.lt = e.timeStamp;
    }
  };
  const onStageUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (e.pointerId !== s.id) return;
    s.id = -1;
    const dx = e.clientX - s.sx;
    const dy = e.clientY - s.sy;
    const vx = e.timeStamp - s.lt > 90 ? 0 : s.vx;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      local.send('nav', { dir: dx < 0 ? 1 : -1, v: (Math.abs(vx) * 1000) / s.w });
    }
  };
  const onStageCancel = () => {
    swipe.current.id = -1;
  };

  const leaveRemote = () => {
    phone.send('bye');
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('remote');
      window.history.replaceState(null, '', url.toString());
    } catch {
      /* address not editable here */
    }
    enterStage();
  };

  const rootClass = [styles.root, mode === 'remote' ? styles.rootRemote : '', className]
    .filter(Boolean)
    .join(' ');

  /* ---------------- phone: remote mode ---------------- */
  if (mode === 'remote') {
    const snap = phone.snap;
    return (
      <div
        ref={rootRef}
        className={rootClass}
        onKeyDown={onKeyDown}
        role="group"
        aria-label="Remote"
      >
        <div className={styles.remote}>
          <div className={styles.remoteBar}>
            <p className={styles.remoteStatus} role="status" data-live={phone.live}>
              <span className={styles.dot} data-live={phone.live} aria-hidden="true" />
              <span>{phone.live ? connectedLabel : searchingLabel}</span>
              <span className={styles.remoteCode}>{room}</span>
            </p>
            <button type="button" className={styles.leave} onClick={leaveRemote}>
              {disconnectLabel}
            </button>
          </div>
          <RemotePad
            full
            snap={snap}
            live={phone.live}
            send={phone.send}
            searchingLabel={searchingLabel}
            previousLabel={previousLabel}
            nextLabel={nextLabel}
            detailsLabel={detailsLabel}
            closeLabel={closeLabel}
          />
          <p className={styles.srOnly} aria-live="polite">
            {phone.live && snap && snap.count > 0
              ? `${snap.index + 1} / ${snap.count}. ${snap.title}`
              : ''}
          </p>
        </div>
      </div>
    );
  }

  /* ---------------- big screen: stage mode ---------------- */
  const awake = connected || touched;
  const current = slides[safeIndex];
  const hasText = !!current?.text;

  return (
    <div
      ref={rootRef}
      className={rootClass}
      onKeyDown={onKeyDown}
    >
      <div className={styles.board} data-ready={mode === 'stage'}>
        <div
          className={styles.stage}
          tabIndex={0}
          role="group"
          aria-roledescription="slideshow"
          aria-label={current?.title || 'Slideshow'}
          aria-description="Arrow keys change slide. Enter opens the details."
          onPointerDown={onStageDown}
          onPointerMove={onStageMove}
          onPointerUp={onStageUp}
          onPointerCancel={onStageCancel}
        >
          <div className={styles.clip}>
            {slides.map((slide, i) => {
              let near = Math.abs(i - safeIndex);
              near = Math.min(near, count - near);
              const src = slide.image && !failed[i] ? slide.image : '';
              return (
                <div
                  key={i}
                  ref={(el) => {
                    slideEls.current[i] = el;
                  }}
                  className={`${styles.slide} ${TONES[i % TONES.length]}`}
                  style={
                    i === 0
                      ? undefined
                      : { visibility: 'hidden', transform: 'translate3d(100%,0,0)' }
                  }
                  aria-hidden={i !== safeIndex}
                >
                  <div
                    ref={(el) => {
                      photoEls.current[i] = el;
                    }}
                    className={styles.photoWrap}
                  >
                    {src ? (
                      <img
                        className={styles.photo}
                        src={src}
                        alt={slide.alt ?? ''}
                        draggable={false}
                        loading={near <= 1 ? 'eager' : 'lazy'}
                        decoding="async"
                        onError={() => setFailed((f) => ({ ...f, [i]: true }))}
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
            <div className={styles.shade} aria-hidden="true" />
            <div
              className={styles.veil}
              data-level={open ? 'open' : awake ? 'awake' : 'idle'}
              aria-hidden="true"
            />
            <div className={styles.spot} data-on={spotOn && !open} aria-hidden="true">
              <div ref={spotEl} className={styles.spotLight}>
                <span className={styles.spotDot} />
              </div>
            </div>
          </div>

          <svg className={styles.link} aria-hidden="true" focusable="false">
            <rect
              className={styles.linkSteady}
              data-on={connected}
              width="100%"
              height="100%"
              rx="20"
            />
            <rect
              className={styles.linkComet}
              data-on={connected}
              width="100%"
              height="100%"
              rx="20"
              pathLength={1}
            />
          </svg>

          {count > 0 ? (
            <div className={styles.meter} aria-hidden="true">
              <span className={styles.meterText}>
                <span className={styles.meterNow}>{pad2(safeIndex + 1)}</span>
                <span className={styles.meterOf}>{` / ${pad2(count)}`}</span>
              </span>
              <span className={styles.ticks}>
                {slides.map((_, i) => (
                  <span key={i} className={styles.tick} data-on={i === safeIndex} />
                ))}
              </span>
            </div>
          ) : null}

          <div className={styles.caption}>
            <div className={styles.titles}>
              {slides.map((slide, i) => {
                let d = count > 1 ? (i - safeIndex) % count : 0;
                if (d < -count / 2) d += count;
                if (d >= count / 2) d -= count;
                const side = d === 0 ? 'now' : d < 0 ? 'before' : 'after';
                return (
                  <div
                    key={i}
                    className={styles.entry}
                    data-side={side}
                    aria-hidden={side !== 'now'}
                  >
                    {slide.title ? <h3 className={styles.title}>{slide.title}</h3> : null}
                    {slide.text ? (
                      <div
                        className={styles.fold}
                        data-open={side === 'now' && open}
                        id={side === 'now' ? `${uid}-text` : undefined}
                      >
                        <div className={styles.foldInner}>
                          <p className={styles.text}>{slide.text}</p>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.more}
                aria-expanded={open}
                aria-controls={hasText ? `${uid}-text` : undefined}
                disabled={!hasText}
                onClick={() => local.send('details')}
              >
                <Plus turned={open} />
                <span>{open ? closeLabel : detailsLabel}</span>
              </button>
              {!showMiniRemote && count > 1 ? (
                <>
                  <button
                    type="button"
                    className={styles.step}
                    aria-label={previousLabel}
                    onClick={() => local.send('nav', { dir: -1, v: 0 })}
                  >
                    <Chevron flip />
                  </button>
                  <button
                    type="button"
                    className={styles.step}
                    aria-label={nextLabel}
                    onClick={() => local.send('nav', { dir: 1, v: 0 })}
                  >
                    <Chevron />
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>

        <div className={styles.dock}>
          <div className={styles.panel} data-connected={connected}>
            <div className={styles.panelFold} data-open={!connected}>
              <div className={styles.panelInner} aria-hidden={connected}>
                {qr ? (
                  <svg
                    className={styles.qr}
                    viewBox={`-1 -1 ${qr.length + 2} ${qr.length + 2}`}
                    role="img"
                    aria-label={`${scanLabel}: ${target}`}
                    shapeRendering="geometricPrecision"
                  >
                    <path className={styles.qrInk} d={qrPath} />
                    {[
                      [0, 0],
                      [qr.length - 7, 0],
                      [0, qr.length - 7],
                    ].map(([fx, fy]) => (
                      <g key={`${fx}-${fy}`} transform={`translate(${fx} ${fy})`}>
                        <path
                          className={styles.qrInk}
                          fillRule="evenodd"
                          d="M2 0h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2zM2.2 1h2.6a1.2 1.2 0 0 1 1.2 1.2v2.6a1.2 1.2 0 0 1-1.2 1.2h-2.6a1.2 1.2 0 0 1-1.2-1.2v-2.6a1.2 1.2 0 0 1 1.2-1.2z"
                        />
                        <rect className={styles.qrInk} x="2" y="2" width="3" height="3" rx="0.9" />
                      </g>
                    ))}
                  </svg>
                ) : (
                  <div className={styles.qrBlank} aria-hidden="true" />
                )}
                <p className={styles.scan}>{scanLabel}</p>
                <p className={styles.code} aria-label={code.split('').join(' ')}>
                  {code || '····'}
                </p>
              </div>
            </div>
            <p className={styles.status} role="status">
              <span
                className={styles.dot}
                data-live={connected}
                data-paused={paused}
                aria-hidden="true"
              />
              <span>{connected ? connectedLabel : waitingLabel}</span>
            </p>
          </div>

          {showMiniRemote ? (
            <RemotePad
              full={false}
              snap={local.snap}
              live={local.live}
              send={local.send}
              searchingLabel={searchingLabel}
              previousLabel={previousLabel}
              nextLabel={nextLabel}
              detailsLabel={detailsLabel}
              closeLabel={closeLabel}
            />
          ) : null}
        </div>
      </div>
      <p className={styles.srOnly} aria-live="polite">
        {count > 0 ? `${safeIndex + 1} / ${count}. ${current?.title ?? ''}` : ''}
      </p>
    </div>
  );
}
