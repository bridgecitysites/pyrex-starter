// From the Bridge City control centre (skills-library/projects/control-centre/page/cc-map.js, our own code), unchanged.
// Map data: Natural Earth (public domain) and OpenStreetMap contributors (ODbL) via OpenMapTiles/OpenFreeMap; see hud/geo/README.md.
/* cc-map.js: the control centre's map engine. A rotating globe you can drill down, level by level, to one city.

   Techniques borrowed from game and map engines, for memory and smoothness:
   - Progressive level of detail: every line is stored once, with a level per vertex; the zoom decides which
     vertices draw, so a country border costs a few dozen points at globe scale and full detail up close.
   - Streaming: each zoom level's data loads only when the camera gets near it, and an LRU budget can release
     layers you have flown away from.
   - Typed arrays of unit vectors: projecting a vertex is a 3x3 multiply, with no trigonometry per frame.
   - Culling: features and line pieces outside the view box, or on the far side of the globe, are skipped
     (data comes grouped in grid cells, like terrain chunks).
   - One GPU draw for the globe: a shader ray-casts the sphere and samples a texture baked once.
   - Dirty-flag rendering: nothing redraws unless the camera, the data or the pointer changed; the loop sleeps
     when idle, off-screen or in a hidden tab. Device pixel ratio is capped at 2.
   - Progressive refinement: coarser detail and no labels while moving, full detail once it settles.
   - Sprites and a label grid: pins are pre-rendered once and stamped; labels claim cells so none overlap.

   window.CCMap.create(el, {dash, levels}) returns {update(), destroy()}. It reads datasets through dash.data
   only: places (pins), geo_world (globe), and on demand geo_na, geo_prov and geo_city. */
