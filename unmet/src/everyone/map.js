// The Everyone map. A fork of ../map.js (Unmet's map) with a different way of
// colouring: instead of a lens from green to gold, every land dot is a light.
// A country's lights go out in proportion to the share of its people who lack
// the chosen need, and come back on when the visitor sets a preferred state.
//
// Geometry, the globe, the unfold into Fuller's Dymaxion map, the camera and
// picking are the same as Unmet's. Unmet's own map.js is untouched.

const GOLDEN = (137.50776405003785 * Math.PI) / 180;
const TILT = (-16 * Math.PI) / 180;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Dot classes. Each has a colour and a base opacity.
const NEUTRAL = 0, LIT = 1, DARK = 2, EMBER = 3, NODATA = 4, PEER = 5, FLASH = 6;

export function createMap(canvas, { onPick, onHover, onView, reducedMotion }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  // Every colour comes from the page's CSS (see styles.css), so the map
  // follows the page between the light and dark themes.
  const css = getComputedStyle(document.documentElement);
  const rgb = (name, fallback) => (css.getPropertyValue(name).trim() || fallback).split(',').map((v) => +v);
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const str = (c, alpha = 1) => `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
  let GOLD, GROUND, SEA, SEA_LIT, SEA_DEEP, ACCENT, BG, NET, LIGHT = false;
  const COLORS = [];
  function readTheme() {
    LIGHT = document.documentElement.dataset.theme === 'light';
    GOLD = rgb('--accent-rgb', '245, 184, 62');
    GROUND = rgb('--ground-rgb', '14, 18, 24');
    SEA = rgb('--sea-rgb', '9, 24, 48');
    SEA_LIT = rgb('--sea-lit-rgb', '26, 62, 112');
    SEA_DEEP = mix(SEA, rgb('--sea-deep-rgb', '2, 5, 12'), 0.6);
    BG = rgb('--bg-rgb', '6, 7, 9');
    NET = rgb('--net-rgb', '150, 198, 255');
    ACCENT = `${GOLD[0]},${GOLD[1]},${GOLD[2]}`;
    // [colour, base opacity]. On paper the lights that are out fade further back.
    COLORS[NEUTRAL] = [rgb('--neutral-rgb', '238, 224, 190'), LIGHT ? 0.7 : 0.78];
    COLORS[LIT] = [rgb('--lit-rgb', '246, 232, 196'), 1];
    COLORS[DARK] = [rgb('--out-rgb', '64, 72, 86'), LIGHT ? 0.85 : 0.42];
    COLORS[EMBER] = [rgb('--ember-rgb', '236, 104, 54'), 1];
    COLORS[NODATA] = [rgb('--nodata-rgb', '110, 118, 130'), LIGHT ? 0.5 : 0.32];
    COLORS[PEER] = [GOLD, 1];
    COLORS[FLASH] = [rgb('--flash-rgb', '255, 244, 210'), 1];
  }
  readTheme();

  let dpr = 1, width = 0, height = 0;
  let geo = null;
  let n = 0, spacing = 2;
  let ux, uy, uz, mx, my, owner, rnd;
  let hasXY = false;
  let net = null, folds = null;
  let seaLayer = null, groundLayer = null, globeLayer = null;
  let grid = null;

  let mode = 'globe';
  let appear = 0, morph = 0;
  let theta = (-18 * Math.PI) / 180;
  let stage = { x: 0, y: 0, w: 1, h: 1 };
  const view = { ox: 0, oy: 0, cx: 500, cy: 236, k: 1 };
  let fly = null, morphAnim = null, appearAnim = null;
  let selected = 0, hovered = 0, outline = null, outlineFor = 0, glow = 0;
  let focus = false; // true: the selected country is the subject, the rest of the world recedes
  let spot = null; // [x, y] a point to frame instead of the whole country (a city)
  let raf = 0, last = 0, userMoved = false;
  let quality = 1, slowFrames = 0;

  // The lights. dark[i] is the share (0..1) of country i that is dark; null
  // where nothing is measured. prog runs 0 (all lit) .. 1 (the true share dark).
  let dark = null;
  let prog = 0, progAnim = null, progDir = 0;
  let wave = false; // world view: the change sweeps across the map from west to east
  let peers = new Set();
  let peerGlow = 0;

  // ---------- data ----------
  function setGeo(json) {
    geo = json;
    net = new Path2D(json.net);
    folds = new Path2D(json.folds);
    view.cy = json.h / 2;
    paintSea();
  }
  function paintSea() {
    seaLayer = layer(256, Math.round((256 * geo.h) / geo.w), (g, w, h) => {
      const sea = g.createRadialGradient(w * 0.52, h * 0.5, w * 0.03, w * 0.52, h * 0.5, w * 0.6);
      sea.addColorStop(0, str(mix(SEA, SEA_LIT, 0.3))); sea.addColorStop(0.55, str(SEA)); sea.addColorStop(1, str(mix(SEA, SEA_DEEP, 0.75)));
      g.fillStyle = sea; g.fillRect(0, 0, w, h);
    });
  }
  /** Re-reads the colours after the page switches between light and dark. */
  function retheme() {
    readTheme();
    if (geo) paintSea();
    if (hasXY) paintGround();
    globeLayer = null;
    start();
  }
  function layer(w, h, paint) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    paint(c.getContext('2d'), c.width, c.height);
    return c;
  }
  function paintGround() {
    const scale = Math.min(2400, geo.w * (n > 15000 ? 2.4 : 1.5)) / geo.w, r = 0.62 * spacing * scale;
    groundLayer = layer(geo.w * scale, geo.h * scale, (g) => {
      g.fillStyle = str(GROUND);
      g.beginPath();
      for (let i = 0; i < n; i++) { const x = mx[i] * scale, y = my[i] * scale; g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); }
      g.fill();
    });
  }
  function globeSprite(R) {
    if (globeLayer && globeLayer.R === R && globeLayer.dpr === dpr) return globeLayer;
    const half = R * 1.18;
    const c = layer(half * 2 * dpr, half * 2 * dpr, (g) => {
      g.scale(dpr, dpr); g.translate(half, half);
      const air = g.createRadialGradient(0, 0, R * 0.96, 0, 0, R * 1.16);
      air.addColorStop(0, str(SEA_LIT, 0.38)); air.addColorStop(1, str(SEA_LIT, 0));
      g.fillStyle = air; g.beginPath(); g.arc(0, 0, R * 1.16, 0, 6.2832); g.fill();
      const sea = g.createRadialGradient(-R * 0.38, -R * 0.42, R * 0.06, -R * 0.1, -R * 0.1, R * 1.12);
      sea.addColorStop(0, str(SEA_LIT)); sea.addColorStop(0.5, str(SEA)); sea.addColorStop(1, str(SEA_DEEP));
      g.fillStyle = sea; g.beginPath(); g.arc(0, 0, R, 0, 6.2832); g.fill();
      g.strokeStyle = LIGHT ? str(NET, 0.35) : str(mix(SEA_LIT, [255, 255, 255], 0.3), 0.45); g.lineWidth = 1; g.stroke();
    });
    return (globeLayer = { canvas: c, R, dpr, half });
  }

  function setLand(buffer, set) {
    const N = set.n, bytes = new Uint8Array(buffer), maskLen = Math.ceil(N / 8);
    n = set.land + set.extra.length;
    ux = new Float32Array(n); uy = new Float32Array(n); uz = new Float32Array(n);
    mx = new Float32Array(n); my = new Float32Array(n);
    owner = new Uint8Array(n); rnd = new Float32Array(n);
    let k = 0;
    const put = (lon, lat, who) => {
      const c = Math.cos(lat);
      ux[k] = c * Math.sin(lon); uy[k] = Math.sin(lat); uz[k] = c * Math.cos(lon);
      // A fixed pseudo-random number per dot decides the order in which its light goes out.
      let h = (k + 1) * 2654435761;
      h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
      rnd[k] = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      owner[k++] = who;
    };
    for (let i = 0; i < N; i++) {
      if (!(bytes[i >> 3] & (1 << (i & 7)))) continue;
      const lat = Math.asin(1 - (2 * (i + 0.5)) / N);
      put(((i * GOLDEN) % (2 * Math.PI)) - Math.PI, lat, bytes[maskLen + k]);
    }
    for (const [who, x, y, lon, lat] of set.extra) {
      mx[k] = x; my[k] = y;
      put((lon * Math.PI) / 180, (lat * Math.PI) / 180, who);
    }
    spacing = Math.sqrt(286300 / N);
    start(appearAnim = { t0: performance.now(), d: reducedMotion ? 1 : 900 });
  }

  function setXY(buffer, set) {
    const xy = new Uint16Array(buffer);
    for (let i = 0; i < set.land; i++) {
      mx[i] = (xy[2 * i] / 65535) * geo.w;
      my[i] = (xy[2 * i + 1] / 65535) * geo.w;
    }
    const cell = 6, cols = Math.ceil(geo.w / cell) + 1, rows = Math.ceil(geo.h / cell) + 1;
    const head = new Int32Array(cols * rows).fill(-1), next = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const c = Math.floor(my[i] / cell) * cols + Math.floor(mx[i] / cell);
      next[i] = head[c]; head[c] = i;
    }
    grid = { cell, cols, rows, head, next };
    paintGround();
    hasXY = true;
    start();
  }

  // ---------- the lights ----------
  /** values: array indexed like geo.countries (1-based): share dark 0..1, or null. Pass null for no need. */
  function setDark(values) { dark = values; start(); }
  /**
   * Moves the lights to `to` (0 all lit .. 1 the true share dark) over `d` ms.
   * Resolves when done. Lights going out flicker ember; lights coming on flash.
   */
  function lights(to, d = 3200, sweep = false) {
    wave = sweep;
    if (reducedMotion || d <= 0) { prog = to; progAnim = null; start(); return Promise.resolve(); }
    return new Promise((resolve) => {
      progDir = Math.sign(to - prog);
      start(progAnim = { from: prog, to, t0: performance.now(), d, resolve });
    });
  }
  function setPeers(list) { peers = new Set(list); peerGlow = performance.now(); start(); }

  // ---------- geometry ----------
  const homeScale = () => Math.min(stage.w / geo.w, stage.h / geo.h) * 0.985;
  const home = () => ({ ox: stage.x + stage.w / 2, oy: stage.y + stage.h / 2, cx: geo.w / 2, cy: geo.h / 2, k: homeScale() });
  function frameView(f, room = 2.1, least = 1.2) {
    const k0 = homeScale();
    const fw = Math.max(f[2] - f[0], 6), fh = Math.max(f[3] - f[1], 6);
    const k = clamp(Math.min(stage.w / (fw * room), stage.h / (fh * room)), k0 * least, k0 * 11);
    return { ox: stage.x + stage.w / 2, oy: stage.y + stage.h / 2, cx: (f[0] + f[2]) / 2, cy: (f[1] + f[3]) / 2, k };
  }
  function targetView() {
    if (!selected || !geo || !focus) return home();
    const f = geo.countries[selected - 1].frame;
    if (!spot) return frameView(f);
    // A city: frame the country, but centre on the city so it stays in view.
    const v = frameView(f);
    return { ...v, cx: v.cx * 0.45 + spot[0] * 0.55, cy: v.cy * 0.45 + spot[1] * 0.55 };
  }
  function flyTo(to, duration = 1500) {
    if (reducedMotion || mode !== 'map') { Object.assign(view, to); fly = null; onView?.(); return start(); }
    const from = { ...view };
    const travel = Math.hypot(to.cx - from.cx, to.cy - from.cy) * Math.min(from.k, to.k);
    const hop = clamp(travel / Math.max(stage.w, 1) - 0.25, 0, 0.42);
    start(fly = { from, to, hop, t0: performance.now(), d: duration });
  }
  function setStage(rect, animate) {
    stage = rect;
    if (!geo) return;
    userMoved = false;
    if (animate && mode === 'map') flyTo(targetView());
    else { fly = null; Object.assign(view, targetView()); onView?.(); start(); }
  }
  function resize() {
    const box = canvas.getBoundingClientRect();
    width = box.width; height = box.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(3.4e6 / Math.max(1, width * height)))) * quality;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    start();
  }

  // ---------- selection ----------
  /** index: the country (1-based) or 0. focusOn: frame it and let the world recede. */
  function select(index, outlinePath, { focusOn = true, at = null } = {}) {
    const had = selected;
    selected = index || 0;
    focus = !!selected && focusOn;
    spot = at;
    if (outlineFor !== selected) { outline = null; outlineFor = 0; }
    if (selected && outlinePath) setOutline(selected, outlinePath);
    userMoved = false;
    if (!had || !selected) glow = performance.now();
    start();
  }
  function setOutline(index, d) {
    if (index && index === selected && outlineFor !== index) { outline = new Path2D(d); outlineFor = index; }
    start();
  }

  function unfold() {
    if (mode !== 'globe' || !hasXY) return false;
    Object.assign(view, targetView());
    if (reducedMotion) { mode = 'map'; morph = 1; onView?.(); start(); return true; }
    mode = 'morph';
    start(morphAnim = { t0: performance.now(), d: 2100 });
    return true;
  }
  function showMap() {
    if (!hasXY) return false;
    mode = 'map'; morph = 1; morphAnim = null;
    Object.assign(view, targetView()); onView?.();
    start();
    return true;
  }

  // ---------- drawing ----------
  const buckets = new Map();
  function push(key, x, y) {
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = []));
    b.push(x, y);
  }

  function classOf(i, now) {
    const who = owner[i];
    if (!dark) return who ? NEUTRAL : NODATA;
    const s = who ? dark[who] : null;
    if (s === undefined) return peers.has(who) ? PEER : NEUTRAL; // not part of this view
    if (s == null || Number.isNaN(s)) return NODATA;
    let q = prog;
    if (wave && mode === 'map') q = clamp(prog * 1.4 - (mx[i] / geo.w) * 0.4, 0, 1);
    const line = s * q, r = rnd[i];
    if (r < line) {
      // A light that has only just gone out glows like an ember for a moment.
      if (progAnim && progDir > 0 && line - r < 0.045) return EMBER;
      return DARK;
    }
    if (progAnim && progDir < 0 && r < s && r - line < 0.05) return FLASH;
    if (peers.has(who)) return PEER;
    return LIT;
  }

  function draw(now) {
    raf = 0;
    const dt = Math.min(64, now - (last || now)); last = now;
    let busy = false;

    if (appearAnim) { appear = clamp((now - appearAnim.t0) / appearAnim.d, 0, 1); if (appear >= 1) appearAnim = null; else busy = true; }
    if (mode === 'globe' && !reducedMotion) { theta += dt * 0.00011; busy = true; }
    if (morphAnim) {
      morph = clamp((now - morphAnim.t0) / morphAnim.d, 0, 1);
      if (morph >= 1) { morphAnim = null; mode = 'map'; onView?.(); } else busy = true;
    }
    if (fly) {
      const t = clamp((now - fly.t0) / fly.d, 0, 1), e = ease(t), { from, to, hop } = fly;
      view.ox = from.ox + (to.ox - from.ox) * e; view.oy = from.oy + (to.oy - from.oy) * e;
      view.cx = from.cx + (to.cx - from.cx) * e; view.cy = from.cy + (to.cy - from.cy) * e;
      view.k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e) * (1 - hop * Math.sin(Math.PI * t));
      if (t >= 1) fly = null; else busy = true;
      onView?.();
    }
    if (progAnim) {
      const t = clamp((now - progAnim.t0) / progAnim.d, 0, 1);
      // Lights go out slowly at first, then faster: the way a power cut spreads.
      const e = progDir > 0 ? t * t * (3 - 2 * t) : ease(t);
      prog = progAnim.from + (progAnim.to - progAnim.from) * e;
      if (t >= 1) { const done = progAnim.resolve; progAnim = null; done?.(); } else busy = true;
    }
    const glowT = clamp((now - glow) / 1400, 0, 1);
    if (selected && glowT < 1) busy = true;
    const peerT = clamp((now - peerGlow) / 1200, 0, 1);
    if (peers.size && peerT < 1) busy = true;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = str(BG);
    ctx.fillRect(0, 0, width, height);
    if (!geo) return;

    const { ox, oy, cx, cy, k } = view;
    const k0 = homeScale();
    const mapAlpha = mode === 'globe' ? 0 : Math.pow(morph, 3);
    if (mapAlpha > 0.01) {
      ctx.save();
      ctx.translate(ox - cx * k, oy - cy * k); ctx.scale(k, k);
      ctx.globalAlpha = mapAlpha;
      ctx.save(); ctx.clip(net); ctx.drawImage(seaLayer, 0, 0, geo.w, geo.h); ctx.restore();
      if (groundLayer) ctx.drawImage(groundLayer, 0, 0, geo.w, geo.h);
      ctx.lineWidth = 0.7 / k; ctx.strokeStyle = str(NET, LIGHT ? 0.12 : 0.07); ctx.stroke(folds);
      ctx.lineWidth = 1 / k; ctx.strokeStyle = str(NET, LIGHT ? 0.4 : 0.3); ctx.stroke(net);
      ctx.restore();
    }

    const gx = stage.x + stage.w / 2, gy = stage.y + stage.h / 2;
    const R = Math.min(stage.w * 0.36, stage.h * 0.46, 330);
    if (mode !== 'map' && morph < 0.6) {
      const a = (1 - ease(Math.min(1, morph * 1.7))) * appear;
      const sprite = globeSprite(R);
      ctx.globalAlpha = a;
      ctx.drawImage(sprite.canvas, gx - sprite.half, gy - sprite.half, sprite.half * 2, sprite.half * 2);
      ctx.globalAlpha = 1;
    }

    buckets.clear();
    const ct = Math.cos(theta), st = Math.sin(theta), cT = Math.cos(TILT), sT = Math.sin(TILT);
    const tx = ox - cx * k, ty = oy - cy * k;
    const reach = Math.hypot(geo.w, geo.h) * k * 0.5 || 1;
    const dim = focus ? 0.24 + 0.76 * (1 - ease(glowT)) : 1;
    const pad = 4;
    for (let i = 0; i < n; i++) {
      let x, y, a = 1;
      const px = tx + mx[i] * k, py = ty + my[i] * k;
      if (mode === 'map') { x = px; y = py; }
      else {
        const X = ux[i] * ct + uz[i] * st, Z0 = -ux[i] * st + uz[i] * ct;
        const Y = uy[i] * cT - Z0 * sT, Z = uy[i] * sT + Z0 * cT;
        const sx = gx + X * R, sy = gy - Y * R;
        const front = Z > 0 ? 0.28 + 0.72 * Math.min(1, Z * 1.6) : 0;
        if (mode === 'globe') { if (Z <= 0) continue; x = sx; y = sy; a = front; }
        else {
          const lag = Math.min(1, Math.hypot(px - gx, py - gy) / reach) * 0.42;
          const e = ease(clamp(morph * 1.42 - lag, 0, 1));
          x = sx + (px - sx) * e; y = sy + (py - sy) * e; a = front + (1 - front) * e;
        }
      }
      if (x < -pad || y < -pad || x > width + pad || y > height + pad) continue;
      const who = owner[i];
      const mine = selected && who === selected, hot = hovered && who === hovered && !mine;
      if (focus && !mine) a *= hot ? Math.max(dim, 0.6) : dim;
      const level = a > 0.82 ? 3 : a > 0.55 ? 2 : a > 0.3 ? 1 : a > 0.08 ? 0 : -1;
      if (level < 0) continue;
      push((classOf(i, now) << 4) | (level << 1) | (hot ? 1 : 0), x, y);
    }
    const zoom = mode === 'map' ? k / k0 : 1;
    const mapR = clamp(spacing * k0 * 0.4 * Math.pow(zoom, 0.62), 0.55, 9);
    const globeR = clamp(spacing * (R / 149) * 0.45, 0.7, 3.2);
    const baseR = mode === 'map' ? mapR : globeR + (mapR - globeR) * ease(morph);
    const ALPHA = [0.18, 0.32, 0.66, 0.95];
    let shown = 0;
    for (const pts of buckets.values()) shown += pts.length;
    const round = shown < 12000;
    // Lit dots carry a faint halo when they are few and large enough to show it.
    const halo = !LIGHT && mode === 'map' && zoom > 2.2 && shown < 9000;
    for (const [key, pts] of buckets) {
      const cls = key >> 4, level = (key >> 1) & 3, big = key & 1;
      const [c, base] = COLORS[cls];
      const pulse = cls === PEER ? 0.55 + 0.45 * ease(peerT) : 1;
      const alpha = ALPHA[level] * appear * base * pulse;
      const r = baseR * (big ? 1.22 : 1) * (cls === DARK ? 0.82 : cls === FLASH || cls === EMBER ? 1.25 : 1);
      if (halo && (cls === LIT || cls === PEER || cls === FLASH) && level >= 2) {
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${alpha * 0.09})`;
        ctx.beginPath();
        for (let j = 0; j < pts.length; j += 2) { ctx.moveTo(pts[j] + r * 2.6, pts[j + 1]); ctx.arc(pts[j], pts[j + 1], r * 2.6, 0, 6.2832); }
        ctx.fill();
      }
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
      ctx.beginPath();
      if (!round || r * dpr < 1.7) for (let j = 0; j < pts.length; j += 2) ctx.rect(pts[j] - r, pts[j + 1] - r, 2 * r, 2 * r);
      else for (let j = 0; j < pts.length; j += 2) { ctx.moveTo(pts[j] + r, pts[j + 1]); ctx.arc(pts[j], pts[j + 1], r, 0, 6.2832); }
      ctx.fill();
    }

    if (mode === 'map' && selected && outline && outlineFor === selected) {
      ctx.save();
      ctx.translate(tx, ty); ctx.scale(k, k);
      ctx.globalAlpha = ease(glowT) * (focus ? 1 : 0.7);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1.15 / k; ctx.strokeStyle = `rgba(${ACCENT},0.9)`; ctx.stroke(outline);
      ctx.restore();
    }
    if (busy) {
      slowFrames = dt > 36 ? slowFrames + 1 : 0;
      if (slowFrames > 14 && quality > 0.55) { quality -= 0.2; slowFrames = 0; resize(); }
      start();
    }
  }
  function start() { if (!raf) raf = requestAnimationFrame(draw); }

  // ---------- picking ----------
  function dotAt(sx, sy, radius = 11) {
    if (!grid || mode !== 'map') return -1;
    const bx = view.cx + (sx - view.ox) / view.k, by = view.cy + (sy - view.oy) / view.k;
    const r = Math.max(radius / view.k, 1.2), { cell, cols, rows, head, next } = grid;
    let best = -1, bestD = r * r;
    for (let gy = Math.max(0, Math.floor((by - r) / cell)); gy <= Math.min(rows - 1, Math.floor((by + r) / cell)); gy++)
      for (let gx = Math.max(0, Math.floor((bx - r) / cell)); gx <= Math.min(cols - 1, Math.floor((bx + r) / cell)); gx++)
        for (let i = head[gy * cols + gx]; i >= 0; i = next[i]) {
          const d = (mx[i] - bx) ** 2 + (my[i] - by) ** 2;
          if (d < bestD && owner[i]) { bestD = d; best = i; }
        }
    return best;
  }
  function nearestDot(lon, lat, within = 0) {
    const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
    const x = Math.cos(la) * Math.sin(lo), y = Math.sin(la), z = Math.cos(la) * Math.cos(lo);
    let best = -1, bestD = -2;
    for (let i = 0; i < n; i++) {
      if (!owner[i] || (within && owner[i] !== within)) continue;
      const d = ux[i] * x + uy[i] * y + uz[i] * z;
      if (d > bestD) { bestD = d; best = i; }
    }
    return best < 0 ? null : { owner: owner[best], x: mx[best], y: my[best], degrees: (Math.acos(clamp(bestD, -1, 1)) * 180) / Math.PI };
  }
  const toScreen = (x, y) => [view.ox + (x - view.cx) * view.k, view.oy + (y - view.cy) * view.k];

  // ---------- pointer ----------
  let drag = null;
  const local = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = local(e);
    if (drag) {
      if (!drag.pan) return;
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 5) return;
      drag.moved = true; userMoved = true; fly = null;
      view.ox = drag.ox + (x - drag.x); view.oy = drag.oy + (y - drag.y);
      canvas.style.cursor = 'grabbing';
      onView?.(); return start();
    }
    if (e.pointerType === 'touch') return;
    const i = dotAt(x, y);
    const who = i < 0 ? 0 : owner[i];
    canvas.style.cursor = who && onPick?.enabled?.() !== false ? 'pointer' : mode === 'map' ? 'grab' : 'default';
    if (who !== hovered) { hovered = who; start(); }
    onHover?.(who, e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerleave', () => { if (hovered) { hovered = 0; start(); } onHover?.(0, 0, 0); });
  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'map' || e.button) return;
    const [x, y] = local(e);
    drag = { x, y, ox: view.ox, oy: view.oy, moved: false, pan: e.pointerType !== 'touch' };
    if (drag.pan) canvas.setPointerCapture(e.pointerId);
  });
  const release = (e) => {
    if (!drag) return;
    const [x, y] = local(e), was = drag; drag = null;
    canvas.style.cursor = '';
    if (was.moved && was.pan) return;
    if (Math.hypot(x - was.x, y - was.y) > 8) return;
    const i = dotAt(x, y, e.pointerType === 'touch' ? 20 : 11);
    onPick?.(i < 0 ? 0 : owner[i]);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('wheel', (e) => {
    if (mode !== 'map' || !geo) return;
    e.preventDefault();
    const [x, y] = local(e), k0 = homeScale();
    const k = clamp(view.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016)), k0 * 0.8, k0 * 16);
    const bx = view.cx + (x - view.ox) / view.k, by = view.cy + (y - view.oy) / view.k;
    view.k = k; view.ox = x - (bx - view.cx) * k; view.oy = y - (by - view.cy) * k;
    fly = null; userMoved = true;
    onView?.(); start();
  }, { passive: false });

  resize();
  return {
    setGeo, setLand, setXY, setStage, resize, select, setOutline, unfold, showMap, nearestDot, toScreen,
    setDark, lights, setPeers, retheme,
    recentre: () => { userMoved = false; flyTo(targetView(), 1100); },
    get mode() { return mode; },
    get ready() { return hasXY; },
    get progress() { return prog; },
  };
}
