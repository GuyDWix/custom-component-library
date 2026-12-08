import { useEffect, useRef, useState } from 'react';
import styles from './Component.module.css';

export interface SmokeCursorAreaProps {
  /** How much smoke each movement leaves, 1 (a trace) to 100 (thick) */
  amount?: number;
  /** Size of each puff, 1 (thin trail) to 100 (big cloud) */
  puffSize?: number;
  /** How long the smoke hangs in the air, 1 (gone fast) to 100 (lingers) */
  linger?: number;
  /** How much the smoke curls into swirls, 0 (smooth) to 100 (very curly) */
  swirl?: number;
  /** How strongly the smoke is pushed along by the movement, 1 to 100 */
  push?: number;
  /** A soft puff drifts across the area when it first comes into view */
  introPuff?: boolean;
  /** Smoke keeps drifting on its own while nobody moves the pointer */
  idleDrift?: boolean;
  className?: string;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const num = (v: number | undefined, d: number) => (Number.isFinite(v as number) ? (v as number) : d);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ---------- shaders (a small stable-fluids simulation) ---------- */

const VERT = `
precision highp float;
attribute vec2 aPosition;
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform vec2 texelSize;
void main () {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(texelSize.x, 0.0);
  vR = vUv + vec2(texelSize.x, 0.0);
  vT = vUv + vec2(0.0, texelSize.y);
  vB = vUv - vec2(0.0, texelSize.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const HEAD = `precision highp float; precision highp sampler2D;
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
`;

const FRAG = {
  clear: `${HEAD}
uniform sampler2D uTexture; uniform float value;
void main () { gl_FragColor = value * texture2D(uTexture, vUv); }`,

  splat: `${HEAD}
uniform sampler2D uTarget; uniform float aspectRatio; uniform vec3 color; uniform vec2 point; uniform float radius;
void main () {
  vec2 p = vUv - point;
  p.x *= aspectRatio;
  vec3 s = exp(-dot(p, p) / radius) * color;
  gl_FragColor = vec4(texture2D(uTarget, vUv).xyz + s, 1.0);
}`,

  advect: `${HEAD}
uniform sampler2D uVelocity; uniform sampler2D uSource; uniform vec2 texelSize; uniform float dt; uniform float dissipation;
void main () {
  vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * texelSize;
  gl_FragColor = texture2D(uSource, coord) / (1.0 + dissipation * dt);
}`,

  divergence: `${HEAD}
uniform sampler2D uVelocity;
void main () {
  float L = texture2D(uVelocity, vL).x;
  float R = texture2D(uVelocity, vR).x;
  float T = texture2D(uVelocity, vT).y;
  float B = texture2D(uVelocity, vB).y;
  vec2 C = texture2D(uVelocity, vUv).xy;
  if (vL.x < 0.0) { L = -C.x; }
  if (vR.x > 1.0) { R = -C.x; }
  if (vT.y > 1.0) { T = -C.y; }
  if (vB.y < 0.0) { B = -C.y; }
  gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`,

  curl: `${HEAD}
uniform sampler2D uVelocity;
void main () {
  float L = texture2D(uVelocity, vL).y;
  float R = texture2D(uVelocity, vR).y;
  float T = texture2D(uVelocity, vT).x;
  float B = texture2D(uVelocity, vB).x;
  gl_FragColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`,

  vorticity: `${HEAD}
uniform sampler2D uVelocity; uniform sampler2D uCurl; uniform sampler2D uDye; uniform float curl; uniform float dt; uniform float rise;
void main () {
  float L = texture2D(uCurl, vL).x;
  float R = texture2D(uCurl, vR).x;
  float T = texture2D(uCurl, vT).x;
  float B = texture2D(uCurl, vB).x;
  float C = texture2D(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 0.0001;
  force *= curl * C;
  force.y *= -1.0;
  vec2 vel = texture2D(uVelocity, vUv).xy + force * dt;
  vel.y += rise * min(texture2D(uDye, vUv).x, 1.5) * dt;
  gl_FragColor = vec4(clamp(vel, -1000.0, 1000.0), 0.0, 1.0);
}`,

  pressure: `${HEAD}
uniform sampler2D uPressure; uniform sampler2D uDivergence;
void main () {
  float L = texture2D(uPressure, vL).x;
  float R = texture2D(uPressure, vR).x;
  float T = texture2D(uPressure, vT).x;
  float B = texture2D(uPressure, vB).x;
  float div = texture2D(uDivergence, vUv).x;
  gl_FragColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
}`,

  gradient: `${HEAD}
uniform sampler2D uPressure; uniform sampler2D uVelocity;
void main () {
  float L = texture2D(uPressure, vL).x;
  float R = texture2D(uPressure, vR).x;
  float T = texture2D(uPressure, vT).x;
  float B = texture2D(uPressure, vB).x;
  vec2 vel = texture2D(uVelocity, vUv).xy - vec2(R - L, T - B);
  gl_FragColor = vec4(vel, 0.0, 1.0);
}`,

  /* density becomes soft, see-through colour: thin wisps are pale, the core is rich */
  display: `${HEAD}
uniform sampler2D uTexture; uniform vec3 uColor; uniform float uOpacity;
void main () {
  float d = max(texture2D(uTexture, vUv).x, 0.0);
  float a = 0.88 * (1.0 - exp(-d * 1.3));
  vec3 col = uColor;
  a *= uOpacity;
  gl_FragColor = vec4(col * a, a);
}`,
};

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
  program: WebGLProgram;
  u: Uniforms;
}
interface FBO {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
  tx: number;
  ty: number;
}
interface DoubleFBO {
  read: FBO;
  write: FBO;
  w: number;
  h: number;
  tx: number;
  ty: number;
  swap: () => void;
}

export default function SmokeCursorArea({
  amount = 50,
  puffSize = 45,
  linger = 45,
  swirl = 30,
  push = 50,
  introPuff = true,
  idleDrift = false,
  className,
}: SmokeCursorAreaProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [reduced, setReduced] = useState(false);
  const [noGL, setNoGL] = useState(false);

  /* the live settings, read every frame so changing one never resets the smoke */
  const settings = useRef({ amount: 0, radius: 0, dissipation: 0, curl: 0, force: 0, idleDrift });
  const a = clamp(num(amount, 50), 1, 100) / 100;
  const s = clamp(num(puffSize, 45), 1, 100) / 100;
  const l = clamp(num(linger, 45), 1, 100) / 100;
  const w = clamp(num(swirl, 30), 0, 100) / 100;
  const p = clamp(num(push, 50), 1, 100) / 100;
  settings.current = {
    amount: lerp(0.025, 0.5, a * a),
    radius: lerp(0.08, 1.7, s * s) / 100,
    dissipation: lerp(2.6, 0.08, Math.pow(l, 0.6)),
    curl: w * 32,
    force: lerp(700, 6000, p),
    idleDrift,
  };

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;

    /* ---------- context and float textures ---------- */
    const opts: WebGLContextAttributes = { alpha: true, depth: false, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false };
    let gl2 = canvas.getContext('webgl2', opts) as WebGL2RenderingContext | null;
    const gl: WebGLRenderingContext | null = gl2 ?? (canvas.getContext('webgl', opts) as WebGLRenderingContext | null);
    if (!gl) {
      setNoGL(true);
      return;
    }
    let texType: number;
    let internal: number;
    let format: number;
    if (gl2) {
      if (!gl2.getExtension('EXT_color_buffer_float') && !gl2.getExtension('EXT_color_buffer_half_float')) gl2 = null;
    }
    if (gl2) {
      texType = gl2.HALF_FLOAT;
      internal = gl2.RGBA16F;
      format = gl2.RGBA;
    } else {
      const half = gl.getExtension('OES_texture_half_float');
      const halfLinear = gl.getExtension('OES_texture_half_float_linear');
      if (!half || !halfLinear) {
        setNoGL(true);
        return;
      }
      texType = half.HALF_FLOAT_OES;
      internal = gl.RGBA;
      format = gl.RGBA;
    }
    setNoGL(false);

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const vert = compile(gl.VERTEX_SHADER, VERT);
    const makeProgram = (frag: string): Program => {
      const program = gl.createProgram()!;
      gl.attachShader(program, vert);
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, frag));
      gl.bindAttribLocation(program, 0, 'aPosition');
      gl.linkProgram(program);
      const u: Uniforms = {};
      const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i++) {
        const info = gl.getActiveUniform(program, i);
        if (info) u[info.name] = gl.getUniformLocation(program, info.name);
      }
      return { program, u };
    };
    const prog = {
      clear: makeProgram(FRAG.clear),
      splat: makeProgram(FRAG.splat),
      advect: makeProgram(FRAG.advect),
      divergence: makeProgram(FRAG.divergence),
      curl: makeProgram(FRAG.curl),
      vorticity: makeProgram(FRAG.vorticity),
      pressure: makeProgram(FRAG.pressure),
      gradient: makeProgram(FRAG.gradient),
      display: makeProgram(FRAG.display),
    };

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    const ibuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);

    const blit = (target: FBO | null) => {
      if (target) {
        gl.viewport(0, 0, target.w, target.h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      } else {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    };

    const makeFBO = (w: number, h: number): FBO => {
      gl.activeTexture(gl.TEXTURE0);
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, texType, null);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex, fbo, w, h, tx: 1 / w, ty: 1 / h };
    };
    const makeDouble = (w: number, h: number): DoubleFBO => {
      const d: DoubleFBO = {
        read: makeFBO(w, h),
        write: makeFBO(w, h),
        w,
        h,
        tx: 1 / w,
        ty: 1 / h,
        swap() {
          const t = d.read;
          d.read = d.write;
          d.write = t;
        },
      };
      return d;
    };
    const freeFBO = (f: FBO) => {
      gl.deleteTexture(f.tex);
      gl.deleteFramebuffer(f.fbo);
    };

    let velocity: DoubleFBO;
    let dye: DoubleFBO;
    let pressure: DoubleFBO;
    let divergence: FBO;
    let curlFBO: FBO;
    let ready = false;

    const res = (base: number) => {
      const ar = gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight);
      const r = ar < 1 ? 1 / ar : ar;
      const min = Math.round(base);
      const max = Math.round(base * r);
      return gl.drawingBufferWidth > gl.drawingBufferHeight ? { w: max, h: min } : { w: min, h: max };
    };

    const initFBOs = () => {
      if (ready) {
        [velocity, dye, pressure].forEach((d) => {
          freeFBO(d.read);
          freeFBO(d.write);
        });
        freeFBO(divergence);
        freeFBO(curlFBO);
      }
      const sim = res(128);
      const dr = res(320);
      velocity = makeDouble(sim.w, sim.h);
      dye = makeDouble(dr.w, dr.h);
      pressure = makeDouble(sim.w, sim.h);
      divergence = makeFBO(sim.w, sim.h);
      curlFBO = makeFBO(sim.w, sim.h);
      ready = true;
    };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const cw = Math.max(1, Math.round(r.width * dpr));
      const ch = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== cw || canvas.height !== ch || !ready) {
        canvas.width = cw;
        canvas.height = ch;
        initFBOs();
      }
    };
    resize();

    const use = (pg: Program) => {
      gl.useProgram(pg.program);
      return pg.u;
    };

    const splat = (x: number, y: number, dx: number, dy: number, density: number) => {
      const cfg = settings.current;
      const ar = canvas.width / Math.max(1, canvas.height);
      let u = use(prog.splat);
      gl.uniform1i(u.uTarget, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, velocity.read.tex);
      gl.uniform1f(u.aspectRatio, ar);
      gl.uniform2f(u.point, x, y);
      gl.uniform3f(u.color, dx, dy, 0);
      gl.uniform1f(u.radius, cfg.radius * (ar > 1 ? ar : 1));
      blit(velocity.write);
      velocity.swap();

      u = use(prog.splat);
      gl.bindTexture(gl.TEXTURE_2D, dye.read.tex);
      gl.uniform3f(u.color, density, 0, 0);
      blit(dye.write);
      dye.swap();
    };

    const bindTex = (unit: number, tex: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      return unit;
    };

    const step = (dt: number) => {
      const cfg = settings.current;
      gl.disable(gl.BLEND);

      let u = use(prog.curl);
      gl.uniform2f(u.texelSize, velocity.tx, velocity.ty);
      gl.uniform1i(u.uVelocity, bindTex(0, velocity.read.tex));
      blit(curlFBO);

      u = use(prog.vorticity);
      gl.uniform2f(u.texelSize, velocity.tx, velocity.ty);
      gl.uniform1i(u.uVelocity, bindTex(0, velocity.read.tex));
      gl.uniform1i(u.uCurl, bindTex(1, curlFBO.tex));
      gl.uniform1i(u.uDye, bindTex(2, dye.read.tex));
      gl.uniform1f(u.rise, 14);
      gl.uniform1f(u.curl, cfg.curl);
      gl.uniform1f(u.dt, dt);
      blit(velocity.write);
      velocity.swap();

      u = use(prog.divergence);
      gl.uniform2f(u.texelSize, velocity.tx, velocity.ty);
      gl.uniform1i(u.uVelocity, bindTex(0, velocity.read.tex));
      blit(divergence);

      u = use(prog.clear);
      gl.uniform1i(u.uTexture, bindTex(0, pressure.read.tex));
      gl.uniform1f(u.value, 0.8);
      blit(pressure.write);
      pressure.swap();

      u = use(prog.pressure);
      gl.uniform2f(u.texelSize, velocity.tx, velocity.ty);
      gl.uniform1i(u.uDivergence, bindTex(0, divergence.tex));
      for (let i = 0; i < 20; i++) {
        gl.uniform1i(u.uPressure, bindTex(1, pressure.read.tex));
        blit(pressure.write);
        pressure.swap();
      }

      u = use(prog.gradient);
      gl.uniform2f(u.texelSize, velocity.tx, velocity.ty);
      gl.uniform1i(u.uPressure, bindTex(0, pressure.read.tex));
      gl.uniform1i(u.uVelocity, bindTex(1, velocity.read.tex));
      blit(velocity.write);
      velocity.swap();

      u = use(prog.advect);
      gl.uniform2f(u.texelSize, velocity.tx, velocity.ty);
      gl.uniform1i(u.uVelocity, bindTex(0, velocity.read.tex));
      gl.uniform1i(u.uSource, bindTex(0, velocity.read.tex));
      gl.uniform1f(u.dt, dt);
      gl.uniform1f(u.dissipation, 0.7);
      blit(velocity.write);
      velocity.swap();

      gl.uniform1i(u.uVelocity, bindTex(0, velocity.read.tex));
      gl.uniform1i(u.uSource, bindTex(1, dye.read.tex));
      gl.uniform1f(u.dissipation, cfg.dissipation);
      blit(dye.write);
      dye.swap();
    };

    /* smoke colour comes from the stylesheet (the canvas text colour) */
    const color = { r: 0.37, g: 0.94, b: 0.74, a: 1 };
    const readColor = () => {
      const m = getComputedStyle(canvas).color.match(/[\d.]+/g);
      if (!m || m.length < 3) return;
      color.r = +m[0] / 255;
      color.g = +m[1] / 255;
      color.b = +m[2] / 255;
      color.a = m.length > 3 ? +m[3] : 1;
    };
    readColor();

    const render = () => {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const u = use(prog.display);
      gl.uniform2f(u.texelSize, 1 / gl.drawingBufferWidth, 1 / gl.drawingBufferHeight);
      gl.uniform1i(u.uTexture, bindTex(0, dye.read.tex));
      gl.uniform3f(u.uColor, color.r, color.g, color.b);
      gl.uniform1f(u.uOpacity, color.a);
      blit(null);
    };

    /* ---------- pointer: works even when other content sits on top of the area ---------- */
    let last: { x: number; y: number } | null = null;
    let lastInput = performance.now();
    const pending: { x: number; y: number; dx: number; dy: number; d: number }[] = [];

    const emit = (x: number, y: number, scale = 1) => {
      if (last) {
        const ar = canvas.width / Math.max(1, canvas.height);
        let dx = x - last.x;
        let dy = y - last.y;
        if (ar < 1) dx *= ar;
        else dy /= ar;
        const moved = Math.hypot(dx, dy);
        if (moved > 0.00001) {
          const cfg = settings.current;
          pending.push({ x, y, dx: dx * cfg.force, dy: dy * cfg.force, d: cfg.amount * scale * clamp(moved * 50, 0.35, 1) });
        }
      }
      last = { x, y };
    };

    /* scripted movement: the intro puff and the idle drift */
    let script: { t: number; kind: 'intro' | 'idle' } | null = null;
    let introDone = !introPuff;
    const scriptPoint = (kind: 'intro' | 'idle', t: number) => {
      if (kind === 'intro') {
        const k = clamp(t / 1.6, 0, 1);
        const e = 1 - Math.pow(1 - k, 2);
        return { x: lerp(0.26, 0.62, e), y: 0.42 + Math.sin(e * Math.PI * 1.15) * 0.14, done: k >= 1 };
      }
      return { x: 0.5 + Math.sin(t * 0.37) * 0.28 + Math.sin(t * 0.91) * 0.06, y: 0.5 + Math.sin(t * 0.53 + 1.2) * 0.22, done: false };
    };

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = 1 - (e.clientY - r.top) / r.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) {
        last = null;
        return;
      }
      lastInput = performance.now();
      if (script) {
        script = null;
        last = null;
      }
      emit(x, y);
    };
    const onLeave = () => {
      last = null;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);

    /* ---------- loop, paused while off-screen ---------- */
    let raf = 0;
    let prev = 0;
    let frame = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = prev ? Math.min((now - prev) / 1000, 1 / 60) : 1 / 60;
      prev = now;
      if (++frame % 20 === 0) readColor();
      resize();

      if (!script) {
        if (!introDone) {
          introDone = true;
          script = { t: 0, kind: 'intro' };
          last = null;
        } else if (settings.current.idleDrift && now - lastInput > 2500) {
          script = { t: 0, kind: 'idle' };
          last = null;
        }
      }
      if (script) {
        script.t += dt;
        const sp = scriptPoint(script.kind, script.t);
        emit(sp.x, sp.y, script.kind === 'idle' ? 0.45 : 0.8);
        if (sp.done) {
          script = null;
          last = null;
        }
      }

      /* a soft trickle keeps the core rich while the pointer rests */
      if (last && !script) {
        const rest = 1 - (now - lastInput) / 700;
        if (rest > 0) pending.push({ x: last.x, y: last.y, dx: 0, dy: 0, d: settings.current.amount * 0.015 * rest * rest });
      }
      for (const pt of pending) splat(pt.x, pt.y, pt.dx, pt.dy, pt.d);
      pending.length = 0;
      step(dt);
      render();
    };
    const start = () => {
      if (!raf) {
        prev = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) start();
      else stop();
    });
    io.observe(root);

    const onLost = (e: Event) => {
      e.preventDefault();
      stop();
      setNoGL(true);
    };
    canvas.addEventListener('webglcontextlost', onLost);

    return () => {
      stop();
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
    };
  }, [reduced, introPuff]);

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')}>
      {reduced || noGL ? (
        <div className={styles.still} aria-hidden="true" />
      ) : (
        <canvas ref={canvasRef} className={styles.smoke} aria-hidden="true" />
      )}
    </div>
  );
}
