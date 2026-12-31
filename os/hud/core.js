// Pyrex's core: a small 3D reactor drawn with raw WebGL (no libraries), with Pyrex's flame at its heart,
// the flame itself made of particles like everything else.
// Layers, after the structure of Chase AI's Agentic OS V2 "ember core" (MIT, Copyright (c) 2026 Chase AI),
// rewritten here without Three.js:
//   shell     a particle sphere, brightest at its rim, with faint latitude bands
//   ring      an accretion disc whose inner particles orbit faster (Kepler shear)
//   skeleton  a faint icosahedron wireframe, the machine inside
//   dust      a slow far field of motes
//   flame     Pyrex's flame: particles rising from a hot base, narrowing into flickering tongues
// Glow: the bright layers are drawn a second time as large, faint, soft points (a bloom done on the GPU,
// with no read-back of the frame, so it stays cheap next to a game on another monitor).
// Colour and motion follow body[data-state]: idle, listening (steel blue), working (amber), speaking
// (pulses with window.pyrexLevel, the voice level), error (red). The view leans a little toward the mouse.
// Paused while the window is hidden; one still frame per state change under reduced motion.
// If WebGL isn't available, the 2D version (core2d.js) runs instead.

const still = matchMedia("(prefers-reduced-motion: reduce)");
window.pyrexLevel = window.pyrexLevel || 0;
let canvas = document.getElementById("corefx");
const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false, antialias: false });

if (!gl) {
  const fresh = canvas.cloneNode(false); canvas.replaceWith(fresh);
  import("./core2d.js");
} else {
  start3d();
}

