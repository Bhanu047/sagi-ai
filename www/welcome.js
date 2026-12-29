'use strict';
// The welcome while Sagi opens. Each one is a function of time (seconds) on a canvas, so nothing keeps running afterwards.
const Welcome = (() => {
  const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
  const part = (t, a, b) => clamp((t - a) / (b - a)), out = x => 1 - Math.pow(1 - x, 3), soft = x => x * x * (3 - 2 * x), back = x => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2);
  // The same random numbers every time, so that every frame fits the one before.
  const dice = n => { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  const STARS = (r => Array.from({ length: 150 }, () => [r(), r(), .4 + r() * 1.3, r() * TAU]))(dice(7));
  const GOLD = '236,201,106', INK = '245,243,234', BLUE = '142,160,255';
  function sky(c, w, h, stops) { const g = c.createLinearGradient(0, 0, 0, h); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  function glow(c, x, y, r, rgb, a) { if (r <= 0 || a <= 0) return; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(.45, `rgba(${rgb},${a * .32})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
  function stars(c, w, h, t, a, k) { for (const [x, y, s, p] of STARS) { c.fillStyle = `rgba(${INK},${a * (.35 + .4 * Math.sin(t * 1.7 + p))})`; c.beginPath(); c.arc(x * w, y * h, s * k * 1.4, 0, TAU); c.fill(); } }
  const fit = (c, text, size, max) => { c.font = `600 ${size}px Sora, Geist, sans-serif`; return Math.min(size, size * max / c.measureText(text).width); };
  const NIGHT = ['#090b26', '#171a48', '#2b2352'], BOX = 512;
  // The greeting comes out of the light: from the middle, or from left to right behind a spark.
  function greet(c, text, x, y, size, max, p, side) {
    if (p <= 0) return; const z = fit(c, text, size, max), half = c.measureText(text).width / 2 * z / size + 30, a = x - half, b = x + half, g = c.createLinearGradient(side ? a : x - half, 0, b, 0), e = .18, q = p * (1 + e);
    const at = (v, al) => g.addColorStop(clamp(v), `rgba(${INK},${al})`);
    if (side) { at(q - e, 1); at(q, 0); } else { at(.5 - q / 2, 0); at(.5 - (q - e) / 2, q > e ? 1 : 0); at(.5 + (q - e) / 2, q > e ? 1 : 0); at(.5 + q / 2, 0); }
    c.font = `600 ${z}px Sora, Geist, sans-serif`; c.fillStyle = p >= 1 ? `rgb(${INK})` : g; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y); return mix(a, b, clamp(q));
  }
  // The logo without its tile. "mask" paints white where it may be seen; its own size is 512.
  let pad = null;
  function mark(c, img, x, y, s, a, mask) {
    if (a <= 0 || !img) return; c.save(); c.globalAlpha = clamp(a);
    if (mask) { pad ||= document.createElement('canvas'); pad.width = pad.height = BOX; const m = pad.getContext('2d'); mask(m); m.globalCompositeOperation = 'source-in'; m.drawImage(img, 0, 0, BOX, BOX); img = pad; }
    c.drawImage(img, x - s / 2, y - s / 2, s, s); c.restore();
  }
  const bloom = p => m => { const r = p * 330, g = m.createRadialGradient(256, 256, Math.max(0, r - 110), 256, 256, r + 1); g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0'); m.fillStyle = g; m.fillRect(0, 0, BOX, BOX); };
  // The lines of the logo: the S as one closed loop, and the four petals from the middle outwards.
  const curve = l => { const o = [], P = i => l[clamp(i, 0, l.length - 1)]; for (let i = 0; i < l.length - 1; i++) for (let j = 0; j < 14; j++) { const t = j / 14, [a, b, d, e] = [P(i - 1), P(i), P(i + 1), P(i + 2)]; o.push([0, 1].map(k => .5 * (2 * b[k] + (d[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * t * t + (3 * b[k] - a[k] - 3 * d[k] + e[k]) * t * t * t))); } o.push(l.at(-1)); return o; };
  const S = curve([[345, 175], [322, 98], [255, 70], [196, 108], [184, 172], [214, 238], [270, 290], [318, 340], [320, 398], [262, 438], [196, 412], [164, 350], [186, 294], [250, 262], [318, 222], [345, 175]]);
  const flip = l => l.map(([x, y]) => [512 - x, y]), L1 = [[236, 325], [180, 310], [132, 256], [108, 190], [108, 140], [150, 146], [190, 172]], L2 = [[268, 340], [200, 352], [130, 334], [82, 290], [48, 238], [110, 226], [176, 236], [232, 300]];
  const PETALS = [L2, flip(L2), L1, flip(L1)].map(curve);
  const line = (c, l, p) => { const n = clamp(p) * (l.length - 1), k = Math.floor(n); c.beginPath(); for (let i = 0; i <= k; i++) i ? c.lineTo(...l[i]) : c.moveTo(...l[i]); const a = l[k], b = l[Math.min(k + 1, l.length - 1)], e = [mix(a[0], b[0], n - k), mix(a[1], b[1], n - k)]; c.lineTo(...e); return e; };
  function spark(c, x, y, k, a) { glow(c, x, y, 70 * k, '255,226,150', a); glow(c, x, y, 16 * k, '255,255,255', a); }

  // 1. A lotus of light opens, and the logo is its heart.
  function lotus(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, y = h * .43; sky(c, w, h, NIGHT); stars(c, w, h, t, .5, k); glow(c, x, y, 470 * k * out(part(t, .2, 2)), GOLD, .4 * part(t, .2, 1.6));
    const rows = [[12, 292, 60, BLUE, .1, 15], [12, 240, 52, '196,176,255', .35, 0], [12, 186, 42, GOLD, .6, 15]];
    rows.forEach(([n, l, b, rgb, at, turn], r) => { for (let i = 0; i < n; i++) { const p = part(t, at + i * .025, at + 1.35 + i * .025); if (p <= 0) continue; const e = back(p), L = l * k * e, B = b * k * out(p);
      c.save(); c.translate(x, y); c.rotate(TAU * i / n + turn * Math.PI / 180 + (1 - out(p)) * .9 + Math.sin(t * .6 + r) * .02); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-B * 1.35, -L * .38, -B, -L * .78, 0, -L); c.bezierCurveTo(B, -L * .78, B * 1.35, -L * .38, 0, 0);
      const g = c.createLinearGradient(0, 0, 0, -L); g.addColorStop(.3, `rgba(${rgb},0)`); g.addColorStop(1, `rgba(${rgb},.3)`); c.fillStyle = g; c.fill(); c.strokeStyle = g; c.lineWidth = 5 * k; c.stroke(); c.strokeStyle = `rgba(${rgb},${.7 * out(p)})`; c.lineWidth = 1.6 * k; c.stroke(); c.restore(); } });
    const d = part(t, .9, 1.5); for (let i = 0; i < 3; i++) glow(c, x, y, 260 * k, '13,15,48', .95 * d); glow(c, x, y, 260 * k, '255,236,190', .8 * Math.sin(part(t, .8, 2) * Math.PI));
    const p = part(t, 1, 1.9); mark(c, o.img, x, y, 330 * k * mix(.7, 1, out(p)), p, bloom(out(p))); greet(c, o.hello, x, y + 362 * k, 50 * k, w * .86, out(part(t, 1.7, 2.6)));
  }

  // 2. One spark flies in, paints the logo and writes the greeting.
  function light(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, y = h * .41, s = 470 * k, f = s / BOX, X = p => [x + (p[0] - 256) * f, y + (p[1] - 256) * f]; sky(c, w, h, ['#070820', '#14163f', '#241d49']); stars(c, w, h, t, .45, k); glow(c, x, y, 480 * k, '110,110,230', .32 * part(t, .5, 2));
    const fly = soft(part(t, 0, .55)), a = [-60, h * .2], e = X(S[0]), way = u => [mix(a[0], e[0], u), mix(a[1], e[1], u) - Math.sin(u * Math.PI) * -h * .2];
    const ps = soft(part(t, .5, 1.45)), pp = soft(part(t, 1.3, 1.95)); let heads = [];
    if (t < .62) { for (let i = 0; i < 40; i++) { const u = fly - i * .012; if (u > 0) glow(c, ...way(u), (22 - i * .45) * k, GOLD, .5 * (1 - i / 40)); } heads = [way(fly)]; }
    else if (ps < 1) heads = [X(line(c, S, ps))]; else if (pp > 0 && pp < 1) heads = PETALS.map(l => X(line(c, l, pp)));
    mark(c, o.img, x, y, s, 1, m => { m.strokeStyle = '#fff'; m.lineCap = m.lineJoin = 'round'; m.shadowColor = '#fff'; m.shadowBlur = 14; if (ps > 0) { m.lineWidth = 74; line(m, S, ps); m.stroke(); } if (pp > 0) { m.lineWidth = 44; for (const l of PETALS) { line(m, l, pp); m.stroke(); } } const e = part(t, 1.8, 2.3); if (e > 0) { m.fillStyle = `rgba(255,255,255,${e})`; m.fillRect(0, 0, BOX, BOX); } });
    // The fresh paint is still bright.
    if (ps > 0 && t < 2.1) { c.save(); c.translate(x, y); c.scale(f, f); c.translate(-256, -256); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; const hot = (l, p, W) => { const n = l.length - 1, b = Math.floor(p * n); for (let i = Math.max(0, b - 40); i < b; i++) { c.beginPath(); c.moveTo(...l[i]); c.lineTo(...l[i + 1]); const q = (i - b + 40) / 40; c.strokeStyle = `rgba(255,220,150,${.4 * q * q})`; c.lineWidth = W * q; c.stroke(); } }; if (ps < 1) hot(S, ps, 46); if (pp > 0 && pp < 1) PETALS.forEach(l => hot(l, pp, 22)); c.restore(); }
    const g = part(t, 1.95, 2.75), hx = greet(c, o.hello, x, y + 338 * k, 52 * k, w * .86, soft(g), true); if (g > 0 && g < 1) heads = [[hx, y + 338 * k]]; for (const q of heads) spark(c, ...q, k, heads.length > 1 ? .7 : 1);
  }

  // 3. Threads of silk flow in and wind themselves into the logo.
  function silk(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, y = h * .41, s = 460 * k, f = s / BOX, n = 34, N = 150; sky(c, w, h, ['#0a0c2a', '#1a1b4c', '#33264f']); stars(c, w, h, t, .3, k); glow(c, x, y, 500 * k, '120,110,235', .34 * part(t, .2, 1.6));
    const fade = 1 - part(t, 1.75, 2.25), show = part(t, 1.55, 2.3), on = part(t, 0, .4);
    if (fade > 0) { c.save(); c.globalCompositeOperation = 'lighter'; c.lineWidth = 1.5 * k; for (let j = 0; j < n; j++) { const v = j / (n - 1) - .5, gold = v > .22; c.beginPath();
      for (let i = 0; i <= N; i++) { const u = i / N, m = soft(part(t, .45 + .35 * u, 1.35 + .35 * u)), q = S[Math.round(u * (S.length - 1))], q2 = S[Math.min(S.length - 1, Math.round(u * (S.length - 1)) + 1)], q0 = S[Math.max(0, Math.round(u * (S.length - 1)) - 1)], an = Math.atan2(q2[1] - q0[1], q2[0] - q0[0]);
        const wx = mix(-.08, 1.08, u) * w, wy = y + Math.sin(u * 5.2 + t * 1.6) * 120 * k + Math.sin(u * 9 - t * 2.1 + v * 3) * 46 * k + v * (190 * Math.sin(u * 4 + t * 1.3) + 40) * k, tx = x + (q[0] - Math.sin(an) * v * 62 - 256) * f, ty = y + (q[1] + Math.cos(an) * v * 62 - 256) * f; const X = mix(wx, tx, m), Y = mix(wy, ty, m); i ? c.lineTo(X, Y) : c.moveTo(X, Y); }
      c.strokeStyle = gold ? `rgba(255,208,130,${.55 * fade * on})` : `rgba(${Math.round(mix(120, 190, v + .5))},${Math.round(mix(130, 175, v + .5))},255,${.34 * fade * on})`; c.stroke(); } c.restore(); }
    if (show > 0) { glow(c, x, y, 330 * k, '255,236,200', .3 * Math.sin(show * Math.PI)); const pp = out(part(t, 1.6, 2.4)); mark(c, o.img, x, y, s, 1, m => { m.lineCap = m.lineJoin = 'round'; m.strokeStyle = `rgba(255,255,255,${show})`; m.lineWidth = 74; line(m, S, 1); m.stroke(); m.strokeStyle = '#fff'; m.lineWidth = 46; if (pp > 0) for (const l of PETALS) { line(m, l, pp); m.stroke(); } const e = part(t, 2.1, 2.6); m.fillStyle = `rgba(255,255,255,${e})`; m.fillRect(0, 0, BOX, BOX); }); }
    greet(c, o.hello, x, y + 338 * k, 52 * k, w * .86, out(part(t, 1.9, 2.8)));
  }

  // 4. A galaxy turns, and its stars become the logo.
  let grains = null;
  function dust(img) { if (grains || !img) return grains || []; const n = document.createElement('canvas'); n.width = n.height = 256; const c = n.getContext('2d', { willReadFrequently: true }); c.drawImage(img, 0, 0, 256, 256); const d = c.getImageData(0, 0, 256, 256).data, r = dice(23), l = []; for (let i = 0; i < 90000 && l.length < 3600; i++) { const x = Math.floor(r() * 256), y = Math.floor(r() * 256), q = (y * 256 + x) * 4; if (d[q + 3] > 120) l.push([x * 2 - 256, y * 2 - 256, `rgb(${d[q]},${d[q + 1]},${d[q + 2]})`, r(), r(), r()]); } return grains = l; }
  function galaxy(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, y = h * .41, s = 470 * k, f = s / BOX; sky(c, w, h, ['#05061a', '#10123a', '#211b45']); stars(c, w, h, t, .5, k); const all = soft(part(t, .7, 1.9)); glow(c, x, y, mix(260, 480, all) * k, '150,130,255', mix(.55, .32, all)); glow(c, x, y, 120 * k, '255,226,170', .7 * (1 - all));
    const left = 1 - part(t, 2, 2.5), on = part(t, 0, .5); if (left > 0) { c.save(); c.globalCompositeOperation = 'lighter'; for (const [px, py, col, a, b, d] of dust(o.img)) { const p = soft(part(t, .55 + d * .45, 1.45 + d * .5)), r = (.06 + Math.pow(b, .8)) * 470 * k, arm = Math.floor(a * 3) * TAU / 3 + (a * 3 % 1 - .5) * 1.1, an = arm + b * 4.2 - t * (2.6 - b * 1.3) - p * 1.6, gx = Math.cos(an) * r, gy = Math.sin(an) * r * .42, tilt = -.32;
        const X = x + mix(gx * Math.cos(tilt) - gy * Math.sin(tilt), px * f, p), Y = y + mix(gx * Math.sin(tilt) + gy * Math.cos(tilt), py * f, p), q = mix(1.2 + d * 1.6, 2.6, p) * k; c.globalAlpha = on * left * mix(.35 + d * .6, .8, p); c.fillStyle = col; c.fillRect(X - q / 2, Y - q / 2, q, q); } c.restore(); }
    mark(c, o.img, x, y, s, part(t, 1.75, 2.35)); glow(c, x, y, 360 * k, '255,240,210', .28 * Math.sin(part(t, 1.7, 2.6) * Math.PI)); greet(c, o.hello, x, y + 338 * k, 52 * k, w * .86, out(part(t, 2, 2.9)));
  }

  // 5. The sun rises over the Earth, and the light becomes the logo.
  const CITIES = (r => Array.from({ length: 420 }, () => { const g = Math.floor(r() * 26), s = dice(g * 97 + 3); s(); return [s() + (r() - .5) * .07, s() * .9 + (r() - .5) * .1, r()]; }))(dice(41));
  function world(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, top = h * .66, R = Math.max(w * .95, 900 * k), cy = top + R, up = out(part(t, .1, 1.7)), y = mix(top + 20 * k, h * .36, soft(part(t, .55, 1.9))); sky(c, w, h, ['#03040f', '#090d2c', '#141a4a']); stars(c, w, h, t, 1 - .5 * up, k);
    glow(c, x, top, 760 * k * up, '90,140,255', .5 * up); glow(c, x, y, 520 * k * up, '255,196,120', .5 * up);
    c.save(); c.translate(x, top); c.scale(1, .035); glow(c, 0, 0, w * .75 * up, '255,240,215', .95 * up); c.restore();
    c.save(); c.beginPath(); c.arc(x, cy, R, 0, TAU); c.clip(); const g = c.createLinearGradient(0, top, 0, h); g.addColorStop(0, '#1d3a86'); g.addColorStop(.14, '#0f1f56'); g.addColorStop(1, '#060a22'); c.fillStyle = g; c.fillRect(0, top, w, h - top); glow(c, x, top, 520 * k * up, '150,190,255', .55 * up);
    for (const [a, b, d] of CITIES) { const X = ((a + t * .012) % 1 * 1.5 - .25) * w, z = b * b, Y = top + 14 * k + Math.pow(X - x, 2) / (2 * R) + z * (h - top) * 1.1; c.fillStyle = `rgba(255,214,140,${(.25 + .6 * d) * (.35 + z) * part(t, .1, .8)})`; const q = (1.2 + 2 * z * d) * k * 1.3; c.fillRect(X, Y, q * 1.4, q); } c.restore();
    c.save(); c.beginPath(); c.arc(x, cy, R, Math.PI * 1.1, Math.PI * 1.9); const e = c.createRadialGradient(x, top, 0, x, top, w * .62); e.addColorStop(0, `rgba(255,250,235,${up})`); e.addColorStop(.35, `rgba(150,195,255,${.8 * up})`); e.addColorStop(1, 'rgba(80,130,255,0)'); c.strokeStyle = e; c.lineWidth = 3.5 * k; c.shadowColor = 'rgba(130,180,255,.9)'; c.shadowBlur = 22 * k; c.stroke(); c.restore();
    const p = part(t, .9, 2); glow(c, x, y, mix(120, 300, p) * k, '255,250,235', up * mix(1, .12, soft(p))); mark(c, o.img, x, y, 430 * k * mix(.35, 1, out(p)), p * 1.5, bloom(out(p))); greet(c, o.hello, x, top + 128 * k, 52 * k, w * .86, out(part(t, 1.7, 2.6)));
  }

  // 0. Sagi's core builds itself out of the night: the light in the middle, the rings, her S, then the greeting.
  const TINT = { gold: ['242,193,78', '255,226,154'], cyan: ['79,216,224', '180,243,246'], rose: ['255,122,168', '255,194,215'], green: ['91,227,154', '185,245,211'] };
  function boot(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, y = h * .42, R = 230 * k, [A, AT] = TINT[o.tint] || TINT.gold, CY = o.tint === 'cyan' ? '242,193,78' : '79,216,224';
    const g0 = c.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * .7); g0.addColorStop(0, '#13284a'); g0.addColorStop(.5, '#0a1426'); g0.addColorStop(1, '#040811'); c.fillStyle = g0; c.fillRect(0, 0, w, h);
    c.strokeStyle = `rgba(${CY},${.06 * part(t, 0, .8)})`; c.lineWidth = 1; c.beginPath(); for (let gx = (x % 44); gx < w; gx += 44) { c.moveTo(gx, 0); c.lineTo(gx, h); } for (let gy = (y % 44); gy < h; gy += 44) { c.moveTo(0, gy); c.lineTo(w, gy); } c.stroke();
    glow(c, x, y, R * 1.9 * out(part(t, 0, 1.4)), A, .22 * part(t, 0, 1));
    const ring = (r, wd, col, a, from, len, dash, spin) => { const p = out(part(t, from, from + .9)); if (p <= 0) return; c.save(); c.translate(x, y); c.rotate(spin * t + (1 - p) * -1.2); c.strokeStyle = `rgba(${col},${a})`; c.lineWidth = wd * k; c.lineCap = 'round'; c.setLineDash(dash.map(d => d * k)); c.beginPath(); c.arc(0, 0, r * k, 0, TAU * p * len); c.stroke(); c.restore(); };
    ring(178, 1.2, CY, .6, .25, 1, [60, 10, 4, 10], -.18); ring(156, 4.6, A, 1, .4, 1, [70, 40, 18, 40], .32); ring(128, 1.8, CY, .9, .55, 1, [28, 10], .55); ring(108, 7, A, .16, .7, 1, [1.2, 3.6], .1);
    const tk = part(t, .9, 1.7); if (tk > 0) { c.save(); c.translate(x, y); c.rotate(t * .08); c.strokeStyle = `rgba(${CY},.55)`; c.lineWidth = 1 * k; c.beginPath(); for (let i = 0; i < 90 * tk; i++) { const a = i * TAU / 90, r2 = (i % 9 ? 209 : 200) * k; c.moveTo(Math.cos(a) * 220 * k, Math.sin(a) * 220 * k); c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); } c.stroke(); c.restore(); }
    const hp = back(part(t, .15, 1.1)); if (hp > 0) { const r = 96 * k * hp, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, '#fffaf0'); g.addColorStop(.32, `rgb(${AT})`); g.addColorStop(.66, `rgba(${A},.6)`); g.addColorStop(1, `rgba(${A},0)`); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    const sp = soft(part(t, 1.1, 2)); if (sp > 0) { c.save(); c.translate(x, y); c.scale(1.15 * k, 1.15 * k); c.translate(-208.5, -211); const p = new Path2D('M232 186c-6-9-15-13-24-13-14 0-24 8-24 19 0 25 50 13 50 39 0 11-11 19-26 19-11 0-21-5-27-13'); c.strokeStyle = 'rgba(44,29,4,.88)'; c.lineWidth = 7.5; c.lineCap = 'round'; c.setLineDash([230 * sp, 460]); c.stroke(p); c.restore(); }
    greet(c, o.hello, x, y + 290 * k, 44 * k, w * .86, out(part(t, 1.9, 2.7)));
    c.fillStyle = `rgba(${A},${.8 * part(t, 2.2, 2.9)})`; c.font = `600 ${13 * k}px Sora, Geist, sans-serif`; c.textAlign = 'center'; c.fillText('S  A  G  I', x, y + 346 * k);
  }

  // The start-up in the colours of the chosen home design: light gathers into Sagi's core, her S glows in it, then the greeting.
  const DOTS = (r => Array.from({ length: 1300 }, (_, i) => { const ring = i % 4, a = r() * TAU; return [ring, a, r() * TAU, .6 + r() * 1.8, r(), r()]; }))(dice(11));
  const PAL = { night: { bg: ['#0e1a36', '#070b18', '#03050b'], dot: ['242,193,78', '79,216,224'], ink: '238,243,255', fade: '4,8,17' }, paper: { bg: ['#fff7e4', '#f6f0e6', '#ece6dc'], dot: ['201,138,18', '70,90,140'], ink: '29,36,51', fade: '246,240,230' }, green: { bg: ['#04170c', '#020c06', '#010603'], dot: ['125,255,164', '110,242,255'], ink: '182,255,201', fade: '1,6,3' } };
  function dawn(c, w, h, t, o) {
    const P = PAL[o.pal] || PAL.night, k = Math.min(w, h) / 800, x = w / 2, y = h * .43, day = o.pal === 'paper';
    const g0 = c.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * .75); P.bg.forEach((col, i) => g0.addColorStop(i / 2, col)); c.fillStyle = g0; c.fillRect(0, 0, w, h);
    if (!day) stars(c, w, h, t, .35 * part(t, 0, .8), k);
    glow(c, x, y, 300 * k * out(part(t, .2, 1.6)), P.dot[0], (day ? .18 : .26) * part(t, .2, 1.2));
    c.save(); if (!day) c.globalCompositeOperation = 'lighter';
    const far = Math.max(w, h) * .62, spin = t * .25;
    for (const [ring, a, a0, sz, d, tw] of DOTS) {
      const p = soft(part(t, .05 + d * .45, .95 + d * .55)), R = [62, 96, 128, 156][ring] * k * (1 + .03 * Math.sin(t * 2 + a * 3)), an = a + spin * (ring % 2 ? -1 : 1) * (.6 + ring * .15);
      const sx = x + Math.cos(a0 + (1 - p) * 1.4) * far * (1 - p * .2), sy = y + Math.sin(a0 + (1 - p) * 1.4) * far * .7, X = mix(sx, x + Math.cos(an) * R, p), Y = mix(sy, y + Math.sin(an) * R, p);
      c.globalAlpha = (day ? .55 : .7) * part(t, 0, .4) * (.45 + .55 * Math.abs(Math.sin(t * 2.2 + tw * 9))); c.fillStyle = `rgb(${P.dot[ring % 2 ? 1 : 0]})`; const q = sz * k * mix(1.6, 1, p); c.fillRect(X - q / 2, Y - q / 2, q, q);
    }
    c.restore(); c.globalAlpha = 1;
    const lp = part(t, .9, 1.6); if (o.img && lp > 0) { const z = 150 * k * mix(.8, 1, out(lp)); glow(c, x, y, z * 1.1, day ? '255,220,150' : '255,236,190', .35 * lp); c.save(); c.globalAlpha = out(lp); c.drawImage(o.img, x - z / 2, y - z / 2, z, z); c.restore(); }
    else glow(c, x, y, 70 * k * out(part(t, .6, 1.4)), '255,248,230', .9 * part(t, .6, 1.2));
    const tp = out(part(t, 1.5, 2.3)); if (tp > 0) { c.save(); c.globalAlpha = tp; c.fillStyle = `rgb(${P.ink})`; c.textAlign = 'center'; c.textBaseline = 'middle'; const f = o.pal === 'green' ? 'Mono, monospace' : 'Sora, Geist, sans-serif'; c.font = `600 ${fit(c, o.hello, 46 * k, w * .86)}px ${f}`; c.fillText(o.hello, x, y + 236 * k + (1 - tp) * 14 * k); c.font = `600 ${12 * k}px ${f}`; c.fillStyle = `rgba(${P.dot[0]},${.85 * tp})`; c.fillText('S  A  G  I', x, y + 286 * k); c.restore(); }
  }
  const ALL = [['Dawn', dawn], ['Boot', boot], ['Lotus', lotus], ['Light', light], ['Silk', silk], ['Galaxy', galaxy], ['World', world]], LONG = 3.2;
  // Sagi greets in the language of the computer: morning, day, evening.
  const HI = { en: 'Good morning|Good afternoon|Good evening', es: 'Buenos d\u00edas|Buenas tardes|Buenas noches', fr: 'Bonjour|Bonjour|Bonsoir', de: 'Guten Morgen|Guten Tag|Guten Abend', it: 'Buongiorno|Buon pomeriggio|Buonasera', pt: 'Bom dia|Boa tarde|Boa noite', nl: 'Goedemorgen|Goedemiddag|Goedenavond', pl: 'Dzie\u0144 dobry|Dzie\u0144 dobry|Dobry wiecz\u00f3r', sv: 'God morgon|God eftermiddag|God kv\u00e4ll', tr: 'G\u00fcnayd\u0131n|\u0130yi g\u00fcnler|\u0130yi ak\u015famlar', id: 'Selamat pagi|Selamat siang|Selamat malam', ru: '\u0414\u043e\u0431\u0440\u043e\u0435 \u0443\u0442\u0440\u043e|\u0414\u043e\u0431\u0440\u044b\u0439 \u0434\u0435\u043d\u044c|\u0414\u043e\u0431\u0440\u044b\u0439 \u0432\u0435\u0447\u0435\u0440', ja: '\u304a\u306f\u3088\u3046\u3054\u3056\u3044\u307e\u3059|\u3053\u3093\u306b\u3061\u306f|\u3053\u3093\u3070\u3093\u306f', ko: '\uc88b\uc740 \uc544\uce68\uc774\uc5d0\uc694|\uc548\ub155\ud558\uc138\uc694|\uc88b\uc740 \uc800\ub141\uc774\uc5d0\uc694', zh: '\u65e9\u4e0a\u597d|\u4e0b\u5348\u597d|\u665a\u4e0a\u597d' };
  const hello = (name, h = new Date().getHours(), l = navigator.language.slice(0, 2)) => (HI[l] || HI.en).split('|')[h >= 17 || h < 5 ? 2 : h < 12 ? 0 : 1] + (name ? ', ' + name : '');
  function frame(cv, n, t, o) { const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); ALL[n][1](c, w, h, t, o); }
  // Plays once and ends. "stop" ends it early.
  function play(cv, n, o, end) { const still = matchMedia('(prefers-reduced-motion:reduce)').matches; let t0 = 0, off = false; const step = now => { if (off) return; t0 ||= now; const t = (now - t0) / 1000; frame(cv, n, still ? LONG : Math.min(t, o.long || LONG), o); if (t < (still ? 1 : o.long || LONG)) requestAnimationFrame(step); else { off = true; end?.(); } }; requestAnimationFrame(step); return () => { off = true; }; }
  // In Sagi's own window this is the first thing on the page, before the app itself. It covers everything until the flower is
  // open, the greeting was there for a moment and the app is ready. A busy computer makes it slower, but nothing is left out.
  const PICK = 0, END = 2.6; let over = null, ready = false, on = false, seen = 0;
  function open() {
    const shell = window.chrome?.webview; if (!shell) return;
    let name = '', tint = 'gold', home = ''; try { const st = JSON.parse(localStorage.getItem('sagi.settings')); name = st?.name || ''; tint = st?.look?.tint || 'gold'; home = st?.look?.home || ''; } catch { }
    const pal = home === 'daylight' ? 'paper' : home === 'terminal' ? 'green' : 'night', P = PAL[pal];
    const cv = document.createElement('canvas'), img = new Image(), still = matchMedia('(prefers-reduced-motion:reduce)').matches, o = { img: null, hello: hello(name), tint, pal }; on = true; img.src = '/icon.png';
    cv.id = 'opening'; cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9999;background:rgb(' + P.fade + ');transition:opacity .5s'; document.body.prepend(cv); shell.postMessage('bar:#0a1426,#eaf2ff');
    over = new Promise(done => {
      let t = 0, last = 0, skip = false, told = false, bye = 0; const began = performance.now(), press = () => { skip = true; };
      cv.onclick = press; addEventListener('keydown', press, true);
      const step = now => {
        // Never more than a small step, so that a slow moment does not jump over a part.
        if (seen || now - began > 5000) t += Math.min(.1, last ? (now - last) / 1000 : 0); last = now; // it waits until the window really shows it
        frame(cv, PICK, still ? END : t, o);
        // With "Animation effects" off in Windows nothing moves: the finished flower comes softly out of the night.
        if (still && t < .7) { const c = cv.getContext('2d'); c.fillStyle = `rgba(${P.fade},${1 - t / .7})`; c.fillRect(0, 0, cv.clientWidth, cv.clientHeight); }
        if (!told) { told = true; requestAnimationFrame(() => shell.postMessage('ready')); }
        if (!bye && (ready && (skip || t >= (still ? 3 : END)) || performance.now() - began > 15000)) { bye = now; removeEventListener('keydown', press, true); }
        // First the flower goes into the night, then the night lifts. So two greetings are never on top of each other.
        if (bye) { const c = cv.getContext('2d'); c.fillStyle = `rgba(${P.fade},${clamp((now - bye) / 380)})`; c.fillRect(0, 0, cv.clientWidth, cv.clientHeight); }
        if (bye && now - bye > 430) { on = false; window.edge?.(); cv.style.pointerEvents = 'none'; cv.style.opacity = 0; setTimeout(() => cv.remove(), 550); return done(); }
        requestAnimationFrame(step);
      };
      Promise.race([document.fonts.load('600 40px Sora'), new Promise(r => setTimeout(r, 2500))]).catch(() => { }).then(() => { if (img.naturalWidth) o.img = img; requestAnimationFrame(step); });
    });
  }
  return { open, get over() { return over; }, get on() { return on; }, free() { ready = true; }, go() { seen = 1; }, ALL, LONG, hello, frame, play };
})();
Welcome.open();
