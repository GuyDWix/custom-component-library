import { useEffect, useRef } from 'react';
import styles from './Component.module.css';

export interface ShaderButtonProps {
  label?: string;
  link?: string;
  openInNewTab?: boolean;
  speed?: number;
  glowStrength?: number;
  className?: string;
}

const VERT = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uColor;
uniform vec2 uPointer;
uniform float uHover;
uniform float uStrength;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// a soft, tilted pool of light
float glow(vec2 p, vec2 c, vec2 size, float angle) {
  vec2 d = p - c;
  float cs = cos(angle); float sn = sin(angle);
  d = vec2(cs * d.x - sn * d.y, sn * d.x + cs * d.y) / size;
  return exp(-dot(d, d));
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  float t = uTime;
  float h = uHover;

  // one long, slow wave rolls through the light from left to right;
  // on hover the wave grows taller and rolls a little faster
  float amp = 0.045 + h * 0.07;
  vec2 w = uv;
  float wave = sin(uv.x * 3.2 * aspect * 0.35 - t * 0.9);
  w.y += amp * wave;
  w.x += amp * 0.5 * cos(uv.y * 2.4 - t * 0.6);

  // pointer pulls the lights towards it on hover
  vec2 pull = (uPointer - vec2(0.8, 0.35)) * h;

  // back layer: wide and dim, slow
  vec2 c0 = vec2(0.78 + 0.08 * sin(t * 0.23), 0.45 + 0.2 * sin(t * 0.31)) + pull * 0.4;
  float back = glow(w, c0, vec2(0.55, 0.9), 0.3) * 0.28;
  // middle layer: the main glow, low on the right, leaning diagonally
  vec2 c1 = vec2(0.84 + 0.07 * sin(t * 0.41), 0.32 + 0.16 * sin(t * 0.63 + 1.3)) + pull * 0.75;
  float mid = glow(w, c1, vec2(0.48 + 0.05 * sin(t * 0.9), 0.7), 0.5 + 0.12 * sin(t * 0.3));
  // front layer: a small hot core moving faster than the rest (parallax)
  vec2 c2 = c1 + vec2(0.04 * sin(t * 0.5), 0.06 * cos(t * 0.45)) + pull * 0.2;
  float core = glow(w, c2, vec2(0.16, 0.32), -0.3);
  // a faint light high up, out of step with the main one
  vec2 c3 = vec2(0.58 + 0.14 * sin(t * 0.29 + 2.0), 0.88 + 0.1 * sin(t * 0.47)) + pull * 0.2;
  float far = glow(w, c3, vec2(0.2, 0.35), -0.4) * 0.3;

  float l = back + mid * 0.95 + core * 0.45 + far + h * 0.08;
  l *= uStrength;

  // grain that lives in the soft falloff, the way light scatters through film
  float n = hash(floor(gl_FragCoord.xy) + floor(uTime * 8.0) * 17.0);
  float edge = clamp(l * (1.3 - l) * 3.0, 0.0, 1.0);
  l += (n - 0.5) * 0.42 * edge;
  l = clamp(l, 0.0, 1.6);

  vec3 dark = uColor * 0.035;
  vec3 col = mix(dark, uColor * 0.55, smoothstep(0.0, 0.45, l));
  col = mix(col, uColor, smoothstep(0.35, 0.9, l));
  col += mix(uColor, vec3(1.0), 0.45) * smoothstep(0.9, 1.6, l) * 0.35;

  // depth: the pill's edges sink into shadow, the top catches a little light
  vec2 px = gl_FragCoord.xy;
  float r = uRes.y * 0.5;
  vec2 q = abs(px - uRes * 0.5) - vec2(uRes.x * 0.5 - r, 0.0);
  float sd = length(max(q, 0.0)) - r;
  float inner = smoothstep(-r * 0.9, 0.0, sd);
  col *= 1.0 - inner * 0.55;
  col += uColor * 0.12 * smoothstep(0.55, 1.0, uv.y) * (1.0 - inner);

  // very fine moving grain over the whole surface, like film running
  float fine = hash(gl_FragCoord.xy * 1.7 + fract(uTime * 7.31) * 113.0) - 0.5;
  col += fine * (0.035 + l * 0.04);

  gl_FragColor = vec4(col, 1.0);
}
`;

function parseColor(value: string): [number, number, number] {
  const m = value.match(/[\d.]+/g);
  if (!m || m.length < 3) return [0.62, 0.36, 1];
  return [Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255];
}

export default function ShaderButton({
  label = 'Space Button',
  link = '#',
  openInNewTab = false,
  speed = 1,
  glowStrength = 1,
  className,
}: ShaderButtonProps) {
  const rootRef = useRef<HTMLAnchorElement>(null);
  const surfaceRef = useRef<HTMLSpanElement>(null);
  const settings = useRef({ speed, glowStrength });
  settings.current = { speed, glowStrength };

  useEffect(() => {
    const root = rootRef.current;
    const surface = surfaceRef.current;
    if (!root || !surface) return;
    const canvas = document.createElement('canvas');
    canvas.className = styles.canvas;
    const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    surface.appendChild(canvas);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uColor = gl.getUniformLocation(prog, 'uColor');
    const uPointer = gl.getUniformLocation(prog, 'uPointer');
    const uHover = gl.getUniformLocation(prog, 'uHover');
    const uStrength = gl.getUniformLocation(prog, 'uStrength');

    root.dataset.shader = 'on';

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = true;
    let raf = 0;
    let last = performance.now();
    let time = 3;
    let hover = 0;
    let hoverTarget = 0;
    const pointer = { x: 0.75, y: 0.5 };
    const pointerTarget = { x: 0.75, y: 0.5 };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const draw = () => {
      const color = parseColor(getComputedStyle(surface).backgroundColor);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, time);
      gl.uniform3f(uColor, color[0], color[1], color[2]);
      gl.uniform2f(uPointer, pointer.x, pointer.y);
      gl.uniform1f(uHover, hover);
      gl.uniform1f(uStrength, Math.max(0.2, Math.min(2, settings.current.glowStrength)));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = Math.max(0, Math.min(3, settings.current.speed));
      time += dt * s * (1 + hover * 0.7);
      hover += (hoverTarget - hover) * Math.min(1, dt * 3);
      pointer.x += (pointerTarget.x - pointer.x) * Math.min(1, dt * 3);
      pointer.y += (pointerTarget.y - pointer.y) * Math.min(1, dt * 3);
      draw();
      raf = visible && !reduce.matches ? requestAnimationFrame(frame) : 0;
    };

    const start = () => {
      if (raf || !visible) return;
      if (reduce.matches) { draw(); return; }
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const onMove = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      pointerTarget.x = (e.clientX - r.left) / r.width;
      pointerTarget.y = 1 - (e.clientY - r.top) / r.height;
    };
    const onEnter = (e: PointerEvent) => { onMove(e); hoverTarget = 1; if (reduce.matches) { hover = 1; pointer.x = pointerTarget.x; pointer.y = pointerTarget.y; draw(); } else start(); };
    const onLeave = () => { hoverTarget = 0; if (reduce.matches) { hover = 0; draw(); } };
    const onFocus = () => { hoverTarget = 0.7; pointerTarget.x = 0.5; pointerTarget.y = 0.5; start(); };
    const onBlur = () => { hoverTarget = 0; };

    root.addEventListener('pointerenter', onEnter);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', onLeave);
    root.addEventListener('focus', onFocus);
    root.addEventListener('blur', onBlur);

    const ro = new ResizeObserver(() => { resize(); draw(); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
      else { cancelAnimationFrame(raf); raf = 0; }
    });
    io.observe(root);
    const onReduce = () => { cancelAnimationFrame(raf); raf = 0; start(); };
    reduce.addEventListener('change', onReduce);

    resize();
    start();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      reduce.removeEventListener('change', onReduce);
      root.removeEventListener('pointerenter', onEnter);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      root.removeEventListener('focus', onFocus);
      root.removeEventListener('blur', onBlur);
      delete root.dataset.shader;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    };
  }, []);

  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')}>
    <a
      ref={rootRef}
      className={styles.button}
      href={link || '#'}
      target={openInNewTab ? '_blank' : undefined}
      rel={openInNewTab ? 'noopener noreferrer' : undefined}
    >
      <span ref={surfaceRef} className={styles.surface} aria-hidden="true" />
      <span className={styles.rim} aria-hidden="true" />
      <span className={styles.label}>{label}</span>
      <svg className={styles.arrow} viewBox="0 0 12 12" aria-hidden="true">
        <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </a>
    </div>
  );
}
