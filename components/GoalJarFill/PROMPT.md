Create a custom element called "Goal Jar Fill". Build it exactly as this React reference (same look, behavior and defaults). Keep its prop, item field and CSS variable names exactly: they become the editor labels.

The site owner must be able to change: amount reached, goal amount, label, currency symbol, goal-reached text, button text (leave empty to hide the button), button link. Add other settings if they help.

```tsx
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import styles from './Component.module.css';

export interface GoalJarFillProps {
  amount?: number;
  goal?: number;
  label?: string;
  currencySymbol?: string;
  reachedText?: string;
  buttonText?: string;
  buttonLink?: string;
  className?: string;
}

const COLUMNS = 28;
const SPRING = 0.04;
const DAMP = 0.03;
const SPREAD = 0.25;
const MAX_DISP = 6;
const BASELINE = 14;
const SURFACE_H = 24;
/* A full jar keeps a sliver of headroom so the surface (and its splash) stays visible. */
const FULL_LEVEL = 0.95;
/* Fill spring: slightly under-damped so the level overshoots once and settles. */
const FILL_K = 18;
const FILL_C = 5.2;
/* A short beat before the level starts to rise. */
const ENTRY_DELAY = 200;
/* Ripples: how many rings can overlap and how long each one lives. */
const MAX_RIPPLES = 8;
const RIPPLE_LIFE = 5000;
const RIPPLE_GAP_MS = 80;
const RIPPLE_GAP_PX = 14;
const HELP = 'Hover, tap or press Enter to send ripples through the liquid.';

type Ripple = { x: number; y: number; t: number };
type Frame = { now: number; level: number; ys: Float32Array; ys2: Float32Array; ripples: Ripple[]; percent: number };
type Renderer = { draw: (f: Frame) => boolean; destroy: () => void };

const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const money = (symbol: string, n: number) => {
  const digits = Math.round(Math.max(0, n)).toLocaleString('en-US');
  return symbol.length > 1 ? `${symbol} ${digits}` : `${symbol}${digits}`;
};
const level = (ratio: number) => clamp(ratio) * FULL_LEVEL;

const surfaceYs = (disp: Float32Array, now: number, phase: number, idle: number) => {
  const ys = new Float32Array(COLUMNS);
  for (let i = 0; i < COLUMNS; i++) {
    const swell = Math.sin(now / 900 + i * 0.45 + phase) + Math.sin(now / 1500 - i * 0.8 + phase * 1.7) * 0.5;
    ys[i] = BASELINE - disp[i] - swell * idle;
  }
  return ys;
};
const colX = (i: number) => ((i / (COLUMNS - 1)) * 100).toFixed(2);
const linePath = (ys: Float32Array) => ys.reduce((d, y, i) => `${d}${i ? 'L' : 'M'}${colX(i)},${y.toFixed(2)}`, '');
const fillPath = (ys: Float32Array) => `${linePath(ys).replace('M', `M0,${SURFACE_H}L`)}L100,${SURFACE_H}Z`;
const clipPolygon = (ys: Float32Array) => {
  const pts = Array.from(ys, (y, i) => `${colX(i)}% calc((1 - var(--gj-fill)) * 100% + ${(y - SURFACE_H).toFixed(2)}px)`);
  return `polygon(${pts.join(',')},100% 100%,0% 100%)`;
};

/* ---------- WebGL water: hand-written, no libraries ---------- */

const VERT = `attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}`;
const FRAG = (precision: string) => `
precision ${precision} float;
#define N ${COLUMNS}
#define R ${MAX_RIPPLES}
uniform vec2 u_res;
uniform float u_level;
uniform float u_h[N];
uniform float u_h2[N];
uniform float u_time;
uniform sampler2D u_text;
uniform vec2 u_rp[R];
uniform float u_ra[R];
uniform vec3 u_bg;
uniform vec3 u_liq;
uniform vec3 u_ink;
uniform vec3 u_ghost;
varying vec2 v;

float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);
}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<3;i++){s+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}
/* Water height field: crossing swells folded by a slow warp, like a lit pool surface. */
float hf(vec2 q,float tt){
  vec2 w=vec2(sin(q.y*1.3+tt*.9),sin(q.x*1.1-tt*.7))*.9;
  vec2 qw=q+w;
  float h=sin(qw.x*1.7+tt)*.45;
  h+=sin(dot(qw,vec2(.8,1.6))*1.4-tt*1.2)*.35;
  h+=sin(dot(qw,vec2(-1.3,.9))*2.3+tt*1.5)*.2;
  h+=sin(dot(q,vec2(2.6,-1.1))*2.9-tt*1.9+sin(q.y*2.)*1.2)*.12;
  return h;
}
float bspline(float d){
  d=abs(d);
  if(d<1.)return(4.-6.*d*d+3.*d*d*d)/6.;
  if(d<2.){float t=2.-d;return t*t*t/6.;}
  return 0.;
}

