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
  function logo(c, img, x, y, s, a) { if (a <= 0 || s <= 0 || !img) return; c.save(); c.globalAlpha = clamp(a); c.drawImage(img, x - s / 2, y - s / 2, s, s); c.restore(); }
  function words(c, text, x, y, size, a, rgb = INK) { if (a <= 0) return; c.font = `${size}px Marcellus, Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = `rgba(${rgb},${clamp(a)})`; c.fillText(text, x, y); }
  const fit = (c, text, size, max) => { c.font = `${size}px Marcellus, Georgia, serif`; return Math.min(size, size * max / c.measureText(text).width); };
  const NIGHT = ['#0b0e2b', '#171b48', '#2a2350'];

  // 1. The sun comes up behind the logo.
  function sunrise(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, up = out(part(t, .1, 2.2)), y = h * .42, line = h * .7, sun = mix(line + 170 * k, y, up);
    const m = (a, b) => { const p = [1, 3, 5].map(i => Math.round(mix(parseInt(a.substr(i, 2), 16), parseInt(b.substr(i, 2), 16), up))); return `rgb(${p})`; };
    sky(c, w, h, [m('#080a22', '#27306f'), m('#11143a', '#6f5a93'), m('#1b1b46', '#e2a06b'), m('#1b1b46', '#f6d28a')]); stars(c, w, h, t, 1 - up, k);
    glow(c, x, sun, 620 * k, '255,214,130', .25 + .6 * up);
    c.save(); c.translate(x, sun); for (let i = 0; i < 28; i++) { c.rotate(TAU / 28); const l = (i % 2 ? 250 : 320) * k * up * (1 + .04 * Math.sin(t * 2 + i)); c.fillStyle = `rgba(255,236,185,${.17 * up})`; c.beginPath(); c.moveTo(-7 * k, -140 * k); c.lineTo(0, -140 * k - l); c.lineTo(7 * k, -140 * k); c.fill(); } c.restore();
    c.fillStyle = `rgba(255,240,200,${.35 + .55 * up})`; c.beginPath(); c.arc(x, sun, 138 * k, 0, TAU); c.fill(); logo(c, o.img, x, sun, 190 * k, part(t, .9, 1.7));
    // Hills in front, the near one darker.
    for (const [b, a, f, col] of [[line, 26, 1.1, '#3c3a78'], [line + 50 * k, 34, 1.7, '#232657'], [line + 110 * k, 22, 2.6, '#12153a']]) { c.fillStyle = col; c.beginPath(); c.moveTo(0, h); for (let i = 0; i <= 60; i++) c.lineTo(w * i / 60, b + Math.sin(i / 60 * TAU * f * .8 + f * 5) * a * k); c.lineTo(w, h); c.fill(); }
    words(c, o.hello, x, line + 128 * k + (1 - out(part(t, 1.5, 2.3))) * 18 * k, fit(c, o.hello, 54 * k, w * .86), part(t, 1.5, 2.3));
  }

  // 2. A lotus of golden lines opens around the logo.
  function lotus(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, y = h * .43; sky(c, w, h, NIGHT); stars(c, w, h, t, .5, k); glow(c, x, y, 430 * k * out(part(t, .2, 2)), GOLD, .4 * part(t, .2, 1.6));
    const rows = [[10, 270, 58, BLUE, .1, 18], [10, 218, 52, '196,176,255', .35, 0], [8, 168, 44, GOLD, .6, 22]];
    rows.forEach(([n, l, b, rgb, at, turn], r) => { for (let i = 0; i < n; i++) { const p = part(t, at + i * .03, at + 1.35 + i * .03); if (p <= 0) continue; const e = back(p), L = l * k * e, B = b * k * out(p);
      c.save(); c.translate(x, y); c.rotate(TAU * i / n + turn * Math.PI / 180 + (1 - out(p)) * .9 + Math.sin(t * .6 + r) * .02); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-B * 1.35, -L * .38, -B, -L * .78, 0, -L); c.bezierCurveTo(B, -L * .78, B * 1.35, -L * .38, 0, 0);
      const g = c.createLinearGradient(0, 0, 0, -L); g.addColorStop(.3, `rgba(${rgb},.03)`); g.addColorStop(1, `rgba(${rgb},.34)`); c.fillStyle = g; c.fill(); c.strokeStyle = `rgba(${rgb},${.85 * out(p)})`; c.lineWidth = 2.4 * k; c.stroke(); c.restore(); } });
    glow(c, x, y, 200 * k, '255,236,190', .7 * part(t, 1, 1.7)); logo(c, o.img, x, y, 176 * k * back(part(t, 1.05, 1.75)), part(t, 1.05, 1.4));
    words(c, o.hello, x, y + 355 * k + (1 - out(part(t, 1.7, 2.4))) * 18 * k, fit(c, o.hello, 52 * k, w * .86), part(t, 1.7, 2.4));
  }

  // 3. Rings lock into place around the logo, like a machine that starts.
  function rings(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, y = h * .42; sky(c, w, h, ['#050a1c', '#081634', '#0a1d40']); glow(c, x, y, 460 * k, '64,170,255', .3 * part(t, 0, 1));
    c.strokeStyle = 'rgba(110,190,255,.06)'; c.lineWidth = k; for (let i = -12; i < 13; i++) { const s = 64 * k; c.beginPath(); c.moveTo(x + i * s, 0); c.lineTo(x + i * s, h); c.moveTo(0, y + i * s); c.lineTo(w, y + i * s); c.stroke(); }
    const C = '120,205,255', arc = (r, a, b, l, al, rgb = C) => { c.beginPath(); c.arc(x, y, r * k, a, b); c.lineWidth = l * k; c.strokeStyle = `rgba(${rgb},${al})`; c.stroke(); };
    const spin = (at, v, d = 1.5) => { const p = part(t, at, at + d); return (1 - out(p)) * v + t * v * .035; };
    let p = out(part(t, .1, 1)); for (let i = 0; i < 90; i++) { if (i / 90 > p) break; const a = i * TAU / 90 - Math.PI / 2 + spin(.1, 1.5); arc(272, a, a + .022, i % 5 ? 12 : 24, i % 5 ? .4 : .9); }
    p = out(part(t, .3, 1.2)); for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + spin(.3, -5); arc(240, a, a + 1.5 * p, 5, .9); arc(228, a + .3, a + .3 + .7 * p, 2, .5, GOLD); }
    p = out(part(t, .5, 1.4)); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + spin(.5, 6); arc(196, a, a + .82 * p, 15, .24); arc(196, a, a + .1 * p, 15, .95, GOLD); }
    p = out(part(t, .7, 1.6)); arc(160, -Math.PI / 2, -Math.PI / 2 + TAU * p, 2.5, .8); arc(308, -Math.PI / 2, -Math.PI / 2 - TAU * p, 1.5, .4);
    const f = part(t, 1.5, 2.1); if (f > 0 && f < 1) arc(mix(150, 420, out(f)), 0, TAU, 5, .7 * (1 - f)); logo(c, o.img, x, y, 200 * k * mix(.8, 1, out(part(t, 1.1, 1.6))), part(t, 1.1, 1.5));
    words(c, o.hello, x, y + 372 * k, fit(c, o.hello, 50 * k, w * .86), part(t, 1.6, 2.1) * (t < 1.9 && Math.floor(t * 22) % 3 === 0 ? .4 : 1), '226,243,255');
  }

  // 4. A voice becomes a circle, and says hello in Telugu, Hindi and English.
  function voice(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, y = h * .42, roll = soft(part(t, 1, 1.9)), R = 190 * k, on = out(part(t, 0, .5)); sky(c, w, h, ['#0d0f30', '#1c1c4f', '#3a2456']); stars(c, w, h, t, .3, k);
    glow(c, x, y, 420 * k, '150,120,255', .3 * on); glow(c, x, y, 260 * k, GOLD, .4 * roll);
    [[BLUE, .85, 0, 1], ['200,140,255', .7, 1.3, .8], [GOLD, .95, 2.6, .62]].forEach(([rgb, al, f, amp]) => { c.beginPath(); const N = 220, half = Math.min(w * .44, 520 * k);
      for (let i = 0; i <= N; i++) { const u = i / N, e = Math.pow(Math.sin(u * Math.PI), 2), talk = mix(.55 + .45 * Math.abs(Math.sin(t * 5 + f)), .3, roll), v = (Math.sin(u * 17 + t * 9 + f) * .6 + Math.sin(u * 31 - t * 7 + f * 2) * .4) * amp * talk * on;
        const a = u * TAU - Math.PI / 2, rr = R + (Math.sin(a * 6 + t * 4 + f) * .6 + Math.sin(a * 9 - t * 3 + f) * .4) * 15 * k * amp, X = mix(x + (u - .5) * 2 * half * on, x + Math.cos(a) * rr, roll), Y = mix(y + v * e * 120 * k, y + Math.sin(a) * rr, roll); i ? c.lineTo(X, Y) : c.moveTo(X, Y); }
      c.strokeStyle = `rgba(${rgb},${al * on})`; c.lineWidth = 3.4 * k; c.lineJoin = 'round'; c.shadowColor = `rgba(${rgb},.9)`; c.shadowBlur = 14 * k; c.stroke(); c.shadowBlur = 0; });
    logo(c, o.img, x, y, 210 * k * back(part(t, 1.45, 2.1)), part(t, 1.45, 1.8));
    [['నమస్కారం', .15, .75], ['नमस्ते', .8, 1.4]].forEach(([s, a, b]) => words(c, s, x, y + 325 * k, 54 * k, Math.min(part(t, a, a + .15), 1 - part(t, b, b + .15))));
    words(c, o.hello, x, y + 325 * k, fit(c, o.hello, 54 * k, w * .86), part(t, 1.6, 2.1));
  }

  // 5. Stars fly together and write the name.
  let dots = null;
  function points() { if (dots) return dots; const n = document.createElement('canvas'); n.width = 900; n.height = 300; const c = n.getContext('2d', { willReadFrequently: true }); c.font = '250px Marcellus, Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('SAGI', 450, 160); const d = c.getImageData(0, 0, 900, 300).data, l = [], r = dice(11); for (let i = 0; i < 60000 && l.length < 1500; i++) { const x = Math.floor(r() * 900), y = Math.floor(r() * 300); if (d[(y * 900 + x) * 4 + 3] > 128) l.push([x - 450, y - 150, r(), r(), r()]); } return dots = l; }
  function stardust(c, w, h, t, o) {
    const k = Math.min(w, h) / 800, x = w / 2, y = h * .44, s = Math.min(k * .9, w / 1000); sky(c, w, h, ['#070820', '#12143c', '#251d4b']); stars(c, w, h, t, .55, k); glow(c, x, y, 480 * k, '110,110,230', .3 + .2 * part(t, 1, 2));
    for (const [px, py, a, b, d] of points()) { const p = soft(part(t, .1 + d * .5, 1.35 + d * .55)), an = a * TAU + (1 - p) * 2.4, far = (.45 + b * .75) * Math.max(w, h) * .62, X = mix(x + Math.cos(an) * far, x + px * s + Math.sin(t * 2 + a * 9) * k, p), Y = mix(y + Math.sin(an) * far, y + py * s + Math.cos(t * 2 + b * 9) * k, p), g = b > .55; c.fillStyle = g ? `rgba(${GOLD},${.35 + .6 * p})` : `rgba(${INK},${.35 + .55 * p})`; const q = mix(1.6, 2.3 + a * 1.4, p) * k; c.fillRect(X - q / 2, Y - q / 2, q, q); }
    const f = part(t, 1.8, 2.5); if (f > 0 && f < 1) { const X = x + mix(-420, 420, soft(f)) * s; glow(c, X, y, 150 * k, '255,244,210', .55 * Math.sin(f * Math.PI)); }
    logo(c, o.img, x, y - 215 * k, 120 * k, part(t, 1.7, 2.3)); words(c, o.hello, x, y + 205 * k + (1 - out(part(t, 1.8, 2.5))) * 16 * k, fit(c, o.hello, 46 * k, w * .86), part(t, 1.8, 2.5));
  }

  const ALL = [['Sunrise', sunrise], ['Lotus', lotus], ['Rings', rings], ['Voice', voice], ['Stars', stardust]], LONG = 3.2;
  const hello = (name, h = new Date().getHours()) => (h < 4 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + (name ? ', ' + name : '');
  function frame(cv, n, t, o) { const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); ALL[n][1](c, w, h, t, o); }
  // Plays once and ends. "stop" ends it early.
  function play(cv, n, o, end) { const still = matchMedia('(prefers-reduced-motion:reduce)').matches; let t0 = 0, off = false; const step = now => { if (off) return; t0 ||= now; const t = (now - t0) / 1000; frame(cv, n, still ? LONG : Math.min(t, o.long || LONG), o); if (t < (still ? 1 : o.long || LONG)) requestAnimationFrame(step); else { off = true; end?.(); } }; requestAnimationFrame(step); return () => { off = true; }; }
  // In Sagi's own window: over everything, until it is over or the owner presses something.
  const PICK = 2; let open1 = null;
  function open() {
    const cv = document.createElement('canvas'), img = new Image(); cv.id = 'opening'; cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9999;background:#0b0e2b;transition:opacity .45s'; document.body.append(cv);
    open1 = new Promise(done => { let stop = null, over = false; const end = () => { if (over) return; over = true; stop?.(); removeEventListener('keydown', end, true); cv.style.opacity = 0; cv.style.pointerEvents = 'none'; setTimeout(() => cv.remove(), 480); done(); };
      cv.onclick = end; addEventListener('keydown', end, true); setTimeout(end, 9000); img.src = '/icon.png';
      Promise.race([Promise.all([img.decode(), document.fonts.load('40px Marcellus')]), new Promise(r => setTimeout(r, 1200))]).catch(() => {}).then(() => { if (!over) stop = play(cv, PICK, { img: img.naturalWidth ? img : null, hello: hello(set.name) }, end); }); });
  }
  return { open, get over() { return open1; }, ALL, LONG, hello, frame, play };
})();