function start3d() {
  // ---------- palettes (Pyrex's fire; listening is the one cool colour) ----------
  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const PAL = {
    idle:      { cold: hex("#4a0a12"), hot: hex("#e0303e"), white: hex("#ffe0c8"), shimmer: .12, act: .15, f0: hex("#fff3dc"), f1: hex("#ff8f2a"), f2: hex("#d8202e") },
    working:   { cold: hex("#6b3208"), hot: hex("#ffb347"), white: hex("#fff4e0"), shimmer: .28, act: .85, f0: hex("#fffbe8"), f1: hex("#ffc94a"), f2: hex("#ff6a1a") },
    listening: { cold: hex("#0c2140"), hot: hex("#5b8fd6"), white: hex("#dcebff"), shimmer: .2,  act: .35, f0: hex("#eef5ff"), f1: hex("#8ab8ff"), f2: hex("#2f5fb8") },
    speaking:  { cold: hex("#5e1a0c"), hot: hex("#ff7a3d"), white: hex("#fff0d8"), shimmer: .45, act: .4,  f0: hex("#fff6e2"), f1: hex("#ff9a36"), f2: hex("#f0462a") },
    // Amaterasu: drawn pale, then inverted by the page's CSS filter, so it shows as a black flame with a violet edge
    amaterasu: { cold: hex("#b8aac8"), hot: hex("#efe6ff"), white: hex("#ffffff"), shimmer: .2, act: .3, f0: hex("#ffffff"), f1: hex("#f2eaff"), f2: hex("#d4c4ec") },
    error:     { cold: hex("#5e0808"), hot: hex("#ff4d3d"), white: hex("#ffd9d4"), shimmer: .06, act: .9,  f0: hex("#ffe2dc"), f1: hex("#ff5a3d"), f2: hex("#8a0a0a") },
  };
  const cur = { cold: [...PAL.idle.cold], hot: [...PAL.idle.hot], white: [...PAL.idle.white], f0: [...PAL.idle.f0], f1: [...PAL.idle.f1], f2: [...PAL.idle.f2], shimmer: .12, act: .15, audio: 0 };

  // ---------- shaders ----------
  // Ashima Arts 3D simplex noise (MIT / public domain), as used in the original.
  const SIMPLEX = `
  vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
  vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
  vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
  vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
  float snoise(vec3 v){
    const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
    vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
    vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
    vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
    i=mod289(i);
    vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
    float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
    vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
    vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
    vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
    vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
    vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
    vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
    vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
    p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
    vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
    return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
  }`;
  const HEAD = `precision mediump float;
  uniform mat4 uP; uniform mat4 uMV; uniform float uTime; uniform float uAct; uniform float uAudio; uniform float uScale;
  uniform vec3 uCold; uniform vec3 uHot; uniform vec3 uWhite; uniform float uShimmer; uniform float uGlow;
  uniform vec3 uF0; uniform vec3 uF1; uniform vec3 uF2; uniform vec3 uMouse;
  // the cursor field: particles near the pointer (in screen space) are pushed away from it, then spring back
  vec4 field(vec4 mv){
    vec4 c=uP*mv; vec2 ndc=c.xy/c.w; vec2 d=ndc-uMouse.xy; float l=length(d);
    float k=uMouse.z*smoothstep(0.3,0.0,l)*smoothstep(0.0,0.06,l);
    mv.xy+=normalize(d+vec2(1e-4))*k*(-mv.z)*0.035;
    return mv;
  }
  float fall(float d, float a0, float a1){ return uGlow > 0.5 ? pow(max(0.0, 1.0 - 2.0 * d), 2.2) : smoothstep(0.5, 0.32, d) * 0.85 + smoothstep(a0, a1, d) * 0.15; }`;
  const SHELL_R = 1.42, NUCLEUS_R = 0.52;

  const NUCLEUS_V = HEAD + SIMPLEX + `
  attribute vec3 aPos; attribute float aSeed; varying float vHeat; varying float vSeed;
  void main(){
    float rr=length(aPos)/${NUCLEUS_R.toFixed(2)};
    float t=uTime*(0.25+uAct*0.6);
    float n=snoise(aPos*4.0+vec3(t,t*0.7,-t*0.4));
    vec3 p=aPos*(1.0+n*0.10*(0.5+uAct)); p*=1.0+uAudio*0.30*rr;
    vHeat=clamp(1.1-rr,0.0,1.0); vSeed=aSeed;
    vec4 mv=uMV*vec4(p,1.0);
    gl_PointSize=(1.1+vHeat*1.3+uAudio*1.4)*(62.0/-mv.z)*uScale*mix(1.0,4.0,uGlow);
    gl_Position=uP*mv;
  }`;
  const NUCLEUS_F = HEAD + `
  varying float vHeat; varying float vSeed;
  void main(){
    float d=length(gl_PointCoord-0.5); float a=fall(d,0.5,0.12);
    vec3 col=mix(uHot,uWhite,vHeat*vHeat);
    a*=0.35+0.65*fract(vSeed*17.13+uTime*0.02);
    gl_FragColor=vec4(col,a*0.045*mix(1.0,0.05,uGlow));
  }`;
  const SHELL_V = HEAD + SIMPLEX + `
  attribute vec3 aPos; attribute float aSeed; varying float vRim; varying float vSeed; varying float vBand;
  void main(){
    vec3 nrm=normalize(aPos);
    float t=uTime*(0.1+uAct*0.35);
    float n=snoise(nrm*2.2+vec3(t,t*0.6,-t*0.3));
    float r=${SHELL_R.toFixed(2)}*(1.0+n*0.035*(0.5+uAct)+uAudio*0.08);
    vec3 p=nrm*r;
    vBand=0.55+0.45*sin(nrm.y*18.0+n*2.0);
    vec3 viewN=normalize(mat3(uMV[0].xyz,uMV[1].xyz,uMV[2].xyz)*nrm);
    vRim=1.0-abs(viewN.z); vSeed=aSeed;
    vec4 mv=field(uMV*vec4(p,1.0));
    gl_PointSize=(0.8+vRim*1.1+step(0.93,fract(aSeed*5.3))*1.3)*(64.0/-mv.z)*uScale*mix(1.0,2.6,uGlow);
    gl_Position=uP*mv;
  }`;
  const SHELL_F = HEAD + `
  varying float vRim; varying float vSeed; varying float vBand;
  vec3 spectral(float t){return 0.5+0.5*cos(6.28318*(t+vec3(0.0,0.33,0.67)));}
  void main(){
    float d=length(gl_PointCoord-0.5); float a=fall(d,0.45,0.18);
    float rim=pow(vRim,2.2);
    vec3 col=mix(uCold,uHot,rim)+spectral(vSeed+uTime*0.04)*uShimmer*rim*0.4;
    a*=(0.22+rim*1.1)*vBand; a*=0.45+0.55*fract(vSeed*13.7);
    gl_FragColor=vec4(col,a*0.95*mix(1.0,0.04,uGlow));
  }`;
  const RING_V = HEAD + `
  attribute vec3 aPos; attribute float aSeed; varying float vInner; varying float vSeed;
  void main(){
    float rad=aPos.x; float ang0=aPos.y; float y=aPos.z;
    float w=0.55*pow(rad,-1.5)*(0.6+uAct*0.9);
    float ang=ang0+uTime*w;
    vec3 p=vec3(cos(ang)*rad,y,sin(ang)*rad);
    vInner=1.0-smoothstep(1.7,2.9,rad); vSeed=aSeed;
    vec4 mv=field(uMV*vec4(p,1.0));
    gl_PointSize=(0.6+vInner*0.9+fract(aSeed*3.7)*0.6)*(62.0/-mv.z)*uScale*mix(1.0,2.4,uGlow);
    gl_Position=uP*mv;
  }`;
  const RING_F = HEAD + `
  varying float vInner; varying float vSeed;
  void main(){
    float a=fall(length(gl_PointCoord-0.5),0.5,0.15);
    vec3 col=mix(uCold,uHot,vInner*vInner);
    a*=0.25+0.75*fract(vSeed*11.31); a*=0.12+vInner*0.4;
    gl_FragColor=vec4(col,a*1.15*mix(1.0,0.035,uGlow));
  }`;
  const DUST_V = HEAD + `
  attribute vec3 aPos; attribute float aSeed; varying float vA;
  void main(){
    float t=uTime*0.04; float c=cos(t), s=sin(t);
    vec3 p=vec3(aPos.x*c-aPos.z*s,aPos.y,aPos.x*s+aPos.z*c);
    vA=0.25+0.75*fract(aSeed*7.31);
    vec4 mv=uMV*vec4(p,1.0);
    gl_PointSize=(0.4+fract(aSeed*3.7)*0.7)*(62.0/-mv.z)*uScale;
    gl_Position=uP*mv;
  }`;
  const DUST_F = HEAD + `
  varying float vA;
  void main(){ float a=smoothstep(0.5,0.1,length(gl_PointCoord-0.5))*vA*0.14; gl_FragColor=vec4(uHot,a); }`;
  // The flame: each particle loops from the base to the tip. Its life sets the height; the envelope makes a
  // teardrop that narrows upward; noise and two sines make the tongues lick and flicker; hot white core,
  // amber body, red tips that fade out. Speech lifts it; work makes it burn faster.
  const FLAME_V = HEAD + SIMPLEX + `
  attribute vec3 aPos; attribute float aSeed; varying float vHeat; varying float vA;
  void main(){
    float speed=(0.5+0.35*aPos.z)*(1.0+uAct*0.7+uAudio*0.6);
    float h=fract(uTime*speed+aSeed);
    float tongue=step(0.8,fract(aSeed*7.77));            // one in five licks higher, thinner
    float height=1.38*(1.0+uAudio*0.3+uAct*0.1)*(1.0+tongue*0.35);
    float env=0.44*(h<0.28 ? mix(0.55,1.0,sin(h/0.28*1.5708)) : pow(1.0-(h-0.28)/0.72,1.25));
    float cx=aPos.x; float cz=aPos.y;
    float core=1.0-length(vec2(cx,cz));
    env*=1.0-tongue*0.45;
    vec3 p=vec3(cx*env, -0.62+h*height, cz*env*0.7);
    float n=snoise(vec3(h*2.6-uTime*1.6, aPos.x*0.8+aPos.z*2.0, uTime*0.35));
    p.x+=n*0.24*h*h + sin(uTime*6.3+aPos.z*18.0)*0.03*h + sin(atan(cz,cx)*3.0+uTime*2.2)*0.05*h*env;
    p.z+=snoise(vec3(aPos.y*1.5+5.0, h*2.0-uTime*1.3, 3.0))*0.06*h;
    vHeat=clamp((0.9-h*1.3)*(0.1+0.9*core*core)*smoothstep(0.0,0.08,h)+0.03,0.0,1.0);
    vA=smoothstep(1.0,0.62,h)*smoothstep(0.0,0.14,h)*(0.5+0.5*core);
    vec4 mv=uMV*vec4(p,1.0);
    gl_PointSize=(1.1+vHeat*1.5)*(62.0/-mv.z)*uScale*mix(1.0,3.2,uGlow);
    gl_Position=uP*mv;
  }`;
  const FLAME_F = HEAD + `
  varying float vHeat; varying float vA;
  void main(){
    float a=fall(length(gl_PointCoord-0.5),0.5,0.1);
    vec3 col=vHeat>0.55?mix(uF1,uF0,(vHeat-0.55)/0.45):mix(uF2,uF1,vHeat/0.55);
    gl_FragColor=vec4(col,a*vA*0.52*mix(1.0,0.07,uGlow));
  }`;
  const LINE_V = HEAD + `
  attribute vec3 aPos; attribute float aSeed;
  void main(){ gl_Position=uP*uMV*vec4(aPos,1.0); }`;
  const LINE_F = HEAD + `
  void main(){ gl_FragColor=vec4(uHot,0.12+uAct*0.06); }`;

  function program(vs, fs) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (const n of ["uP", "uMV", "uTime", "uAct", "uAudio", "uScale", "uCold", "uHot", "uWhite", "uShimmer", "uGlow", "uF0", "uF1", "uF2", "uMouse"]) u[n] = gl.getUniformLocation(p, n);
    return { p, u, aPos: gl.getAttribLocation(p, "aPos"), aSeed: gl.getAttribLocation(p, "aSeed") };
  }
  function layer(prog, pos, seed, mode) {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    const s = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, s); gl.bufferData(gl.ARRAY_BUFFER, seed, gl.STATIC_DRAW);
    return { prog, b, s, n: pos.length / 3, mode };
  }

  // ---------- geometry ----------
  const rnd = Math.random;
  const seeds = (n) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = rnd(); return a; };
  function cloud(n, radius, falloff) { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const ct = rnd() * 2 - 1, st = Math.sqrt(1 - ct * ct), ph = rnd() * Math.PI * 2, r = Math.pow(rnd(), falloff) * radius; a.set([st * Math.cos(ph) * r, ct * r, st * Math.sin(ph) * r], i * 3); } return a; }
  function sphere(n, radius) { const a = new Float32Array(n * 3), g = Math.PI * (3 - Math.sqrt(5)); for (let i = 0; i < n; i++) { const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), th = g * i; a.set([Math.cos(th) * r * radius, y * radius, Math.sin(th) * r * radius], i * 3); } return a; }
  function ring(n) { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([1.75 + Math.pow(rnd(), 1.6) * 1.25, rnd() * Math.PI * 2, (rnd() + rnd() + rnd() - 1.5) * 0.045], i * 3); return a; }
  function dust(n) { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const r = 3.2 + rnd() * 4.5, ph = rnd() * Math.PI * 2, c = rnd() * 2 - 1, s = Math.sqrt(1 - c * c); a.set([r * s * Math.cos(ph), r * c * .5, r * s * Math.sin(ph)], i * 3); } return a; }
  function icosaEdges(radius) {
    // subdivided once, like IcosahedronGeometry(r, 1), then unique edges
    const t = (1 + Math.sqrt(5)) / 2;
    let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const norm = (p) => { const l = Math.hypot(...p); return p.map(x => x / l * radius); };
    v = v.map(norm); const mid = {}; const m = (a, b) => { const k = a < b ? a + "_" + b : b + "_" + a; if (mid[k] == null) { mid[k] = v.length; v.push(norm(v[a].map((x, i) => (x + v[b][i]) / 2))); } return mid[k]; };
    const f2 = []; for (const [a, b, c] of f) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); f2.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    const seen = new Set(), out = []; for (const [a, b, c] of f2) for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = x < y ? x + "_" + y : y + "_" + x; if (!seen.has(k)) { seen.add(k); out.push(...v[x], ...v[y]); } }
    return new Float32Array(out);
  }

  let L;
  try {
    const pN = program(NUCLEUS_V, NUCLEUS_F), pS = program(SHELL_V, SHELL_F), pR = program(RING_V, RING_F), pD = program(DUST_V, DUST_F), pL = program(LINE_V, LINE_F), pF = program(FLAME_V, FLAME_F);
    const sk = icosaEdges(0.98);
    L = {
      dust: layer(pD, dust(900), seeds(900), gl.POINTS),
      skeleton: layer(pL, sk, seeds(sk.length / 3), gl.LINES),
      shell: layer(pS, sphere(4200, SHELL_R), seeds(4200), gl.POINTS),
      ring: layer(pR, ring(3600), seeds(3600), gl.POINTS),
      nucleus: layer(pN, cloud(3200, NUCLEUS_R, 0.65), seeds(3200), gl.POINTS),
      flame: layer(pF, (() => { const n = 3400, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const u = rnd(), v = rnd(); const r = Math.sqrt(u), th = v * Math.PI * 2; a.set([r * Math.cos(th), r * Math.sin(th), rnd()], i * 3); } return a; })(), seeds(3400), gl.POINTS),
    };
  } catch (e) {
    console.warn("Pyrex core: WebGL shaders failed, using the 2D core.", e);
    const fresh = canvas.cloneNode(false); canvas.replaceWith(fresh); import("./core2d.js"); return;
  }

  // ---------- matrices (column-major, as WebGL expects) ----------
  const persp = (fovy, asp, n, f) => { const t = 1 / Math.tan(fovy / 2), nf = 1 / (n - f); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]; };
  const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
  const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
  const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
  const trans = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const scl = (k) => [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1];
  // camera at (0, 0.35, 6.6) looking at the centre (a little further back than the original, so the ring fits)
  const VIEW = mul(rotX(Math.atan2(0.35, 6.6)), trans(0, -0.35, -6.6));

  let W = 0, H = 0, dpr = 1;
  // the phone page (m.html): sharper canvas, and point sizes that don't double up with the pixel ratio (H is
  // already in device pixels), which made the flame soft and blurry on a phone. The PC (ratio 1) is unchanged.
  const PHONE = document.body.classList.contains("phone");
  function resize() {
    const r = canvas.getBoundingClientRect(); dpr = Math.min(window.devicePixelRatio || 1, PHONE ? 4 : 2);   // phones are 3x screens: draw at their sharpness
    W = Math.max(1, Math.round(r.width * dpr)); H = Math.max(1, Math.round(r.height * dpr));
    canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H);
    if (!running) draw(performance.now());
  }
  new ResizeObserver(resize).observe(canvas);

  // mouse parallax
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  const mouse = { x: 9, y: 9, k: 0, tk: 0, last: 0 };
  window.addEventListener("mousemove", (e) => {
    look.tx = (e.clientX / innerWidth - .5) * 1.1; look.ty = (e.clientY / innerHeight - .5) * .8;
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1; mouse.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
    mouse.tk = Math.abs(mouse.x) < 1.2 && Math.abs(mouse.y) < 1.2 ? 1 : 0; mouse.last = performance.now();
  }, { passive: true });
  document.addEventListener("mouseleave", () => { mouse.tk = 0; });

  let t = 0, last = performance.now(), running = false, spin = 0;
  function draw(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
    const state = document.body.dataset.page === "amaterasu" ? "amaterasu" : document.body.dataset.state in PAL ? document.body.dataset.state : "idle";
    const tgt = PAL[state];
    const k = 1 - Math.pow(.015, dt);                 // colour and activity ease, about 0.2 s
    for (const key of ["cold", "hot", "white", "f0", "f1", "f2"]) for (let i = 0; i < 3; i++) cur[key][i] += (tgt[key][i] - cur[key][i]) * k;
    cur.shimmer += (tgt.shimmer - cur.shimmer) * k; cur.act += (tgt.act - cur.act) * k;
    let lvl = Math.max(0, Math.min(1, window.pyrexLevel || 0));
    if (state === "speaking" && lvl < .02) lvl = .3 + .3 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1)); // browser voice has no level
    cur.audio += (lvl - cur.audio) * (1 - Math.pow(.001, dt));
    look.x += (look.tx - look.x) * (1 - Math.pow(.08, dt)); look.y += (look.ty - look.y) * (1 - Math.pow(.08, dt));
    if (now - mouse.last > 2500) mouse.tk = 0;                     // the field relaxes when the pointer rests
    mouse.k += (mouse.tk - mouse.k) * (1 - Math.pow(.01, dt));
    spin += dt * (.08 + cur.act * .25);

    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.disable(gl.DEPTH_TEST);
    const P = persp(42 * Math.PI / 180, W / H, .1, 100);
    // each layer leans by a different amount (near layers more), so the reactor shows its depth as the pointer moves
    const mf = window.pyrexMotion ?? 1;   // Settings → Motion
    const lean = (d0) => { const d = d0 * mf; return mul(VIEW, mul(trans(look.x * .2 * d, -look.y * .14 * d, 0), mul(rotX(look.y * .32 * d + Math.sin(t * .2) * .03), rotY(look.x * .45 * d)))); };   // gentle (owner, Dec 3: less movement)
    const scene = lean(1);
    // shake a little in error
    const jit = state === "error" ? [Math.sin(t * 6.1) * .006, Math.cos(t * 4.7) * .005] : [0, 0];   // a slow tremor, not a fast shake (a fast one read as lag)
    const base = mul(trans(jit[0], jit[1], 0), scene);
    const models = {
      dust: mul(mul(trans(jit[0], jit[1], 0), lean(.35)), rotY(spin * .1)),
      skeleton: mul(mul(trans(jit[0], jit[1], 0), lean(.7)), mul(rotY(-spin * .6), rotX(spin * .3))),
      shell: mul(base, rotY(spin)),
      ring: mul(mul(trans(jit[0], jit[1], 0), lean(1.45)), mul(rotX(.42 + look.y * .25), rotZ(-.14 - look.x * .2))),
      nucleus: mul(base, rotY(spin * 1.4)),
      // stands upright; leans only with the view. Asleep it burns low; waking, it bursts past full size and settles (sleep.js)
      flame: (() => { const sk = window.pyrexSleepK || 0, fs = Math.max(.35, 1 - .5 * sk); return mul(base, mul(trans(0, -.62, 0), mul(scl(fs), trans(0, .62, 0)))); })(),
    };
    const scale = H / 1150;                             // point sizes follow the canvas size
    // (the nucleus cloud is built but not drawn: Pyrex's particle flame is the heart now)
    const passes = [["dust", 0], ["skeleton", 0], ["ring", 1], ["shell", 1], ["shell", 0], ["ring", 0], ["flame", 1], ["flame", 0]];
    for (const [name, glow] of passes) {
      if (window.__coreOnly && name !== window.__coreOnly) continue;   // tuning aid: draw one layer
      const l = L[name], pr = l.prog; gl.useProgram(pr.p); gl.uniform1f(pr.u.uGlow, glow * (0.8 + cur.audio * 0.6));
      gl.uniformMatrix4fv(pr.u.uP, false, P); gl.uniformMatrix4fv(pr.u.uMV, false, models[name]);
      gl.uniform1f(pr.u.uTime, t); gl.uniform1f(pr.u.uAct, cur.act); gl.uniform1f(pr.u.uAudio, cur.audio); gl.uniform1f(pr.u.uScale, PHONE ? scale : scale * dpr);
      gl.uniform3fv(pr.u.uCold, cur.cold); gl.uniform3fv(pr.u.uHot, cur.hot); gl.uniform3fv(pr.u.uWhite, cur.white); gl.uniform3fv(pr.u.uF0, cur.f0); gl.uniform3fv(pr.u.uF1, cur.f1); gl.uniform3fv(pr.u.uF2, cur.f2); gl.uniform1f(pr.u.uShimmer, cur.shimmer); gl.uniform3f(pr.u.uMouse, mouse.x, mouse.y, mouse.k);
      gl.bindBuffer(gl.ARRAY_BUFFER, l.b); gl.enableVertexAttribArray(pr.aPos); gl.vertexAttribPointer(pr.aPos, 3, gl.FLOAT, false, 0, 0);
      if (pr.aSeed >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, l.s); gl.enableVertexAttribArray(pr.aSeed); gl.vertexAttribPointer(pr.aSeed, 1, gl.FLOAT, false, 0, 0); }
      gl.drawArrays(l.mode, 0, l.n);
    }
  }
  function loop(now) { if (!running) return; draw(now); requestAnimationFrame(loop); }
  function go() { if (running || still.matches || document.hidden) return; running = true; last = performance.now(); requestAnimationFrame(loop); }
  function halt() { running = false; }
  document.addEventListener("visibilitychange", () => document.hidden ? halt() : go());
  still.addEventListener("change", () => { if (still.matches) { halt(); draw(performance.now()); } else go(); });
  new MutationObserver(() => { if (still.matches) { for (let i = 0; i < 40; i++) draw(last + 50); } }).observe(document.body, { attributes: true, attributeFilter: ["data-state"] });
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); halt(); });
  resize(); go();
}