void main(){
  vec2 p=v*u_res;
  float m=min(u_res.x,u_res.y);

  /* Surface: smooth B-spline through the spring columns. */
  float t=clamp(p.x/u_res.x,0.,1.)*float(N-1);
  float s1=0.,s2=0.,ws=0.;
  for(int i=0;i<N;i++){float w=bspline(t-float(i));s1+=w*u_h[i];s2+=w*u_h2[i];ws+=w;}
  float y1=u_level-s1/ws;
  float y2=u_level-s2/ws-3.;

  /* Ripples: expanding rings that bend what is under them and catch light on their crests. */
  vec2 off=vec2(0.);vec2 rs=vec2(0.);float hi=0.,sh=0.;
  float k=6.2831/(m*.075);
  for(int i=0;i<R;i++){
    float age=u_ra[i];
    if(age>=0.){
      vec2 d=p-u_rp[i];float dist=length(d);
      float behind=age*m*.5-dist;
      float arrived=smoothstep(-2.,10.,behind);
      float trail=exp(-max(behind,0.)/(m*.1));
      float fade=exp(-age*1.25);
      float w=(sin(behind*k)+.25*sin(behind*k*1.68+.75))*arrived*trail*fade;
      vec2 dir=d/(dist+.001);
      off+=dir*w*m*.014;
      rs+=dir*cos(behind*k)*arrived*trail*fade*1.4;
      hi+=max(w,0.)*.17;sh+=max(-w,0.)*.13;
    }
  }

  float inside=smoothstep(y1-.9,y1+.9,p.y);
  float back=smoothstep(y2-.9,y2+.9,p.y)*(1.-inside);

  /* Numeral: a quiet ghost in the air, bright white once the liquid reaches it. */
  vec2 pw=p+off*.7;
  float wob=sin(p.y*.045+u_time*1.6)*1.1+sin(p.x*.03-u_time*1.1)*.7;
  float tIn=texture2D(u_text,(pw+vec2(wob,0.))/u_res).a;
  float tAir=texture2D(u_text,(p+off*.35)/u_res).a;

  vec3 bg=u_bg+u_liq*.10*exp(-dot((p-vec2(u_res.x*.5,-m*.1))/m,(p-vec2(u_res.x*.5,-m*.1))/m)*2.2);
  vec3 col=mix(bg,u_ghost,tAir);
  /* A cool rim of light rises off the surface into the dark air. */
  col+=u_liq*exp(-max(y1-p.y,0.)/(m*.07))*.22*(1.-inside);

  /* Water: a rippled, glossy surface lit from above. Slopes facing the light glow
     cyan-blue, bright streaks run along the ridges and tiny warm glints sparkle. */
  float depth=clamp((p.y-y1)/u_res.y,0.,1.);
  float tt=u_time*.35;
  vec2 q=pw/m*3.4;
  float eps=.01;
  float h0=hf(q,tt);
  vec2 g=vec2(hf(q+vec2(eps,0.),tt)-h0,hf(q+vec2(0.,eps),tt)-h0)/eps;
  g=g*.42+rs;
  g.y-=exp(-max(p.y-y1,0.)/(m*.03))*1.2;
  vec3 nrm=normalize(vec3(-g,1.));
  vec3 r=reflect(vec3(0.,0.,-1.),nrm);
  vec3 deepC=u_liq*vec3(.05,.09,.2)+u_bg*.4;
  vec3 midC=u_liq*vec3(.25,.42,.62);
  vec3 lightC=mix(u_liq,vec3(.55,.86,1.),.55);
  float lit=dot(nrm,normalize(vec3(-.35,-.55,.76)));
  vec3 metal=mix(deepC,midC,smoothstep(.62,.97,lit));
  float streak=smoothstep(.9,.985,dot(r,normalize(vec3(-.2,-.45,.87))));
  metal=mix(metal,lightC,streak*.85);
  float fres=pow(1.-nrm.z,1.6);
  metal+=lightC*fres*.35;
  float spark=pow(max(dot(r,normalize(vec3(.3,-.35,.89))),0.),900.);
  float twinkle=.6+.4*sin(u_time*3.+hash(floor(p/6.))*6.28);
  metal+=vec3(1.,.9,.78)*spark*twinkle*1.6;
  metal*=mix(1.,.55,smoothstep(0.,.9,depth));

  /* A soft dark halo keeps the white numeral readable over bright chrome. */
  float halo=0.;
  float hr=m*.022;
  for(int i=0;i<8;i++){
    float a=float(i)*.7854;
    halo+=texture2D(u_text,(pw+vec2(cos(a),sin(a))*hr)/u_res).a;
  }
  halo/=8.;
  metal*=1.-.55*max(halo,tIn);
  vec3 liq=mix(metal,u_ink,tIn);

  col=mix(col,mix(u_bg,u_liq,.4),back*.5);
  col=mix(col,liq,inside);

  /* Meniscus: a thin bright line along the waterline. */
  float line=exp(-pow((p.y-y1)/1.2,2.));
  col+=mix(vec3(.75,.92,1.),u_liq,.3)*line*.7;

  float strength=mix(.35,.25,inside);
  col+=vec3(hi)*strength;
  col-=vec3(sh)*strength;
  /* Film grain over everything, like the reference photography. */
  col+=(hash(p+fract(u_time*7.)*517.)-.5)*.018;
  gl_FragColor=vec4(clamp(col,0.,1.),1.);
}`;

const parseColor = (css: string, fallback: [number, number, number]): [number, number, number] => {
  const nums = css.match(/-?[\d.]+/g)?.map(Number);
  if (!nums || nums.length < 3) return fallback;
  if (css.startsWith('color(')) return [nums[0], nums[1], nums[2]];
  return [nums[0] / 255, nums[1] / 255, nums[2] / 255];
};

function createRenderer(
  canvas: HTMLCanvasElement,
  well: HTMLElement,
  colors: { bg: HTMLElement; liq: HTMLElement; ink: HTMLElement; ghost: HTMLElement },
  numeralEl: HTMLElement,
  signEl: HTMLElement,
  onLost: () => void,
): Renderer | null {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false });
  if (!gl) return null;
  const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG(hp && hp.precision > 0 ? 'highp' : 'mediump'));
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const aLoc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(aLoc);
  gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const u = (name: string) => gl.getUniformLocation(prog, name);
  const loc = {
    res: u('u_res'), level: u('u_level'), h: u('u_h'), h2: u('u_h2'), time: u('u_time'), text: u('u_text'),
    rp: u('u_rp'), ra: u('u_ra'), bg: u('u_bg'), liq: u('u_liq'), ink: u('u_ink'), ghost: u('u_ghost'),
  };
  gl.uniform1i(loc.text, 0);

  /* Colours come from the real CSS properties, so Studio's colour panels still drive the water. */
  const readColors = () => {
    gl.uniform3fv(loc.bg, parseColor(getComputedStyle(colors.bg).backgroundColor, [0.02, 0.03, 0.09]));
    gl.uniform3fv(loc.liq, parseColor(getComputedStyle(colors.liq).backgroundColor, [0.12, 0.55, 1]));
    gl.uniform3fv(loc.ink, parseColor(getComputedStyle(colors.ink).color, [0.96, 0.97, 1]));
    gl.uniform3fv(loc.ghost, parseColor(getComputedStyle(colors.ghost).color, [0.44, 0.59, 0.81]));
  };
  readColors();

  const textCanvas = document.createElement('canvas');
  const ctx = textCanvas.getContext('2d');
  let w = 1;
  let h = 1;
  let dpr = 1;
  let textKey = '';
  let fontsTick = 0;
  const resize = () => {
    const r = well.getBoundingClientRect();
    w = Math.max(1, r.width);
    h = Math.max(1, r.height);
    dpr = Math.min(window.devicePixelRatio || 1, window.matchMedia('(pointer: coarse)').matches ? 1.5 : 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    textKey = '';
    readColors();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(well);
  resize();
  const onFonts = () => {
    fontsTick++;
    textKey = '';
  };
  document.fonts?.ready.then(onFonts);
  document.fonts?.addEventListener('loadingdone', onFonts);

  /* The numeral is drawn once per value into a 2D canvas and handed to the shader as a mask. */
  const drawText = (percent: number) => {
    if (!ctx) return;
    const cs = getComputedStyle(numeralEl);
    const family = cs.fontFamily;
    const weight = cs.fontWeight;
    const signWeight = getComputedStyle(signEl).fontWeight;
    const digits = String(percent);
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    textCanvas.width = W;
    textCanvas.height = H;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'alphabetic';
    const measure = (sz: number) => {
      ctx.font = `${weight} ${sz}px ${family}`;
      ctx.letterSpacing = `${-0.045 * sz}px`;
      const d = ctx.measureText(digits);
      ctx.letterSpacing = '0px';
      ctx.font = `${signWeight} ${sz * 0.72}px ${family}`;
      return { d, s: ctx.measureText('%') };
    };
    /* Start from the height-bound size, then shrink until digits + sign fit 86% of the width. */
    let size = H * 0.74;
    let { d: md, s: ms } = measure(size);
    const fitW = W * 0.86;
    if (md.width + ms.width + size * 0.05 > fitW) {
      size *= fitW / (md.width + ms.width + size * 0.05);
      ({ d: md, s: ms } = measure(size));
    }
    const gap = size * 0.02;
    const x0 = (W - (md.width + gap + ms.width)) / 2;
    const cap = md.actualBoundingBoxAscent || size * 0.72;
    const base = (H + cap) / 2;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.letterSpacing = `${-0.045 * size}px`;
    ctx.fillText(digits, x0, base);
    ctx.letterSpacing = '0px';
    ctx.font = `${signWeight} ${size * 0.72}px ${family}`;
    ctx.fillText('%', x0 + md.width + gap, base);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textCanvas);
  };

  const hArr = new Float32Array(COLUMNS);
  const h2Arr = new Float32Array(COLUMNS);
  const rp = new Float32Array(MAX_RIPPLES * 2);
  const ra = new Float32Array(MAX_RIPPLES);
  let lost = false;
  const onContextLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    onLost();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  return {
    draw: (f) => {
      if (lost) return false;
      const key = `${f.percent}|${w}x${h}|${fontsTick}`;
      if (key !== textKey) {
        textKey = key;
        drawText(f.percent);
      }
      for (let i = 0; i < COLUMNS; i++) {
        hArr[i] = BASELINE - f.ys[i];
        h2Arr[i] = BASELINE - f.ys2[i];
      }
      ra.fill(-1);
      f.ripples.slice(-MAX_RIPPLES).forEach((r, i) => {
        rp[i * 2] = r.x;
        rp[i * 2 + 1] = r.y;
        ra[i] = (f.now - r.t) / 1000;
      });
      gl.uniform2f(loc.res, w, h);
      gl.uniform1f(loc.level, h * (1 - f.level));
      gl.uniform1fv(loc.h, hArr);
      gl.uniform1fv(loc.h2, h2Arr);
      gl.uniform1f(loc.time, f.now / 1000);
      gl.uniform2fv(loc.rp, rp);
      gl.uniform1fv(loc.ra, ra);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return true;
    },
    destroy: () => {
      ro.disconnect();
      document.fonts?.removeEventListener('loadingdone', onFonts);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      gl.deleteTexture(tex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    },
  };
}

export default function GoalJarFill({
  amount = 12480,
  goal = 20000,
  label = 'Orchard replanting fund',
  currencySymbol = '$',
  reachedText = 'Goal reached',
  buttonText = 'Donate now',
  buttonLink = '#',
  className,
}: GoalJarFillProps) {
  const uid = useId();
  const ratio = goal > 0 ? Math.max(0, amount) / goal : 0;
  const percent = Math.round(ratio * 100);
  const reached = ratio >= 1;
  const amountText = money(currencySymbol, amount);
  const goalText = money(currencySymbol, goal);
  const summary = `${label}: ${amountText} of ${goalText}, ${percent}%${reached ? `. ${reachedText}` : ''}`;

  const rootRef = useRef<HTMLDivElement>(null);
  const wellRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const numeralRef = useRef<HTMLSpanElement>(null);
  const signRef = useRef<HTMLSpanElement>(null);
  const frontRef = useRef<SVGPathElement>(null);
  const backRef = useRef<SVGPathElement>(null);
  const edgeRef = useRef<SVGPathElement>(null);
  const creamRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<Renderer | null>(null);
  const ripples = useRef<Ripple[]>([]);
  const lastEmit = useRef({ t: 0, x: Number.NaN, y: Number.NaN });
  const prevRatio = useRef(ratio);
  const target = useRef({ ratio, amount });
  target.current = { ratio, amount };
  const wave = useRef({ h: new Float32Array(COLUMNS), v: new Float32Array(COLUMNS), lastX: -1 });
  /* Fill state lives across in-view toggles so the entrance plays once. */
  const fill = useRef({ cur: 0, vel: 0, amt: 0, amtVel: 0, up: true, played: false, startAt: 0, full: false });
  const shownRef = useRef(0);
  const [inView, setInView] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [glReady, setGlReady] = useState(false);
  const [entered, setEntered] = useState(false);
  const [full, setFull] = useState(false);
  const [shown, setShown] = useState({ percent: 0, amount: 0 });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.1 });
    io.observe(root);
    return () => io.disconnect();
  }, []);

  /* WebGL water. Reduced motion, or no WebGL, keeps the CSS/SVG version underneath. */
  useEffect(() => {
    const canvas = canvasRef.current;
    const well = wellRef.current;
    const body = bodyRef.current;
    const ghost = ghostRef.current;
    const cream = creamRef.current;
    const numeral = numeralRef.current;
    const sign = signRef.current;
    if (reduced || !canvas || !well || !body || !ghost || !cream || !numeral || !sign) return;
    let renderer: Renderer | null = null;
    try {
      renderer = createRenderer(canvas, well, { bg: well, liq: body, ink: cream, ghost }, numeral, sign, () => {
        glRef.current = null;
        setGlReady(false);
      });
    } catch {
      renderer = null;
    }
    glRef.current = renderer;
    return () => {
      renderer?.destroy();
      glRef.current = null;
      setGlReady(false);
    };
  }, [reduced]);

  useEffect(() => {
    const root = rootRef.current;
    const well = wellRef.current;
    const front = frontRef.current;
    const back = backRef.current;
    const edge = edgeRef.current;
    const cream = creamRef.current;
    if (!root || !well || !front || !back || !edge || !cream) return;
    const { h, v } = wave.current;
    const f = fill.current;
    let last = performance.now();
    let raf = 0;
    let glShown = false;

    const addRipple = (x: number, y: number, now: number) => {
      ripples.current.push({ x, y, t: now });
      if (ripples.current.length > MAX_RIPPLES) ripples.current.shift();
    };

    const draw = (now: number) => {
      const lvl = level(f.cur);
      const idle = reduced ? 0.9 : 1.6 * Math.min(1, lvl * 4);
      const ys = surfaceYs(h, now, 0, idle);
      const ys2 = surfaceYs(h, now, 2.2, idle * 1.35);
      root.style.setProperty('--gj-fill', lvl.toFixed(4));
      ripples.current = ripples.current.filter((r) => now - r.t < RIPPLE_LIFE);
      const gl = glRef.current;
      if (gl && gl.draw({ now, level: lvl, ys, ys2, ripples: ripples.current, percent: shownRef.current })) {
        if (!glShown) {
          glShown = true;
          setGlReady(true);
        }
        return;
      }
      front.setAttribute('d', fillPath(ys));
      edge.setAttribute('d', linePath(ys));
      back.setAttribute('d', fillPath(ys2));
      cream.style.clipPath = clipPolygon(ys);
    };

    const publish = () => {
      const t = target.current;
      const r = f.up ? Math.min(f.cur, t.ratio) : Math.max(f.cur, t.ratio);
      const a = f.up ? Math.min(f.amt, t.amount) : Math.max(f.amt, t.amount);
      const next = { percent: Math.round(Math.max(0, r) * 100), amount: Math.round(Math.max(0, a)) };
      shownRef.current = next.percent;
      setShown((s) => (s.percent === next.percent && s.amount === next.amount ? s : next));
    };

    if (reduced) {
      const t = target.current;
      Object.assign(f, { cur: t.ratio, vel: 0, amt: t.amount, amtVel: 0, played: true, full: t.ratio >= 1 });
      setEntered(true);
      setFull(t.ratio >= 1);
      h.fill(0);
      v.fill(0);
      publish();
      draw(0);
      return;
    }
    if (!inView) {
      draw(last);
      return;
    }

    if (!f.played) {
      f.played = true;
      f.startAt = last + ENTRY_DELAY;
      setEntered(true);
      /* A gentle slosh as the liquid starts to rise. */
      v.forEach((_, n) => (v[n] += Math.sin((n / (COLUMNS - 1)) * Math.PI * 2) * 2.2));
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = target.current;

      if (now >= f.startAt) {
        f.vel += (FILL_K * (t.ratio - f.cur) - FILL_C * f.vel) * dt;
        f.cur += f.vel * dt;
        f.amtVel += (FILL_K * (t.amount - f.amt) - FILL_C * f.amtVel) * dt;
        f.amt += f.amtVel * dt;
        if (Math.abs(t.ratio - f.cur) < 0.0005 && Math.abs(f.vel) < 0.001) {
          f.cur = t.ratio;
          f.vel = 0;
        }
        const amtTol = Math.max(0.5, Math.abs(t.amount) * 0.0005);
        if (Math.abs(t.amount - f.amt) < amtTol && Math.abs(f.amtVel) < amtTol) {
          f.amt = t.amount;
          f.amtVel = 0;
        }
      }

      /* The level reaches the brim, the surface splashes and the badge springs in. */
      const isFull = t.ratio >= 1 && f.cur >= 0.999;
      if (isFull !== f.full) {
        f.full = isFull;
        setFull(isFull);
        if (isFull) {
          v.forEach((_, n) => (v[n] += Math.sin((n / (COLUMNS - 1)) * Math.PI * 3) * 3.5));
          addRipple(well.clientWidth * 0.5, well.clientHeight * 0.45, now);
        }
      }

      publish();
      const step = dt * 60;
      for (let n = 0; n < COLUMNS; n++) {
        const left = h[Math.max(0, n - 1)];
        const right = h[Math.min(COLUMNS - 1, n + 1)];
        v[n] += (-SPRING * h[n] - DAMP * v[n] + SPREAD * (left + right - 2 * h[n])) * step;
      }
      for (let n = 0; n < COLUMNS; n++) h[n] = clamp(h[n] + v[n] * step, -MAX_DISP, MAX_DISP);
      draw(now);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, reduced]);

  useEffect(() => {
    const change = ratio - prevRatio.current;
    prevRatio.current = ratio;
    const f = fill.current;
    f.up = ratio >= f.cur;
    if (reduced || !change) return;
    const kick = clamp(Math.abs(change) * 14, 1, 4);
    wave.current.v.forEach((_, n) => (wave.current.v[n] += Math.sin((n / (COLUMNS - 1)) * Math.PI * 2) * kick));
  }, [ratio, reduced]);

  const nudge = (index: number, impulse: number) => {
    const { v } = wave.current;
    for (let d = -2; d <= 2; d++) {
      const n = index + d;
      if (n >= 0 && n < COLUMNS) v[n] += impulse * (1 - Math.abs(d) * 0.3);
    }
  };
  const emitRipple = (e: PointerEvent<HTMLDivElement>, force: boolean) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const now = performance.now();
    const l = lastEmit.current;
    const moved = Number.isNaN(l.x) ? Infinity : Math.hypot(x - l.x, y - l.y);
    if (!force && (now - l.t < RIPPLE_GAP_MS || moved < RIPPLE_GAP_PX)) return;
    lastEmit.current = { t: now, x, y };
    ripples.current.push({ x, y, t: now });
    if (ripples.current.length > MAX_RIPPLES) ripples.current.shift();
  };
  const columnAt = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.round(clamp((e.clientX - rect.left) / rect.width) * (COLUMNS - 1));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (reduced) return;
    const w = wave.current;
    if (w.lastX >= 0) nudge(columnAt(e), -Math.min(3, Math.abs(e.clientX - w.lastX) * 0.1));
    w.lastX = e.clientX;
    if (e.pointerType !== 'touch' || e.buttons) emitRipple(e, false);
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (reduced) return;
    nudge(columnAt(e), -5);
    emitRipple(e, true);
  };
  const onPointerLeave = () => {
    wave.current.lastX = -1;
    lastEmit.current = { t: 0, x: Number.NaN, y: Number.NaN };
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' || reduced) return;
    wave.current.v.forEach((_, n) => (wave.current.v[n] += Math.sin(n * 0.5) * 4));
    const well = wellRef.current;
    if (well) ripples.current.push({ x: well.clientWidth / 2, y: well.clientHeight / 2, t: performance.now() });
  };

  /* Button: the glass highlight follows the pointer and the pill tilts slightly toward it. */
  const onCtaMove = (e: PointerEvent<HTMLAnchorElement>) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const x = clamp((e.clientX - r.left) / r.width);
    const y = clamp((e.clientY - r.top) / r.height);
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    if (reduced) return;
    el.style.setProperty('--rx', `${((0.5 - y) * 10).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${((x - 0.5) * 8).toFixed(2)}deg`);
  };
  const onCtaLeave = (e: PointerEvent<HTMLAnchorElement>) => {
    const el = e.currentTarget;
    ['--mx', '--my', '--rx', '--ry'].forEach((k) => el.style.removeProperty(k));
  };

  const shownPercent = reduced ? percent : shown.percent;
  const shownAmount = reduced ? amountText : money(currencySymbol, shown.amount);
  const rootStyle = { '--gj-len': String(shownPercent).length } as CSSProperties;
  const rise = entered ? styles.riseOn : styles.riseWait;
  const domHidden = glReady ? styles.hidden : '';

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(' ')} style={rootStyle}>
      <div
        ref={wellRef}
        className={styles.well}
        role="img"
        tabIndex={0}
        aria-label={summary}
        aria-describedby={`${uid}-help`}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerLeave={onPointerLeave}
        onKeyDown={onKeyDown}
      >
        <span id={`${uid}-help`} className={styles.srOnly}>
          {HELP}
        </span>
        <div ref={ghostRef} className={`${styles.layer} ${domHidden}`} aria-hidden="true">
          <span ref={numeralRef} className={styles.numeral}>
            {shownPercent}
            <span ref={signRef} className={styles.sign}>%</span>
          </span>
        </div>
        <div className={`${styles.liquid} ${domHidden}`} aria-hidden="true">
          <svg className={styles.surface} viewBox={`0 0 100 ${SURFACE_H}`} preserveAspectRatio="none">
            <path ref={backRef} className={styles.surfaceBack} />
            <path ref={frontRef} className={styles.surfaceFront} />
            <path ref={edgeRef} className={styles.surfaceEdge} />
          </svg>
          <div ref={bodyRef} className={styles.body} />
        </div>
        <div ref={creamRef} className={`${styles.layer} ${styles.layerIn} ${domHidden}`} aria-hidden="true">
          <span className={styles.numeral}>
            {shownPercent}
            <span className={styles.sign}>%</span>
          </span>
        </div>
        <canvas ref={canvasRef} className={glReady ? styles.canvasOn : styles.canvas} aria-hidden="true" />
        {reached && full && (
          <span className={styles.reached} aria-hidden="true">
            <svg className={styles.check} viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.5 8.5l3 3 6-7" />
            </svg>
            {reachedText}
          </span>
        )}
      </div>
      <div className={styles.foot}>
        <div className={styles.info} aria-hidden="true">
          <p className={`${styles.label} ${rise}`} style={{ '--i': 0 } as CSSProperties}>
            {label}
          </p>
          <p className={`${styles.figures} ${rise}`} style={{ '--i': 1 } as CSSProperties}>
            <span className={styles.amount}>{shownAmount}</span>
            <span className={styles.goal}>of {goalText}</span>
          </p>
        </div>
        {buttonText && (
          <div className={`${styles.ctaWrap} ${rise}`} style={{ '--i': 2 } as CSSProperties}>
            <a className={styles.cta} href={buttonLink || '#'} onPointerMove={onCtaMove} onPointerLeave={onCtaLeave}>
              <span className={styles.ctaGlass} aria-hidden="true" />
              <span className={styles.ctaLabel}>
                {buttonText}
                <svg className={styles.ctaIcon} viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4.5 11.5l7-7M6 4.5h5.5V10" />
                </svg>
              </span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
```

```css
/* Deep ink jar, electric-blue liquid with refracting ripples; the numeral lights up as the liquid reaches it. */
.root {
  --gj-font: 'Google Sans', 'Helvetica Neue', 'Segoe UI', system-ui, sans-serif;
  --gj-display: 'Space Grotesk', 'Google Sans', 'Helvetica Neue', system-ui, sans-serif;
  --gj-fill: 0;
  --gj-len: 2;

  box-sizing: border-box;
  inline-size: 100%;
  padding: clamp(16px, 3.4cqi, 36px);
  container-type: inline-size;
  border-radius: clamp(24px, 4cqi, 40px);
  background: #0a0e22;
  color: #f4f6ff;
  font-family: var(--gj-font);
}

.root *,
.root *::before,
.root *::after {
  box-sizing: border-box;
}

.root ::selection {
  background: #1c6fe8;
  color: #ffffff;
}

/* The hero: its background-color is the jar's ink, read by the water renderer. */
.well {
  position: relative;
  container-type: size;
  inline-size: 100%;
  aspect-ratio: 4 / 5;
  max-inline-size: 1000px;
  margin-inline: auto;
  overflow: hidden;
  isolation: isolate;
  border-radius: clamp(18px, 3cqi, 28px);
  background-color: #050817;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08), 0 24px 60px rgba(2, 4, 16, 0.55);
  cursor: crosshair;
  touch-action: pan-y;
}

@container (min-width: 620px) {
  .well {
    aspect-ratio: 16 / 9;
  }
}

.well:focus-visible {
  outline: 2px solid #f4f6ff;
  outline-offset: 4px;
}

.canvas,
.canvasOn {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  display: block;
  pointer-events: none;
  opacity: 0;
}

.canvasOn {
  opacity: 1;
  transition: opacity 160ms ease;
}

.hidden {
  opacity: 0;
}

/* Ghost numeral above the liquid: its color is read by the renderer too. */
.layer {
  position: absolute;
  inset-block-end: 0;
  inset-inline-start: 0;
  display: grid;
  place-items: center;
  inline-size: 100cqw;
  block-size: 100cqh;
  color: #6f97cf;
  pointer-events: none;
}

/* Numeral under the liquid. */
.layerIn {
  color: #ffffff;
}

.numeral {
  font-family: var(--gj-display);
  font-size: min(calc(86cqw / (var(--gj-len) * 0.62 + 0.45)), 74cqh);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.sign {
  font-size: 0.72em;
  font-weight: 700;
  letter-spacing: -0.02em;
  margin-inline-start: 0.02em;
}

.liquid {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  block-size: calc(var(--gj-fill) * 100%);
  pointer-events: none;
}

.surface {
  position: absolute;
  inset-inline: 0;
  inset-block-end: calc(100% - 1px);
  inline-size: 100%;
  block-size: 24px;
  display: block;
}

.surfaceFront {
  fill: #0d3a7a;
}

.surfaceBack {
  fill: #3f8fe0;
  opacity: 0.4;
}

.surfaceEdge {
  fill: none;
  stroke: rgba(210, 222, 255, 0.7);
  stroke-width: 1.25;
  vector-effect: non-scaling-stroke;
  stroke-linejoin: round;
}

/* The liquid: its background-color is the liquid colour the renderer uses. */
.body {
  position: absolute;
  inset: 0;
  background-color: #1f8bff;
  background-image:
    radial-gradient(60% 35% at 30% 10%, rgba(120, 200, 255, 0.55), transparent 70%),
    radial-gradient(50% 40% at 80% 60%, rgba(60, 150, 255, 0.35), transparent 70%),
    linear-gradient(180deg, #0d3a7a 0%, #072452 55%, #030b1e 100%);
}

.reached {
  position: absolute;
  inset-block-start: clamp(14px, 3.5cqh, 24px);
  inset-inline-end: clamp(14px, 3cqw, 24px);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-inline-size: calc(100% - 32px);
  padding: 9px 16px 9px 12px;
  border-radius: 999px;
  background: #f6f8ff;
  color: #0a0e22;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.25;
  overflow-wrap: anywhere;
  box-shadow: 0 8px 24px rgba(2, 6, 30, 0.35);
  transform-origin: 85% 50%;
  animation: gj-pop 640ms cubic-bezier(0.34, 1.56, 0.5, 1) both;
}

.check {
  flex: none;
  inline-size: 16px;
  block-size: 16px;
  fill: none;
  stroke: #1c6fe8;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

@keyframes gj-pop {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.6);
  }
}

/* Footer text and button rise in one after another as the liquid starts to rise. */
.riseWait {
  opacity: 0;
}

.riseOn {
  animation: gj-rise-in 640ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
  animation-delay: calc(var(--i, 0) * 110ms + 380ms);
}

@keyframes gj-rise-in {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
}

.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px 32px;
  max-inline-size: 1000px;
  margin: clamp(18px, 3cqi, 30px) auto 0;
  padding-inline: 4px;
}

.info {
  display: grid;
  gap: 6px;
  flex: 1 1 16rem;
  min-inline-size: 0;
}

.label {
  min-inline-size: 0;
  margin: 0;
  font-size: clamp(1rem, 2.2cqi, 1.15rem);
  font-weight: 500;
  line-height: 1.35;
  letter-spacing: 0;
  color: #a6aed4;
  overflow-wrap: anywhere;
}

.figures {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  margin: 0;
  min-inline-size: 0;
}

.amount {
  font-family: var(--gj-display);
  font-size: clamp(1.75rem, 4.6cqi, 2.6rem);
  font-weight: 700;
  letter-spacing: -0.035em;
  color: #f4f6ff;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.goal {
  font-size: 1rem;
  font-weight: 500;
  color: #a6aed4;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

/* The button: a thick, clear liquid-glass pill. Bright rims catch the light, the
   highlight follows the pointer, the pill lifts and tilts toward it, and pressing squeezes it. */
.ctaWrap {
  display: flex;
  flex: 0 0 auto;
}

.cta {
  --mx: 30%;
  --my: 0%;
  --rx: 0deg;
  --ry: 0deg;

  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 1 1 auto;
  min-block-size: 54px;
  padding: 14px 26px 14px 30px;
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0.05) 55%, rgba(255, 255, 255, 0.07) 100%);
  color: #ffffff;
  font-size: 16px;
  font-weight: 500;
  line-height: 1.2;
  text-decoration: none;
  overflow-wrap: anywhere;
  box-shadow: 0 14px 34px rgba(0, 4, 20, 0.55), 0 2px 6px rgba(0, 0, 0, 0.4);
  transform: perspective(600px) rotateX(var(--rx)) rotateY(var(--ry));
  transition: transform 280ms cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 280ms ease, background-color 280ms ease;
}

.cta:hover,
.cta:focus-visible {
  background-color: rgba(255, 255, 255, 0.06);
  transform: perspective(600px) rotateX(var(--rx)) rotateY(var(--ry)) translateY(-2px);
  box-shadow: 0 18px 42px rgba(0, 4, 20, 0.6), 0 0 24px rgba(120, 180, 255, 0.1), 0 2px 6px rgba(0, 0, 0, 0.4);
}

.cta:active {
  transform: perspective(600px) rotateX(var(--rx)) rotateY(var(--ry)) scale(0.96);
  transition-duration: 90ms;
}

.cta:focus-visible {
  outline: 2px solid #f4f6ff;
  outline-offset: 3px;
}

/* The glass: thick rims (bright top edge, softer bottom edge), inner depth, and a soft
   reflection that sits wherever the pointer is. */
.ctaGlass {
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  pointer-events: none;
  background:
    radial-gradient(160px 80px at var(--mx) var(--my), rgba(255, 255, 255, 0.16), transparent 70%),
    radial-gradient(120% 90% at 50% 120%, rgba(140, 190, 255, 0.12), transparent 60%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0) 42%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.42),
    inset 1px 0 0 rgba(255, 255, 255, 0.1),
    inset -1px 0 0 rgba(255, 255, 255, 0.1),
    inset 0 -1px 0 rgba(255, 255, 255, 0.18),
    inset 0 0 0 1px rgba(255, 255, 255, 0.1),
    inset 0 -12px 20px rgba(0, 6, 24, 0.35),
    inset 0 10px 16px rgba(255, 255, 255, 0.04);
}

.ctaLabel {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  text-shadow: 0 1px 2px rgba(0, 10, 40, 0.35);
}

.ctaIcon {
  flex: none;
  inline-size: 16px;
  block-size: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

@container (max-width: 520px) {
  .ctaWrap {
    flex: 1 1 100%;
  }
}

.srOnly {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .reached,
  .riseOn {
    animation: none;
  }

  .riseWait {
    opacity: 1;
  }

  .cta {
    transition: none;
  }
}
```