(function () {
  'use strict';

  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;
  const R_EARTH = 6371008.8;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const now = () => performance.now();
  const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
  const asJSON = (v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return null; } };
  const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const C = {
    bg0: '#04060a', bg1: '#0b1016', land: '#111820', land2: '#16202b', landHi: '#1d2a37',
    border: 'rgba(126,166,201,0.55)', border2: 'rgba(126,166,201,0.24)', grid: 'rgba(126,166,201,0.07)',
    water: '#05080c', river: 'rgba(126,166,201,0.45)', red: '#ff4d5e', redDeep: '#c8102e', redGlow: 'rgba(255,34,52,0.55)',
    amber: '#e0a526', amberFill: 'rgba(224,165,38,0.16)', steel: '#7ea6c9', bone: '#ece6d6', muted: '#8c95a2',
    dim: '#5b636e', gun: '#6d7885', mono: '"CC Mono", "Share Tech Mono", ui-monospace, monospace',
  };

  // ---------- decoding: polylines and levels into typed arrays, once per dataset ----------

  function decodeInto(str, lon, lat) {
    let i = 0, la = 0, lo = 0;
    const n = str.length;
    while (i < n) {
      let b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32 && i < n);
      la += (res & 1) ? ~(res >> 1) : (res >> 1);
      shift = 0; res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32 && i < n);
      lo += (res & 1) ? ~(res >> 1) : (res >> 1);
      lat.push(la / 1e5);
      lon.push(lo / 1e5);
    }
  }

  function unit(lon, lat) {
    const L = lon * D2R, P = lat * D2R, c = Math.cos(P);
    return [c * Math.cos(L), c * Math.sin(L), Math.sin(P)];
  }

  function buildLayer(rows) {
    const arcRows = rows.filter((r) => r.t === 'a').sort((a, b) => num(a.s, 0) - num(b.s, 0));
    const lonA = [], latA = [], lvA = [], starts = [], lens = [];
    for (const r of arcRows) {
      const polys = String(r.c || '').split(' '), lvls = String(r.l || '').split(' ');
      for (let j = 0; j < polys.length; j++) {
        const s0 = lonA.length;
        if (polys[j]) decodeInto(polys[j], lonA, latA);
        const lv = lvls[j] || '';
        for (let q = 0; q < lonA.length - s0; q++) lvA.push(q < lv.length ? lv.charCodeAt(q) - 48 : 74);
        starts.push(s0);
        lens.push(lonA.length - s0);
      }
    }
    const n = lonA.length;
    const xyz = new Float32Array(n * 3), ll = new Float32Array(n * 2), lv = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const L = lonA[i] * D2R, P = latA[i] * D2R, c = Math.cos(P);
      xyz[3 * i] = c * Math.cos(L); xyz[3 * i + 1] = c * Math.sin(L); xyz[3 * i + 2] = Math.sin(P);
      ll[2 * i] = lonA[i]; ll[2 * i + 1] = latA[i]; lv[i] = lvA[i];
    }
    const na = starts.length, abb = new Float32Array(na * 4);
    for (let a = 0; a < na; a++) {
      let w = 999, s = 999, e = -999, nn = -999;
      for (let i = starts[a]; i < starts[a] + lens[a]; i++) {
        const x = ll[2 * i], y = ll[2 * i + 1];
        if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > nn) nn = y;
      }
      abb[4 * a] = w; abb[4 * a + 1] = s; abb[4 * a + 2] = e; abb[4 * a + 3] = nn;
    }
    const feats = [], pts = [];
    for (const r of rows) {
      if (r.t === 'f') {
        const bb = (asJSON(r.bb) || [-180, -90, 180, 90]).map(Number);
        const ct = asJSON(r.ct);
        const cv = unit((bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2);
        const rad = Math.min(Math.PI, Math.hypot((bb[2] - bb[0]) * Math.cos(((bb[1] + bb[3]) / 2) * D2R), bb[3] - bb[1]) * D2R / 2);
        feats.push({ id: String(r.id ?? ''), name: r.name ? String(r.name) : '', k: String(r.k || ''), p: r.p ? String(r.p) : '',
          g: r.g === 'L' ? 'L' : 'P', r: asJSON(r.r) || [], bb, ct: Array.isArray(ct) ? ct.map(Number) : null, cv, rad, ar: num(r.ar, 0) });
      } else if (r.t === 'pt') {
        const lon = num(r.lon, NaN), lat = num(r.lat, NaN);
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
        pts.push({ name: String(r.name || ''), k: String(r.k || ''), lon, lat, rk: num(r.rk, 20), ang: num(r.ang, 0), v: unit(lon, lat) });
      }
    }
    pts.sort((a, b) => a.rk - b.rk);
    return { xyz, ll, lv, starts: Int32Array.from(starts), lens: Int32Array.from(lens), abb, feats, pts, vertices: n };
  }

  // ---------- geometry helpers ----------

  function ringContains(layer, ring, lon, lat) {
    let inside = false, px = NaN, py = NaN, fx = NaN, fy = NaN, first = true;
    const ll = layer.ll;
    const step = (x, y) => {
      if (first) { fx = x; fy = y; first = false; }
      else if ((py > lat) !== (y > lat) && lon < ((x - px) * (lat - py)) / (y - py) + px) inside = !inside;
      px = x; py = y;
    };
    for (const ref of ring) {
      const a = ref >= 0 ? ref : ~ref, s = layer.starts[a], n = layer.lens[a];
      if (ref >= 0) for (let i = s; i < s + n; i++) step(ll[2 * i], ll[2 * i + 1]);
      else for (let i = s + n - 1; i >= s; i--) step(ll[2 * i], ll[2 * i + 1]);
    }
    if (!first) step(fx, fy);
    return inside;
  }

  function featureContains(layer, f, lon, lat) {
    const bb = f.bb;
    if (lon < bb[0] || lon > bb[2] || lat < bb[1] || lat > bb[3] || f.g !== 'P') return false;
    for (const poly of f.r) {
      if (!poly.length || !ringContains(layer, poly[0], lon, lat)) continue;
      let hole = false;
      for (let h = 1; h < poly.length; h++) if (ringContains(layer, poly[h], lon, lat)) { hole = true; break; }
      if (!hole) return true;
    }
    return false;
  }

  const boxHit = (a, b) => !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);

  // ---------- camera: orthographic, any zoom from the whole globe to a street ----------

  function Camera() {
    this.lon = -96; this.lat = 38; this.k = 300; this.cx = 0; this.cy = 0;
    this.update();
  }
  Camera.prototype.update = function () {
    const L = this.lon * D2R, P = this.lat * D2R, sl = Math.sin(L), cl = Math.cos(L), sp = Math.sin(P), cp = Math.cos(P);
    this.e = [-sl, cl, 0];
    this.n = [-sp * cl, -sp * sl, cp];
    this.f = [cp * cl, cp * sl, sp];
  };
  Camera.prototype.project = function (v) {
    const e = this.e, n = this.n, f = this.f;
    const X = v[0] * e[0] + v[1] * e[1] + v[2] * e[2], Y = v[0] * n[0] + v[1] * n[1] + v[2] * n[2], Z = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
    return [this.cx + this.k * X, this.cy - this.k * Y, Z];
  };
  Camera.prototype.invert = function (sx, sy) {
    const X = (sx - this.cx) / this.k, Y = (this.cy - sy) / this.k, r2 = X * X + Y * Y;
    if (r2 > 1) return null;
    const Z = Math.sqrt(1 - r2), e = this.e, n = this.n, f = this.f;
    const x = X * e[0] + Y * n[0] + Z * f[0], y = X * e[1] + Y * n[1] + Z * f[1], z = X * e[2] + Y * n[2] + Z * f[2];
    return [Math.atan2(y, x) * R2D, Math.asin(clamp(z, -1, 1)) * R2D];
  };

  function viewBox(cam, W, H) {
    let w = 999, s = 999, e = -999, n = -999;
    for (const [fx, fy] of [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5], [0.5, 0.5]]) {
      const p = cam.invert(fx * W, fy * H);
      if (!p) return null;
      if (p[0] < w) w = p[0]; if (p[0] > e) e = p[0]; if (p[1] < s) s = p[1]; if (p[1] > n) n = p[1];
    }
    if (e - w > 180) return null;
    const pad = Math.max(e - w, n - s) * 0.08;
    return [w - pad, s - pad, e + pad, n + pad];
  }

  function fitK(bb, W, H, margin) {
    const midLat = ((bb[1] + bb[3]) / 2) * D2R;
    const aw = Math.max(1e-6, (bb[2] - bb[0]) * D2R * Math.cos(midLat)), ah = Math.max(1e-6, (bb[3] - bb[1]) * D2R);
    return Math.min(W / aw, H / ah) * (margin || 0.86);
  }

  // ---------- the globe on the GPU ----------

  const VS = 'attribute vec2 a;varying vec2 v;uniform vec2 r;void main(){v=vec2((a.x*0.5+0.5)*r.x,(0.5-a.y*0.5)*r.y);gl_Position=vec4(a,0.0,1.0);}';
  const FS = [
    'precision highp float;varying vec2 v;uniform vec2 c;uniform float k,t,al;uniform vec3 e,n,f;uniform sampler2D tx;',
    'void main(){vec2 p=(v-c)/k;p.y=-p.y;float r2=dot(p,p);',
    'if(r2>1.0){float d=sqrt(r2)-1.0;float g=exp(-d*7.0)*0.6+exp(-d*28.0)*0.5;vec3 col=mix(vec3(0.78,0.06,0.18),vec3(0.49,0.65,0.79),0.18)*g;gl_FragColor=vec4(col*al,g*al);return;}',
    'float z=sqrt(1.0-r2);vec3 w=p.x*e+p.y*n+z*f;float lon=atan(w.y,w.x);float lat=asin(clamp(w.z,-1.0,1.0));',
    'vec4 s=texture2D(tx,vec2(lon/6.2831853+0.5,0.5-lat/3.1415927));',
    'float dif=clamp(dot(vec3(p.x,p.y,z),normalize(vec3(-0.45,0.55,0.7))),0.0,1.0);float rim=pow(1.0-z,2.6);',
    'float scan=0.9+0.1*sin((v.y+t*36.0)*1.15);',
    'vec3 col=s.rgb*(0.42+0.8*dif)*scan+vec3(0.85,0.05,0.16)*rim*0.85+vec3(0.49,0.65,0.79)*pow(1.0-z,9.0)*0.5;',
    'gl_FragColor=vec4(col*al,al);}',
  ].join('');

  function GlobeGL(canvas) {
    let gl = null;
    try { gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: false }); } catch (e) { gl = null; }
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const U = {};
    for (const name of ['r', 'c', 'k', 't', 'al', 'e', 'n', 'f', 'tx']) U[name] = gl.getUniformLocation(prog, name);
    const tex = gl.createTexture();
    let hasTex = false, lost = false;
    canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); lost = true; });
    return {
      get ok() { return !lost; },
      setTexture(src) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        hasTex = true;
      },
      draw(cam, dpr, t, alpha) {
        const w = canvas.width, h = canvas.height;
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!hasTex || alpha <= 0) return;
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        const loc = gl.getAttribLocation(prog, 'a');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        gl.uniform2f(U.r, w, h);
        gl.uniform2f(U.c, cam.cx * dpr, cam.cy * dpr);
        gl.uniform1f(U.k, cam.k * dpr);
        gl.uniform1f(U.t, t);
        gl.uniform1f(U.al, alpha);
        gl.uniform3fv(U.e, cam.e); gl.uniform3fv(U.n, cam.n); gl.uniform3fv(U.f, cam.f);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(U.tx, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      destroy() { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); },
    };
  }

  // The globe's texture: an equirectangular map baked once from the world layer.
  function bakeTexture(world, marketIds) {
    const W = 2048, H = 1024, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#0c1219'); grd.addColorStop(0.5, '#060a0f'); grd.addColorStop(1, '#0c1219');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(126,166,201,0.11)'; g.lineWidth = 1.2;
    g.beginPath();
    for (let lon = -180; lon <= 180; lon += 15) { const x = ((lon + 180) / 360) * W; g.moveTo(x, 0); g.lineTo(x, H); }
    for (let lat = -75; lat <= 75; lat += 15) { const y = ((90 - lat) / 180) * H; g.moveTo(0, y); g.lineTo(W, y); }
    g.stroke();
    const X = (lon) => ((lon + 180) / 360) * W, Y = (lat) => ((90 - lat) / 180) * H;
    const ll = world.ll;
    const tracePoly = (poly, off) => {
      for (const ring of poly) {
        let first = true, prev = 0, shift = 0;
        const step = (lon, lat) => {
          if (!first && Math.abs(lon - prev) > 180) shift += lon < prev ? 360 : -360;
          prev = lon;
          const x = X(lon + shift) + off, y = Y(lat);
          if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y);
        };
        for (const ref of ring) {
          const a = ref >= 0 ? ref : ~ref, s = world.starts[a], n = world.lens[a];
          if (ref >= 0) for (let i = s; i < s + n; i++) step(ll[2 * i], ll[2 * i + 1]);
          else for (let i = s + n - 1; i >= s; i--) step(ll[2 * i], ll[2 * i + 1]);
        }
        g.closePath();
      }
    };
    const pass = (filter, fill, stroke, lw) => {
      g.beginPath();
      for (const f of world.feats) if (filter(f)) for (const poly of f.r) for (const off of [-W, 0, W]) tracePoly(poly, off);
      if (fill) { g.fillStyle = fill; g.fill('evenodd'); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); }
    };
    pass(() => true, '#18222d', null, 0);
    pass((f) => marketIds.has(f.id), 'rgba(224,165,38,0.34)', null, 0);
    pass(() => true, null, 'rgba(126,166,201,0.62)', 1.6);
    pass((f) => marketIds.has(f.id), null, 'rgba(240,190,80,0.95)', 2.4);
    return c;
  }

  // ---------- sprites and labels ----------

  function makeSprite(size, dpr, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(size * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    draw(g, size);
    return c;
  }

  function sprites(dpr) {
    const pin = (core, glow, hollow) => makeSprite(26, dpr, (g, s) => {
      const r = s / 2;
      const gr = g.createRadialGradient(r, r, 0, r, r, r);
      gr.addColorStop(0, glow); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.translate(r, r); g.rotate(Math.PI / 4);
      if (hollow) { g.strokeStyle = core; g.lineWidth = 1.6; g.strokeRect(-4.5, -4.5, 9, 9); }
      else { g.fillStyle = core; g.fillRect(-4.5, -4.5, 9, 9); g.strokeStyle = 'rgba(4,6,10,0.9)'; g.lineWidth = 1.2; g.strokeRect(-4.5, -4.5, 9, 9); }
    });
    return {
      call: pin('#9cc3e4', 'rgba(126,166,201,0.55)', false),
      flagged: pin('#8c95a2', 'rgba(109,120,133,0.35)', false),
      drafted: pin('#ff4d5e', 'rgba(255,34,52,0.65)', false),
      contacted: pin('#63b98a', 'rgba(99,185,138,0.55)', false),
      approx: pin('#9cc3e4', 'rgba(126,166,201,0.35)', true),
    };
  }

  function LabelGrid(W, H) {
    this.c = 10; this.cols = Math.max(1, Math.ceil(W / 10)); this.rows = Math.max(1, Math.ceil(H / 10));
    this.g = new Uint8Array(this.cols * this.rows);
  }
  LabelGrid.prototype.claim = function (x0, y0, x1, y1) {
    const c = this.c, a = Math.max(0, Math.floor(x0 / c)), b = Math.min(this.cols - 1, Math.floor(x1 / c));
    const d = Math.max(0, Math.floor(y0 / c)), e = Math.min(this.rows - 1, Math.floor(y1 / c));
    if (a > b || d > e) return false;
    for (let y = d; y <= e; y++) for (let x = a; x <= b; x++) if (this.g[y * this.cols + x]) return false;
    for (let y = d; y <= e; y++) for (let x = a; x <= b; x++) this.g[y * this.cols + x] = 1;
    return true;
  };

  // ---------- the map ----------

  const LEVELS = ['globe', 'continent', 'country', 'province', 'city'];
  const TARGETS = {
    continent: { bb: [-150, 14, -55, 70], lon: -100, lat: 47 },
    country: { bb: [-136, 42, -55, 69], lon: -98, lat: 57 },
    province: { bb: [-110.2, 48.8, -101.2, 60.2], lon: -105.7, lat: 54.4 },
    city: { bb: [-106.83, 52.065, -106.50, 52.235], lon: -106.662, lat: 52.142 },
  };
  const LAYER_FOR = { geo_na: 'continent', geo_prov: 'province', geo_city: 'city' };
  const BUDGET = 160000; // vertices kept decoded before far layers are released

  function create(el, opts) {
    const dash = opts.dash;
    const doc = el.ownerDocument;
    el.replaceChildren();
    const mk = (tag, cls) => { const n = doc.createElement(tag); if (cls) n.className = cls; return n; };
    const glCanvas = mk('canvas', 'k-map-gl'), base = mk('canvas', 'k-map-base'), over = mk('canvas', 'k-map-over');
    const tip = mk('div', 'k-map-tip'), card = mk('div', 'k-map-card'), status = mk('p', 'k-map-status'), marks = mk('div', 'k-sr');
    tip.hidden = true; card.hidden = true; status.hidden = true;
    for (const c of [glCanvas, base, over]) c.setAttribute('aria-hidden', 'true');
    el.append(glCanvas, base, over, tip, card, status, marks);
    const bctx = base.getContext('2d'), octx = over.getContext('2d');
    const globe = GlobeGL(glCanvas);
    if (!globe) glCanvas.style.display = 'none';

    const cam = new Camera();
    const S = {
      W: 0, H: 0, dpr: 1, layers: {}, lastUse: {}, requested: {}, world: null, worldKey: null, places: [], placesKey: null,
      levelK: {}, level: 'globe', hover: null, selected: null, armed: false, dragging: null, pointers: new Map(),
      flight: null, idleAt: now(), coarseUntil: 0, dirty: true, raf: 0, visible: true, onScreen: true, destroyed: false,
      sprites: null, spriteDpr: 0, texReady: false, marketIds: new Set(), autoSpin: !reduced(), t0: now(),
    };

    // ---- data streaming ----
    const markOf = (id) => {
      if (S.requested[id]) return;
      S.requested[id] = true;
      const m = mk('span');
      m.setAttribute('data-source', id);
      marks.append(m);
    };
    const pull = (id) => {
      markOf(id);
      const d = dash.data(id);
      if (!d || d.status !== 'ok' || !Array.isArray(d.data)) return d ? d.status : 'missing';
      if (S.layers[id] && S.layers[id].src === d.data) { S.lastUse[id] = now(); return 'ok'; }
      S.layers[id] = buildLayer(d.data);
      S.layers[id].src = d.data;
      S.lastUse[id] = now();
      S.dirty = true;
      evict(id);
      return 'ok';
    };
    const evict = (keep) => {
      let total = Object.values(S.layers).reduce((s, l) => s + l.vertices, 0);
      const order = Object.keys(S.layers).filter((id) => id !== keep && id !== 'geo_world').sort((a, b) => S.lastUse[a] - S.lastUse[b]);
      for (const id of order) {
        if (total <= BUDGET) break;
        if (needed(id)) continue;
        total -= S.layers[id].vertices;
        delete S.layers[id];
      }
    };
    const needed = (id) => {
      const lk = S.levelK;
      if (!lk.city) return false;
      // Each layer streams in a little before its level is reached, and only then.
      if (id === 'geo_na') return cam.k > lk.globe * 1.12 && cam.k < lk.city * 0.35;
      if (id === 'geo_prov') return cam.k > lk.province * 0.35 && cam.k < lk.city * 0.6;
      if (id === 'geo_city') return cam.k > lk.city * 0.06;
      return false;
    };

    const readBase = () => {
      const w = dash.data('geo_world');
      if (w && w.status === 'ok' && Array.isArray(w.data) && S.worldKey !== w.data) {
        S.world = buildLayer(w.data);
        S.worldKey = w.data;
        S.texReady = false;
      }
      const p = dash.data('places');
      if (p && p.status === 'ok' && Array.isArray(p.data) && S.placesKey !== p.data) {
        S.placesKey = p.data;
        S.places = p.data.map((r) => ({ ...r, lat: num(r.lat, NaN), lon: num(r.lon, NaN), count: num(r.count, 0) }));
        S.marketIds = new Set(S.places.filter((r) => r.kind === 'market').map((r) => String(r.niche)));
        S.hasHQ = S.places.some((r) => r.kind === 'hq');
        for (const r of S.places) if (Number.isFinite(r.lat) && Number.isFinite(r.lon)) r.v = unit(r.lon, r.lat);
        for (const r of S.places) if (r.kind === 'market' && Number.isFinite(+r.clat) && Number.isFinite(+r.clon)) r.cv = unit(+r.clon, +r.clat);
        S.texReady = false;
      }
      if (S.world && !S.texReady && globe) {
        globe.setTexture(bakeTexture(S.world, S.marketIds));
        S.texReady = true;
      }
      S.dirty = true;
    };

    // ---- size ----
    const resize = () => {
      const r = el.getBoundingClientRect();
      const W = Math.max(200, Math.round(r.width)), H = Math.max(200, Math.round(r.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (W === S.W && H === S.H && dpr === S.dpr) return;
      const first = !S.W;
      S.W = W; S.H = H; S.dpr = dpr;
      for (const c of [glCanvas, base, over]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      cam.cx = W / 2; cam.cy = H / 2;
      const m = Math.min(W, H);
      S.levelK = {
        globe: m * 0.42,
        continent: fitK(TARGETS.continent.bb, W, H),
        country: fitK(TARGETS.country.bb, W, H),
        province: fitK(TARGETS.province.bb, W, H),
        city: fitK(TARGETS.city.bb, W, H),
      };
      if (first) cam.k = S.levelK.globe;
      cam.update();
      if (S.spriteDpr !== dpr) { S.sprites = sprites(dpr); S.spriteDpr = dpr; }
      S.dirty = true;
    };

    const levelOf = (k) => {
      let best = 'globe', bd = Infinity;
      for (const L of LEVELS) { const d = Math.abs(Math.log(k / S.levelK[L])); if (d < bd) { bd = d; best = L; } }
      return best;
    };

    // ---- the camera's moves ----
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const flyTo = (lon, lat, k, ms) => {
      if (reduced()) ms = 0;
      S.flight = { from: [cam.lon, cam.lat, Math.log(cam.k)], to: [lon, lat, Math.log(clamp(k, S.levelK.globe * 0.7, S.levelK.city * 14))], t0: now(), ms: ms || 1300 };
      if (S.flight.to[0] - S.flight.from[0] > 180) S.flight.from[0] += 360;
      if (S.flight.from[0] - S.flight.to[0] > 180) S.flight.from[0] -= 360;
      S.autoSpin = false;
      wake();
    };
    const goLevel = (L) => {
      if (L === 'globe') { flyTo(cam.lon, 25, S.levelK.globe, 1300); S.selected = null; S.autoSpin = !reduced(); S.idleAt = now(); return; }
      const t = TARGETS[L];
      if (!t) return;
      flyTo(t.lon, t.lat, S.levelK[L], 1400);
    };
    const zoomAt = (sx, sy, factor) => {
      const before = cam.invert(sx, sy);
      cam.k = clamp(cam.k * factor, S.levelK.globe * 0.7, S.levelK.city * 14);
      cam.update();
      const after = cam.invert(sx, sy);
      if (before && after) {
        cam.lon += before[0] - after[0];
        cam.lat = clamp(cam.lat + before[1] - after[1], -85, 85);
        cam.update();
      }
      S.coarseUntil = now() + 160;
      S.autoSpin = false;
      S.dirty = true;
      wake();
    };
    const pan = (dx, dy) => {
      const k = cam.k, cl = Math.max(0.2, Math.cos(cam.lat * D2R));
      cam.lon -= (dx / k) * R2D / cl;
      cam.lat = clamp(cam.lat + (dy / k) * R2D, -85, 85);
      cam.update();
      S.coarseUntil = now() + 160;
      S.dirty = true;
      wake();
    };

    // ---- hit testing (spatial: pins through a screen grid, regions through point-in-polygon) ----
    const visiblePins = () => {
      const out = [];
      const city = S.levelK.city;
      if (!city) return out;
      const pinsOn = toggled('leads');
      const pinLevel = cam.k >= city * 0.07;
      for (const r of S.places) {
        if (!r.v) continue;
        const isPin = r.kind === 'lead';
        if (isPin && (!pinsOn || !pinLevel)) continue;
        if (r.kind === 'service_area' && (!pinsOn || !pinLevel)) continue;
        if (r.kind === 'hq' && !toggled('hq')) continue;
        if (r.kind === 'unmapped' || r.kind === 'market') continue;
        const p = cam.project(r.v);
        if (p[2] <= 0.02 || p[0] < -30 || p[1] < -30 || p[0] > S.W + 30 || p[1] > S.H + 30) continue;
        out.push({ r, x: p[0], y: p[1] });
      }
      // Cluster pins that sit on top of each other (shared buildings, or zoomed out): a screen grid, 22 px cells.
      const cells = new Map(), groups = [];
      for (const it of out) {
        if (it.r.kind !== 'lead') { groups.push({ x: it.x, y: it.y, items: [it.r], kind: it.r.kind }); continue; }
        const key = Math.round(it.x / 22) + ':' + Math.round(it.y / 22);
        let g = cells.get(key);
        if (!g) { g = { x: 0, y: 0, items: [], kind: 'lead' }; cells.set(key, g); groups.push(g); }
        g.items.push(it.r); g.x += it.x; g.y += it.y;
      }
      for (const g of groups) if (g.kind === 'lead') { g.x /= g.items.length; g.y /= g.items.length; }
      return groups;
    };

    const pickRegion = (sx, sy) => {
      const ll = cam.invert(sx, sy);
      if (!ll) return null;
      const [lon, lat] = ll, k = cam.k, lk = S.levelK;
      const na = S.layers.geo_na;
      if (na && k >= lk.continent * 0.55 && k < lk.city * 0.3) {
        if (k >= lk.country * 0.7) for (const f of na.feats) if (f.k === 'province' && featureContains(na, f, lon, lat)) return { layer: na, f };
        for (const f of na.feats) if (f.k === 'country' && featureContains(na, f, lon, lat)) return { layer: na, f };
      }
      const prov = S.layers.geo_prov;
      if (prov && k >= lk.province * 0.5 && k < lk.city * 0.4) {
        let best = null, bd = 14;
        for (const p of prov.pts) {
          const q = cam.project(p.v);
          const d = Math.hypot(q[0] - sx, q[1] - sy);
          if (q[2] > 0 && d < bd) { bd = d; best = p; }
        }
        if (best) return { pt: best };
      }
      if (S.world && k < lk.continent * 0.55) for (const f of S.world.feats) if (featureContains(S.world, f, lon, lat)) return { layer: S.world, f };
      return null;
    };

    const pickPin = (sx, sy) => {
      let best = null, bd = 16;
      for (const g of S.lastPins || []) {
        const d = Math.hypot(g.x - sx, g.y - sy);
        if (d < bd) { bd = d; best = g; }
      }
      return best;
    };

    // ---- toggles live in the page's own buttons (aria-pressed) ----
    const toggled = (name) => {
      const b = doc.querySelector('.k-map-toggle[data-layer="' + name + '"]');
      return !b || b.getAttribute('aria-pressed') !== 'false';
    };

    // ---- drawing ----
    const P = {};
    const setP = (T) => {
      P.e0 = cam.e[0]; P.e1 = cam.e[1]; P.e2 = cam.e[2]; P.n0 = cam.n[0]; P.n1 = cam.n[1]; P.n2 = cam.n[2];
      P.f0 = cam.f[0]; P.f1 = cam.f[1]; P.f2 = cam.f[2]; P.k = cam.k; P.cx = cam.cx; P.cy = cam.cy; P.T = T;
    };
    const lodT = (coarse) => 2 * Math.log2((R_EARTH / cam.k) * (coarse ? 2.2 : 0.75)) + 20;

    const addLines = (ctx, layer, lines, closed, vb) => {
      const xyz = layer.xyz, lv = layer.lv, abb = layer.abb;
      const { e0, e1, e2, n0, n1, n2, f0, f1, f2, k, cx, cy, T } = P;
      for (const line of lines) {
        let started = false, lx = 0, ly = 0;
        for (const ref of line) {
          const a = ref >= 0 ? ref : ~ref, s = layer.starts[a], n = layer.lens[a], last = s + n - 1;
          if (!closed && vb && (abb[4 * a + 2] < vb[0] || abb[4 * a] > vb[2] || abb[4 * a + 3] < vb[1] || abb[4 * a + 1] > vb[3])) { started = false; continue; }
          for (let q = 0; q < n; q++) {
            const i = ref >= 0 ? s + q : last - q;
            if (q !== 0 && q !== n - 1 && lv[i] < T) continue;
            const x = xyz[3 * i], y = xyz[3 * i + 1], z = xyz[3 * i + 2];
            let X = x * e0 + y * e1 + z * e2, Y = x * n0 + y * n1 + z * n2;
            if (x * f0 + y * f1 + z * f2 < 0) { const m = Math.sqrt(X * X + Y * Y) || 1; X /= m; Y /= m; }
            const sx = cx + k * X, sy = cy - k * Y;
            if (!started) { ctx.moveTo(sx, sy); started = true; lx = sx; ly = sy; }
            else if (q === n - 1 || Math.abs(sx - lx) + Math.abs(sy - ly) > 0.7) { ctx.lineTo(sx, sy); lx = sx; ly = sy; }
          }
        }
        if (closed && started) ctx.closePath();
      }
    };
    const inView = (f, vb) => {
      if (vb) return boxHit(f.bb, vb);
      const d = f.cv[0] * cam.f[0] + f.cv[1] * cam.f[1] + f.cv[2] * cam.f[2];
      return d > Math.cos(Math.min(Math.PI, Math.PI / 2 + f.rad));
    };
    const drawFeatures = (ctx, layer, filter, vb, style) => {
      ctx.beginPath();
      let any = false;
      for (const f of layer.feats) {
        if (!filter(f) || !inView(f, vb)) continue;
        any = true;
        if (f.g === 'P') for (const poly of f.r) addLines(ctx, layer, poly, true, vb);
        else addLines(ctx, layer, f.r, false, vb);
      }
      if (!any) return;
      if (style.fill) { ctx.fillStyle = style.fill; ctx.fill('evenodd'); }
      if (style.stroke) {
        ctx.strokeStyle = style.stroke; ctx.lineWidth = style.lw || 1; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        if (style.dash) ctx.setLineDash(style.dash);
        if (style.glow) { ctx.shadowColor = style.glow; ctx.shadowBlur = 8; }
        ctx.stroke();
        ctx.setLineDash([]); ctx.shadowBlur = 0;
      }
    };

    const drawVector = (coarse) => {
      const ctx = bctx, W = S.W, H = S.H, k = cam.k, lk = S.levelK;
      ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const grd = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.75);
      grd.addColorStop(0, C.bg1); grd.addColorStop(1, C.bg0);
      ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
      const vb = viewBox(cam, W, H);
      setP(lodT(coarse));
      const na = S.layers.geo_na, prov = S.layers.geo_prov, city = S.layers.geo_city;
      const naAlpha = clamp((lk.city * 0.3 - k) / (lk.city * 0.3 - lk.city * 0.14), 0, 1);
      // Until the continent layer has streamed in, the world layer stands in, so the map is never blank.
      if (!na && S.world && naAlpha > 0) {
        drawFeatures(ctx, S.world, () => true, vb, { fill: C.land, stroke: C.border, lw: 1 });
        if (toggled('markets')) drawFeatures(ctx, S.world, (f) => S.marketIds.has(f.id), vb, { fill: C.amberFill });
      }
      if (na && naAlpha > 0) {
        ctx.globalAlpha = naAlpha;
        drawFeatures(ctx, na, (f) => f.k === 'country', vb, { fill: C.land });
        if (toggled('markets')) drawFeatures(ctx, na, (f) => f.k === 'country' && (f.id === 'CAN' || f.id === 'USA'), vb, { fill: C.amberFill });
        drawFeatures(ctx, na, (f) => f.k === 'lake', vb, { fill: C.water });
        if (k >= lk.country * 0.55) drawFeatures(ctx, na, (f) => f.k === 'province', vb, { stroke: C.border2, lw: 0.9 });
        if (k >= lk.province * 0.35) drawFeatures(ctx, na, (f) => f.k === 'river', vb, { stroke: C.river, lw: 1 });
        drawFeatures(ctx, na, (f) => f.k === 'country', vb, { stroke: C.border, lw: 1.1 });
        if (toggled('markets') && k < lk.country * 1.6) drawFeatures(ctx, na, (f) => f.k === 'country' && (f.id === 'CAN' || f.id === 'USA'), vb, { stroke: 'rgba(240,190,80,0.75)', lw: 1.4 });
        if (k >= lk.country * 0.6) drawFeatures(ctx, na, (f) => f.id === 'CAN-SK', vb, { fill: 'rgba(200,16,46,0.10)', stroke: C.red, lw: 1.8, glow: C.redGlow });
        if (S.hover && S.hover.layer === na) drawFeatures(ctx, na, (f) => f === S.hover.f, vb, { fill: 'rgba(126,166,201,0.10)', stroke: C.bone, lw: 1.6 });
        ctx.globalAlpha = 1;
      }
      if (prov && k >= lk.province * 0.4 && k < lk.city * 0.6) {
        ctx.globalAlpha = clamp((lk.city * 0.6 - k) / (lk.city * 0.25), 0, 1);
        drawFeatures(ctx, prov, (f) => f.k === 'hw_primary', vb, { stroke: 'rgba(185,193,203,0.32)', lw: 0.9 });
        drawFeatures(ctx, prov, (f) => f.k === 'hw_trunk' || f.k === 'hw_motorway', vb, { stroke: 'rgba(224,165,38,0.55)', lw: 1.3 });
        ctx.globalAlpha = 1;
      }
      if (city && k >= lk.city * 0.08) {
        const a = clamp((k - lk.city * 0.08) / (lk.city * 0.1), 0, 1);
        ctx.globalAlpha = a;
        const z = k / lk.city;
        drawFeatures(ctx, city, (f) => f.k === 'city_boundary', vb, { fill: 'rgba(23,32,43,0.55)' });
        drawFeatures(ctx, city, (f) => f.k === 'water', vb, { fill: '#08111a', stroke: 'rgba(126,166,201,0.35)', lw: 0.8 });
        drawFeatures(ctx, city, (f) => f.k === 'waterway', vb, { stroke: 'rgba(126,166,201,0.5)', lw: 1.4 });
        if (!coarse || z > 1.5) {
          if (z > 0.55) drawFeatures(ctx, city, (f) => f.k === 'road_minor', vb, { stroke: 'rgba(140,149,162,' + clamp((z - 0.55) * 0.5, 0.05, 0.22).toFixed(3) + ')', lw: 0.6 });
          drawFeatures(ctx, city, (f) => f.k === 'road_tertiary', vb, { stroke: 'rgba(140,149,162,0.35)', lw: 0.8 });
        }
        drawFeatures(ctx, city, (f) => f.k === 'road_rail', vb, { stroke: 'rgba(109,120,133,0.6)', lw: 0.9, dash: [3, 3] });
        drawFeatures(ctx, city, (f) => f.k === 'runway', vb, { fill: 'rgba(109,120,133,0.35)' });
        drawFeatures(ctx, city, (f) => f.k === 'road_secondary', vb, { stroke: 'rgba(185,193,203,0.5)', lw: 1.1 });
        drawFeatures(ctx, city, (f) => f.k === 'road_primary', vb, { stroke: 'rgba(236,230,214,0.62)', lw: 1.5 });
        drawFeatures(ctx, city, (f) => f.k === 'road_trunk' || f.k === 'road_motorway', vb, { stroke: 'rgba(224,165,38,0.8)', lw: 2.1 });
        drawFeatures(ctx, city, (f) => f.k === 'city_boundary', vb, { stroke: 'rgba(255,77,94,0.75)', lw: 1.3, dash: [6, 5] });
        ctx.globalAlpha = 1;
      }
      // Labels live on this layer (redrawn only when the view changes); pins claim their space first.
      if (!coarse) {
        const grid = new LabelGrid(W, H);
        for (const g of visiblePins()) grid.claim(g.x - 12, g.y - 12, g.x + (g.kind === 'hq' ? 150 : 12), g.y + 16);
        drawLabels(ctx, grid);
      }
      // Graticule over the far zooms keeps the motion readable.
      if (k < lk.province * 0.5) {
        ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.beginPath();
        for (let lon = -180; lon < 180; lon += 10) {
          let st = false;
          for (let lat = -80; lat <= 80; lat += 4) { const p = cam.project(unit(lon, lat)); if (p[2] <= 0) { st = false; continue; } if (!st) { ctx.moveTo(p[0], p[1]); st = true; } else ctx.lineTo(p[0], p[1]); }
        }
        for (let lat = -80; lat <= 80; lat += 10) {
          let st = false;
          for (let lon = -180; lon <= 180; lon += 4) { const p = cam.project(unit(lon, lat)); if (p[2] <= 0) { st = false; continue; } if (!st) { ctx.moveTo(p[0], p[1]); st = true; } else ctx.lineTo(p[0], p[1]); }
        }
        ctx.stroke();
      }
    };

    const drawLabels = (ctx, grid) => {
      const k = cam.k, lk = S.levelK;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const put = (text, x, y, font, color, pad) => {
        ctx.font = font;
        const w = ctx.measureText(text).width, h = 12;
        if (!grid.claim(x - w / 2 - pad, y - h / 2 - pad, x + w / 2 + pad, y + h / 2 + pad)) return false;
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(4,6,10,0.85)'; ctx.strokeText(text, x, y);
        ctx.fillStyle = color; ctx.fillText(text, x, y);
        return true;
      };
      const na = S.layers.geo_na;
      if (na && k >= lk.continent * 0.6 && k < lk.province * 0.9) {
        const showProv = k >= lk.country * 0.75;
        const items = na.feats.filter((f) => f.ct && (showProv ? f.k === 'province' : f.k === 'country') && f.ar > (showProv ? 0.5 : 4)).sort((a, b) => b.ar - a.ar);
        for (const f of items.slice(0, 60)) {
          const p = cam.project(unit(f.ct[0], f.ct[1]));
          if (p[2] <= 0.1 || p[0] < 0 || p[1] < 0 || p[0] > S.W || p[1] > S.H) continue;
          const name = f.k === 'province' ? f.name : f.name.toUpperCase();
          put(name, p[0], p[1], (f.id === 'CAN-SK' ? '600 ' : '') + '11px ' + C.mono, f.id === 'CAN-SK' ? C.red : f.k === 'country' ? C.muted : C.dim, 3);
        }
      }
      const prov = S.layers.geo_prov;
      if (prov && k >= lk.province * 0.5 && k < lk.city * 0.25) {
        const z = k / lk.province;
        for (const p0 of prov.pts) {
          if (p0.k === 'village' && z < 2.5) continue;
          if (p0.k === 'town' && z < 1.1) continue;
          const p = cam.project(p0.v);
          if (p[2] <= 0 || p[0] < 0 || p[1] < 0 || p[0] > S.W || p[1] > S.H) continue;
          const big = p0.k === 'city';
          if (!put(p0.name, p[0], p[1] - 11, (big ? '600 ' : '') + (big ? '11.5px ' : '10.5px ') + C.mono, big ? C.bone : C.muted, 2)) continue;
          ctx.fillStyle = big ? C.bone : C.muted;
          ctx.fillRect(p[0] - (big ? 2.5 : 1.5), p[1] - (big ? 2.5 : 1.5), big ? 5 : 3, big ? 5 : 3);
        }
      }
      const city = S.layers.geo_city;
      if (city && k >= lk.city * 0.55) {
        const z = k / lk.city;
        for (const p0 of city.pts) {
          if (p0.k === 'road_label') {
            if (z < 1.3 || p0.rk > (z > 2.6 ? 4 : 3)) continue;
            const p = cam.project(p0.v);
            if (p[2] <= 0 || p[0] < 0 || p[1] < 0 || p[0] > S.W || p[1] > S.H) continue;
            ctx.font = '10px ' + C.mono;
            const w = ctx.measureText(p0.name).width;
            if (!grid.claim(p[0] - w / 2 - 2, p[1] - 8, p[0] + w / 2 + 2, p[1] + 8)) continue;
            ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(-p0.ang * D2R);
            ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(4,6,10,0.85)'; ctx.strokeText(p0.name, 0, 0);
            ctx.fillStyle = 'rgba(224,165,38,0.85)'; ctx.fillText(p0.name, 0, 0);
            ctx.restore();
          } else {
            const p = cam.project(p0.v);
            if (p[2] <= 0 || p[0] < 0 || p[1] < 0 || p[0] > S.W || p[1] > S.H) continue;
            put(p0.name.toUpperCase(), p[0], p[1], '600 9.5px ' + C.mono, 'rgba(140,149,162,0.75)', 4);
          }
        }
      }
    };

    // ---- the holo layer at globe scale (Pyrex, Dec 3): instrument rings round the planet, a radar sweep,
    // data spikes rising from where we work, and tracking arcs from home base to Shop #1's markets.
    // Real places only: home base (Saskatoon, with its lead count) and the two countries Shop #1 sells to.
    const drawHolo = (ctx, t, A) => {
      const R = cam.k, cx = cam.cx, cy = cam.cy, tt = reduced() ? 0 : (t - S.t0) / 1000, TAU = Math.PI * 2;
      const st = (a) => 'rgba(160,200,235,' + (a * A).toFixed(3) + ')', am = (a) => 'rgba(224,165,38,' + (a * A).toFixed(3) + ')', rd = (a) => 'rgba(255,77,94,' + (a * A).toFixed(3) + ')';
      ctx.save(); ctx.lineWidth = 1;
      ctx.strokeStyle = st(.28); ctx.beginPath(); ctx.arc(cx, cy, R * 1.05, 0, TAU); ctx.stroke();
      // tick ring, turning slowly with labels every 30 degrees
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(tt * .04);
      for (let i = 0; i < 180; i++) { const a = i / 180 * TAU, L = i % 15 === 0 ? 10 : i % 5 === 0 ? 6 : 3, r0 = R * 1.12;
        ctx.strokeStyle = st(i % 15 === 0 ? .7 : .3); ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * (r0 + L), Math.sin(a) * (r0 + L)); ctx.stroke(); }
      ctx.restore();
      // segmented arcs turning the other way, two in amber
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-tt * .11);
      for (const [a0, len, amb] of [[0, .7, 1], [1.1, .25, 0], [1.7, 1.0, 0], [3.2, .4, 1], [4.0, 1.2, 0], [5.6, .3, 0]]) {
        ctx.strokeStyle = amb ? am(.75) : st(.5); ctx.lineWidth = amb ? 3 : 1.6; ctx.beginPath(); ctx.arc(0, 0, R * 1.22, a0, a0 + len); ctx.stroke(); }
      ctx.restore(); ctx.lineWidth = 1;
      ctx.setLineDash([2, 7]); ctx.strokeStyle = st(.3); ctx.beginPath(); ctx.arc(cx, cy, R * 1.3, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      // radar sweep on the tick ring
      const sw = (tt * .9) % TAU;
      for (let k2 = 0; k2 < 24; k2++) { ctx.strokeStyle = rd(.55 * (1 - k2 / 24)); ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(cx, cy, R * 1.165, sw - (k2 + 1) * .03, sw - k2 * .03); ctx.stroke(); }
      ctx.lineWidth = 1;
      // corner brackets: a target box round the planet
      const B2 = R * 1.38, bl = R * .14;
      ctx.strokeStyle = st(.55);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.beginPath(); ctx.moveTo(cx + sx * B2, cy + sy * (B2 - bl)); ctx.lineTo(cx + sx * B2, cy + sy * B2); ctx.lineTo(cx + sx * (B2 - bl), cy + sy * B2); ctx.stroke(); }
      // is a lifted point on the visible side (or out past the rim)?
      const seen = (v, lift) => { const p = cam.project([v[0] * lift, v[1] * lift, v[2] * lift]); return { p, ok: p[2] > 0 || Math.hypot(p[0] - cx, p[1] - cy) > R }; };
      const hq = S.places.find((r) => r.kind === 'hq' && r.v), markets = S.places.filter((r) => r.kind === 'market' && r.cv);
      // tracking arcs: home base to each market, lifted off the surface, with a signal moving along
      if (hq) for (const [mi, m] of markets.entries()) {
        const a = hq.v, b = m.cv, dot = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1), om = Math.acos(dot) || 1e-6, pts = [];
        for (let i = 0; i <= 40; i++) { const u = i / 40, s1 = Math.sin((1 - u) * om) / Math.sin(om), s2 = Math.sin(u * om) / Math.sin(om), lift = 1 + .16 * Math.sin(Math.PI * u);
          pts.push(seen([a[0] * s1 + b[0] * s2, a[1] * s1 + b[1] * s2, a[2] * s1 + b[2] * s2], lift)); }
        ctx.setLineDash([4, 4]); ctx.lineDashOffset = -tt * 12; ctx.strokeStyle = am(.8); ctx.lineWidth = 1.3; ctx.beginPath();
        let on = false; for (const q of pts) { if (q.ok) { if (on) ctx.lineTo(q.p[0], q.p[1]); else ctx.moveTo(q.p[0], q.p[1]); on = true; } else on = false; } ctx.stroke(); ctx.setLineDash([]);
        const f = pts[Math.floor(((tt * .35 + mi * .5) % 1) * 40)];
        if (f && f.ok) { ctx.fillStyle = am(1); ctx.shadowColor = am(.9); ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(f.p[0], f.p[1], 2.6, 0, TAU); ctx.fill(); ctx.shadowBlur = 0; }
      }
      // data spikes with labels at their tips
      const spike = (v, h, col, lines, side) => {
        const base = seen(v, 1), top = seen(v, 1 + h); if (!top.ok) return;
        const g = ctx.createLinearGradient(base.p[0], base.p[1], top.p[0], top.p[1]); g.addColorStop(0, col(.05)); g.addColorStop(1, col(.95));
        ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(base.ok ? base.p[0] : top.p[0], base.ok ? base.p[1] : top.p[1]); ctx.lineTo(top.p[0], top.p[1]); ctx.stroke();
        ctx.save(); ctx.translate(top.p[0], top.p[1]); ctx.rotate(Math.PI / 4); ctx.strokeStyle = col(1); ctx.lineWidth = 1.2; ctx.strokeRect(-4, -4, 8, 8); ctx.restore();
        const right = side ? side > 0 : top.p[0] >= cx, lx = top.p[0] + (right ? 14 : -14);
        ctx.strokeStyle = col(.6); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(top.p[0] + (right ? 5 : -5), top.p[1]); ctx.lineTo(lx, top.p[1] - 10); ctx.lineTo(lx + (right ? 70 : -70), top.p[1] - 10); ctx.stroke();
        ctx.textAlign = right ? 'left' : 'right'; ctx.textBaseline = 'bottom';
        lines.forEach((ln, i) => { ctx.font = (i ? '' : '600 ') + (i ? 9 : 10) + 'px ' + C.mono; ctx.fillStyle = i ? col(.85) : 'rgba(236,230,214,' + A.toFixed(3) + ')'; ctx.fillText(ln, lx, top.p[1] - 13 - (lines.length - 1 - i) * 12); });
      };
      for (const m of markets) spike(m.cv, .2, am, ['SHOP #1 · ' + String(m.name).toUpperCase(), 'MARKET · STORE NOT LIVE'], 1);
      const ST = window.pyrexBrand && window.pyrexBrand.starter;   // the starter edition: its person's own city
      if (hq) spike(hq.v, .34, rd, ST ? ['HOME BASE · ' + String(hq.name || '').toUpperCase(), Math.abs(hq.lat).toFixed(2) + '°' + (hq.lat >= 0 ? 'N ' : 'S ') + Math.abs(hq.lon).toFixed(2) + '°' + (hq.lon >= 0 ? 'E' : 'W')] : ['HOME BASE · SASKATOON', (hq.count || 0) + ' WEB FORGE LEADS', Math.abs(hq.lat).toFixed(2) + '°N ' + Math.abs(hq.lon).toFixed(2) + '°W'], -1);
      // readouts in the map's corners: the camera, and what is tracked
      // readouts sit on the target box round the planet (the map has no frame of its own any more)
      ctx.font = '10px ' + C.mono; ctx.textBaseline = 'bottom'; ctx.fillStyle = st(.75);
      ctx.textAlign = 'left'; ctx.fillText('CAM ' + Math.abs(cam.lat).toFixed(1) + '°' + (cam.lat >= 0 ? 'N' : 'S') + ' ' + Math.abs(((cam.lon + 540) % 360) - 180).toFixed(1) + '°' + ((((cam.lon + 540) % 360) - 180) >= 0 ? 'E' : 'W') + ' · ORTHO', Math.max(24, cx - R * 1.32), Math.max(22, cy - R * 1.08));
      ctx.textAlign = 'right'; ctx.fillText(window.pyrexBrand && window.pyrexBrand.starter ? 'TRACKING · ' + (hq ? 1 : 0) + ' BASE' : 'TRACKING · 1 BASE · ' + markets.length + ' MARKETS', Math.min(S.W - 24, cx + R * 1.32), Math.max(22, cy - R * 1.08));
      ctx.restore();
    };

    const drawOverlay = (t, coarse) => {
      const ctx = octx, W = S.W, H = S.H, k = cam.k, lk = S.levelK;
      ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const globeMode = k < lk.continent * 0.62;
      { const fA = lk.globe * 1.15, fB = Math.max(fA * 1.35, lk.continent * 0.62), hA = clamp((fB - k) / (fB - fA), 0, 1); S.holoA = hA; if (hA > 0) drawHolo(ctx, t, hA); }
      if (globeMode && S.hover && S.hover.layer === S.world && S.world) {
        setP(lodT(true));
        ctx.beginPath();
        for (const poly of S.hover.f.r) addLines(ctx, S.world, poly, true, null);
        ctx.fillStyle = 'rgba(126,166,201,0.12)'; ctx.fill('evenodd');
        ctx.strokeStyle = C.bone; ctx.lineWidth = 1.4; ctx.stroke();
      }
      const grid = new LabelGrid(W, H);
      const pins = visiblePins();
      S.lastPins = pins;
      const sp = S.sprites;
      const pulse = reduced() ? 0.5 : (Math.sin((t - S.t0) / 420) + 1) / 2;
      for (const g of pins) {
        if (g.kind === 'hq') {
          const leadsShown = k >= lk.city * 0.07;
          const r0 = 5 + (leadsShown ? 0 : 3);
          ctx.beginPath(); ctx.arc(g.x, g.y, r0 + 10 + pulse * 10, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255,77,94,' + (0.5 - pulse * 0.45).toFixed(3) + ')'; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.beginPath(); ctx.arc(g.x, g.y, r0 + 4, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,77,94,0.65)'; ctx.lineWidth = 1; ctx.stroke();
          ctx.beginPath(); ctx.arc(g.x, g.y, r0, 0, Math.PI * 2); ctx.fillStyle = C.redDeep; ctx.shadowColor = C.redGlow; ctx.shadowBlur = 14; ctx.fill(); ctx.shadowBlur = 0;
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(g.x, g.y, 2, 0, Math.PI * 2); ctx.fill();
          grid.claim(g.x - 14, g.y - 14, g.x + 14, g.y + 14);
          if (!leadsShown && !(S.holoA > .4)) {   // at globe scale the holo spike carries this label
            ctx.font = '600 11px ' + C.mono; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            const label = g.items[0].name.toUpperCase(), sub = g.items[0].count + ' LEADS';
            ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(4,6,10,0.85)';
            ctx.strokeText(label, g.x + 16, g.y - 6); ctx.fillStyle = C.bone; ctx.fillText(label, g.x + 16, g.y - 6);
            ctx.font = '10px ' + C.mono; ctx.strokeText(sub, g.x + 16, g.y + 8); ctx.fillStyle = C.red; ctx.fillText(sub, g.x + 16, g.y + 8);
            grid.claim(g.x + 12, g.y - 14, g.x + 20 + ctx.measureText(label).width * 1.1, g.y + 16);
          }
          continue;
        }
        if (g.kind === 'service_area') {
          const r = g.items[0];
          ctx.beginPath(); ctx.arc(g.x + 26, g.y + 22, 11, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(13,16,20,0.92)'; ctx.fill(); ctx.strokeStyle = C.steel; ctx.setLineDash([2, 2]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = C.steel; ctx.font = '600 10px ' + C.mono; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(r.count), g.x + 26, g.y + 22.5);
          g.x += 26; g.y += 22;
          continue;
        }
        const many = g.items.length > 1;
        const lead = g.items[0];
        const spr = lead.status === 'drafted' ? sp.drafted : lead.status === 'contacted' ? sp.contacted : lead.precision === 'street' ? sp.approx : lead.status === 'flagged' ? sp.flagged : sp.call;
        const s = 26;
        ctx.drawImage(spr, g.x - s / 2, g.y - s / 2, s, s);
        if (many) {
          ctx.beginPath(); ctx.arc(g.x + 8, g.y - 8, 7, 0, Math.PI * 2); ctx.fillStyle = C.red; ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = '700 9px ' + C.mono; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(g.items.length), g.x + 8, g.y - 7.5);
        }
        grid.claim(g.x - 9, g.y - 9, g.x + 9, g.y + 9);
      }
      if (S.selected) {
        const g = S.selected;
        const p = g.v ? cam.project(g.v) : null;
        if (p && p[2] > 0) {
          ctx.beginPath(); ctx.arc(p[0], p[1], 15 + pulse * 3, 0, Math.PI * 2);
          ctx.strokeStyle = C.red; ctx.lineWidth = 1.5; ctx.shadowColor = C.redGlow; ctx.shadowBlur = 10; ctx.stroke(); ctx.shadowBlur = 0;
        }
      }
    };

    // ---- the frame loop: draws only when something changed ----
    let lastLevel = null;
    const frame = () => {
      S.raf = 0;
      if (S.destroyed) return;
      const t = now();
      let moving = false;
      if (S.flight) {
        const F = S.flight, u = F.ms ? clamp((t - F.t0) / F.ms, 0, 1) : 1, e = ease(u);
        const lz = F.from[2] + (F.to[2] - F.from[2]) * e;
        // Zoom out a little mid-flight on long hops, so the move reads like a camera, not a jump.
        const hop = Math.abs(F.to[0] - F.from[0]) + Math.abs(F.to[1] - F.from[1]);
        const dip = hop > 8 ? Math.sin(Math.PI * e) * Math.min(1.2, hop / 40) : 0;
        cam.lon = F.from[0] + (F.to[0] - F.from[0]) * e;
        cam.lat = F.from[1] + (F.to[1] - F.from[1]) * e;
        cam.k = Math.exp(lz - dip);
        cam.update();
        S.dirty = true; moving = true;
        if (u >= 1) S.flight = null;
      } else if (S.autoSpin && !S.dragging && t - S.idleAt > 2500 && cam.k < S.levelK.continent * 0.62) {
        cam.lon += 0.06; cam.update(); S.dirty = true; moving = true;
      }
      const lk = S.levelK;
      const fadeA = lk.globe * 1.15, fadeB = Math.max(fadeA * 1.35, lk.continent * 0.62);
      const globeLevel = cam.k < fadeB;
      // Ambient motion (the beacon's pulse, the globe's scanlines) runs at ~30 fps; real moves at full rate.
      const ambient = !reduced() && (globeLevel || !!S.selected || S.hasHQ);
      const ambientDue = ambient && t - (S.lastAmbient || 0) > 33;
      let waiting = false;
      for (const id of Object.keys(LAYER_FOR)) if (needed(id)) { const st = pull(id); if (st !== 'ok') { showStatus(id, st); waiting = waiting || st === 'loading' || st === 'missing'; } }
      if (waiting && !S.pollTimer) S.pollTimer = setTimeout(() => { S.pollTimer = 0; S.dirty = true; wake(); }, 400);
      if (S.dirty || moving || ambientDue) {
        const coarse = moving || t < S.coarseUntil || !!S.dragging;
        const k = cam.k;
        // Cross-fade: the GPU globe at globe scale, vectors from continent scale on.
        const gA = globe && globe.ok ? clamp((fadeB - k) / (fadeB - fadeA), 0, 1) : 0;
        if (globe && globe.ok) { glCanvas.style.opacity = String(gA); if (gA > 0) globe.draw(cam, S.dpr, reduced() ? 0 : (t - S.t0) / 1000, 1); }
        if (gA < 1 || !globe || !globe.ok) {
          if (S.dirty || moving) drawVector(coarse);
          base.style.opacity = String(globe && globe.ok ? 1 - gA : 1);
          if (!globe || !globe.ok) drawFallbackGlobe(gA);
        } else {
          base.style.opacity = '0';
        }
        drawOverlay(t, coarse);
        S.lastAmbient = t;
        S.dirty = false;
        if (!coarse && S.wasCoarse) { S.wasCoarse = false; S.dirty = true; }
        if (coarse) S.wasCoarse = true;
      }
      const animating = moving || ambient;
      const L = levelOf(cam.k);
      if (L !== lastLevel) {
        lastLevel = L;
        el.dataset.level = L;
        doc.dispatchEvent(new CustomEvent('cc:map-at', { detail: { level: L } }));
      }
      if ((S.dirty || animating || S.flight || t < S.coarseUntil + 50) && S.visible && S.onScreen) S.raf = requestAnimationFrame(frame);
    };
    // Without WebGL, the globe level draws from the world layer on the 2D canvas.
    const drawFallbackGlobe = () => {
      if (!S.world || cam.k >= S.levelK.continent * 0.62) return;
      const ctx = bctx;
      ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      setP(lodT(false));
      ctx.beginPath(); ctx.arc(cam.cx, cam.cy, cam.k, 0, Math.PI * 2); ctx.fillStyle = '#070b10'; ctx.fill();
      drawFeatures(ctx, S.world, () => true, null, { fill: '#18222d', stroke: 'rgba(126,166,201,0.55)', lw: 0.8 });
      drawFeatures(ctx, S.world, (f) => S.marketIds.has(f.id), null, { fill: 'rgba(224,165,38,0.3)' });
      ctx.beginPath(); ctx.arc(cam.cx, cam.cy, cam.k, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,77,94,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    };
    const wake = () => { if (!S.raf && S.visible && S.onScreen && !S.destroyed) S.raf = requestAnimationFrame(frame); };

    let statusTimer = 0;
    const showStatus = (id, st) => {
      const names = { geo_na: 'provinces and states', geo_prov: 'Saskatchewan highways and towns', geo_city: 'Saskatoon streets' };
      if (st === 'loading' || st === 'missing') {
        status.hidden = false;
        status.textContent = 'Loading ' + names[id] + '…';
        clearTimeout(statusTimer);
        statusTimer = setTimeout(() => { status.hidden = true; }, 2500);
      } else if (st === 'error' || st === 'connect' || st === 'declined') {
        status.hidden = false;
        status.textContent = 'Couldn’t load ' + names[id] + '.';
      }
    };

    // ---- tooltip and card (text from the data) ----
    const describe = (g) => {
      if (!g) return null;
      if (g.kind === 'hq') return { title: g.items[0].name, lines: [g.items[0].status_label, g.items[0].detail] };
      if (g.kind === 'service_area') { const r = g.items[0]; return { title: r.name + ' · ' + r.count, lines: [r.niche, r.status_label] }; }
      if (g.items.length > 1) return { title: g.items.length + ' leads here', lines: g.items.map((r) => r.name) };
      const r = g.items[0];
      return { title: r.name, lines: [r.niche + ' · ' + r.status_label, r.precision === 'street' ? 'Approximate: only the street matched' : ''] };
    };
    const showTip = (x, y, d) => {
      if (!d) { tip.hidden = true; return; }
      const head = mk('b'); head.textContent = d.title;
      const body = d.lines.filter(Boolean).slice(0, 6).map((l) => { const s = mk('span'); s.textContent = l; return s; });
      tip.replaceChildren(head, ...body);
      tip.hidden = false;
      const w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = clamp(x + 14, 4, S.W - w - 4) + 'px';
      tip.style.top = clamp(y + 14, 4, S.H - h - 4) + 'px';
    };
    const openCard = (g) => {
      const items = g.items || [];
      const nodes = [];
      const close = mk('button', 'k-btn k-map-card-x'); close.type = 'button'; close.setAttribute('aria-label', 'Close'); close.textContent = '×';
      close.addEventListener('click', () => { card.hidden = true; S.selected = null; S.dirty = true; wake(); el.focus(); });
      nodes.push(close);
      for (const r of items.slice(0, 6)) {
        const box = mk('div', 'k-map-card-item');
        const kind = mk('p', 'k-map-card-kind'); kind.textContent = r.business + (r.kind === 'lead' ? ' · lead' : '');
        const name = mk('h3', 'k-map-card-name'); name.textContent = r.name + (r.kind === 'service_area' ? ' · ' + r.count : '');
        const line = mk('p', 'k-map-card-line'); line.textContent = [r.niche, r.status_label].filter(Boolean).join(' · ');
        box.append(kind, name, line);
        if (r.why_now) { const w = mk('p', 'k-map-card-why'); w.textContent = 'Why now: ' + r.why_now; box.append(w); }
        if (r.detail) { const d = mk('p', 'k-map-card-note'); d.textContent = r.detail; box.append(d); }
        if (r.precision === 'street') { const a = mk('p', 'k-map-card-note'); a.textContent = 'Approximate: only the street matched, so the pin sits on the street, not the door.'; box.append(a); }
        nodes.push(box);
      }
      if (!(window.pyrexBrand && window.pyrexBrand.starter) && items.some((r) => r.business === 'Web Forge' || r.kind === 'hq')) {
        const open = mk('button', 'k-btn k-btn--red'); open.type = 'button'; open.textContent = 'Open Web Forge';
        open.addEventListener('click', () => doc.dispatchEvent(new CustomEvent('cc:open-tab', { detail: { tab: 'web-forge' } })));
        nodes.push(open);
      }
      card.replaceChildren(...nodes);
      card.hidden = false;
      const r0 = items[0];
      S.selected = r0 && r0.v ? { v: r0.v } : null;
      S.dirty = true; wake();
    };

    // ---- input ----
    const local = (ev) => { const r = el.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    const onDown = (ev) => {
      if (ev.target !== over) return;
      S.armed = true;
      el.classList.add('is-armed');
      over.setPointerCapture && over.setPointerCapture(ev.pointerId);
      const [x, y] = local(ev);
      S.pointers.set(ev.pointerId, [x, y]);
      S.dragging = { x, y, x0: x, y0: y, moved: 0 };
      S.flight = null; S.autoSpin = false; S.idleAt = now();
    };
    const onMove = (ev) => {
      const [x, y] = local(ev);
      if (S.pointers.has(ev.pointerId) && S.pointers.size === 2) {
        const [a, b] = [...S.pointers.values()];
        const d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
        S.pointers.set(ev.pointerId, [x, y]);
        const [c, d] = [...S.pointers.values()];
        const d1 = Math.hypot(c[0] - d[0], c[1] - d[1]);
        if (d0 > 0) zoomAt((c[0] + d[0]) / 2, (c[1] + d[1]) / 2, d1 / d0);
        if (S.dragging) S.dragging.moved = 99;
        return;
      }
      if (S.dragging && S.pointers.has(ev.pointerId)) {
        S.pointers.set(ev.pointerId, [x, y]);
        const dx = x - S.dragging.x, dy = y - S.dragging.y;
        S.dragging.x = x; S.dragging.y = y;
        S.dragging.moved += Math.abs(dx) + Math.abs(dy);
        if (S.dragging.moved > 3) { pan(dx, dy); tip.hidden = true; }
        return;
      }
      // Hover: pins first, then regions.
      const g = pickPin(x, y);
      let hover = null;
      if (!g) hover = pickRegion(x, y);
      const changed = (hover && hover.f) !== (S.hover && S.hover.f);
      S.hover = hover && hover.f ? hover : null;
      if (g) showTip(x, y, describe(g));
      else if (hover && hover.f) showTip(x, y, { title: hover.f.name || hover.f.id, lines: [hover.f.k === 'province' ? (hover.f.p === 'CAN' ? 'Province or territory' : 'State') : ''] });
      else if (hover && hover.pt) showTip(x, y, { title: hover.pt.name, lines: [hover.pt.k] });
      else tip.hidden = true;
      over.style.cursor = g || hover ? 'pointer' : 'grab';
      if (changed) { S.dirty = true; wake(); }
    };
    const onUp = (ev) => {
      const [x, y] = local(ev);
      const drag = S.dragging;
      S.pointers.delete(ev.pointerId);
      if (S.pointers.size > 0) return;
      S.dragging = null;
      S.idleAt = now();
      S.dirty = true; wake();
      if (!drag || drag.moved > 5) return;
      click(x, y);
    };
    const click = (x, y) => {
      const g = pickPin(x, y);
      const lk = S.levelK;
      if (g) {
        if (g.kind === 'hq' && cam.k < lk.city * 0.07) { goLevel('city'); return; }
        openCard(g);
        return;
      }
      const hit = pickRegion(x, y);
      if (hit && hit.f) {
        const f = hit.f;
        if (f.id === 'CAN' && cam.k < lk.country * 0.8) { goLevel('country'); return; }
        if (f.id === 'USA') { flyTo(-98, 39, Math.max(cam.k, fitK([-125, 24, -66, 49.5], S.W, S.H)), 1300); return; }
        if (f.id === 'CAN-SK') { goLevel('province'); return; }
        if (hit.layer === S.world) {
          if (f.id === '124' || f.id === '840') { goLevel('continent'); return; }
          const c = f.ct || [(f.bb[0] + f.bb[2]) / 2, (f.bb[1] + f.bb[3]) / 2];
          flyTo(c[0], c[1], Math.max(cam.k, lk.globe), 1100);
          return;
        }
        const k = Math.min(fitK(f.bb, S.W, S.H), lk.province * 1.4);
        flyTo((f.bb[0] + f.bb[2]) / 2, (f.bb[1] + f.bb[3]) / 2, Math.max(k, cam.k), 1200);
        return;
      }
      if (hit && hit.pt) {
        if (hit.pt.name === 'Saskatoon') { goLevel('city'); return; }
        flyTo(hit.pt.lon, hit.pt.lat, Math.max(cam.k * 2, lk.province * 1.6), 1100);
        return;
      }
      if (!card.hidden) { card.hidden = true; S.selected = null; S.dirty = true; wake(); }
    };
    const onWheel = (ev) => {
      if (!S.armed) return;
      ev.preventDefault();
      const [x, y] = local(ev);
      const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
      zoomAt(x, y, Math.exp(-dy * 0.0016));
      S.idleAt = now();
    };
    const onDbl = (ev) => { const [x, y] = local(ev); flyTo(...(cam.invert(x, y) || [cam.lon, cam.lat]), cam.k * 2.4, 700); };
    const onKey = (ev) => {
      const step = 60;
      if (ev.key === '+' || ev.key === '=') zoomAt(S.W / 2, S.H / 2, 1.5);
      else if (ev.key === '-' || ev.key === '_') zoomAt(S.W / 2, S.H / 2, 1 / 1.5);
      else if (ev.key === 'ArrowLeft') pan(step, 0);
      else if (ev.key === 'ArrowRight') pan(-step, 0);
      else if (ev.key === 'ArrowUp') pan(0, step);
      else if (ev.key === 'ArrowDown') pan(0, -step);
      else if (ev.key === 'Escape') { card.hidden = true; S.selected = null; S.dirty = true; wake(); return; }
      else if (ev.key === 'Backspace') { const i = LEVELS.indexOf(levelOf(cam.k)); goLevel(LEVELS[Math.max(0, i - 1)]); }
      else return;
      ev.preventDefault();
      S.armed = true;
    };
    const onLeave = () => { tip.hidden = true; if (S.hover) { S.hover = null; S.dirty = true; wake(); } };
    const onLevel = (ev) => { const L = ev.detail && ev.detail.level; if (LEVELS.includes(L)) { card.hidden = true; S.selected = null; goLevel(L); } };
    const onToggle = () => { S.dirty = true; wake(); };

    over.addEventListener('pointerdown', onDown);
    over.addEventListener('pointermove', onMove);
    over.addEventListener('pointerup', onUp);
    over.addEventListener('pointercancel', onUp);
    over.addEventListener('pointerleave', onLeave);
    over.addEventListener('wheel', onWheel, { passive: false });
    over.addEventListener('dblclick', onDbl);
    el.addEventListener('keydown', onKey);
    doc.addEventListener('cc:map-level', onLevel);
    doc.addEventListener('cc:map-toggle', onToggle);
    const ro = new ResizeObserver(() => { resize(); wake(); });
    ro.observe(el);
    const io = new IntersectionObserver((es) => { S.onScreen = es.some((e) => e.isIntersecting); if (S.onScreen) wake(); }, { threshold: 0 });
    io.observe(el);
    const onVis = () => { S.visible = doc.visibilityState !== 'hidden'; if (S.visible) wake(); };
    doc.addEventListener('visibilitychange', onVis);

    resize();
    readBase();
    wake();

    return {
      update() { readBase(); S.dirty = true; wake(); },
      destroy() {
        S.destroyed = true;
        if (S.raf) cancelAnimationFrame(S.raf);
        clearTimeout(S.pollTimer); clearTimeout(statusTimer);
        ro.disconnect(); io.disconnect();
        doc.removeEventListener('visibilitychange', onVis);
        doc.removeEventListener('cc:map-level', onLevel);
        doc.removeEventListener('cc:map-toggle', onToggle);
        if (globe) globe.destroy();
        S.layers = {};
      },
      // for tests
      _state: S, _cam: cam, _levelOf: levelOf,
    };
  }

  window.CCMap = { create, _buildLayer: buildLayer, _Camera: Camera, _fitK: fitK, _featureContains: featureContains };
})();
