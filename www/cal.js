'use strict';
// Reads calendar files (iCalendar), the kind Google, Outlook and Apple share. Repeating events and time zones included.
const Cal = (() => {
  const DAY = 864e5, WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  // Outlook writes Windows names for time zones.
  const WIN = { 'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles', 'India Standard Time': 'Asia/Kolkata', 'GMT Standard Time': 'Europe/London', 'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris', 'Singapore Standard Time': 'Asia/Singapore', 'AUS Eastern Standard Time': 'Australia/Sydney', 'Arabian Standard Time': 'Asia/Dubai', 'Tokyo Standard Time': 'Asia/Tokyo', UTC: 'UTC' };
  const formats = {};
  function shown(ms, tz) { // the clock on the wall in that zone, as if it were UTC
    const f = formats[tz] ||= new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    const p = {}; for (const x of f.formatToParts(ms)) p[x.type] = +x.value; return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  function real(wall, tz) { // wall clock -> real time
    if (tz === 'UTC') return wall;
    if (!tz) { const d = new Date(wall); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime(); }
    let t = wall - (shown(wall, tz) - wall); t = wall - (shown(t, tz) - t); return t;
  }
  const zone = z => { if (!z) return null; z = z.replace(/^"|"$/g, ''); z = WIN[z] || z; try { shown(0, z); return z; } catch { return null; } };
  function time(v, params = {}) {
    const m = String(v).match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?/); if (!m) return null;
    return { wall: Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)), day: !m[4], tz: m[7] ? 'UTC' : zone(params.TZID) };
  }
  const at = t => real(t.wall, t.day ? null : t.tz);
  const text = s => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').replace(/\s+/g, ' ').trim();
  function length(s) { const m = String(s).match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/); return m ? ((+m[2] || 0) * 7 * DAY + (+m[3] || 0) * DAY + (+m[4] || 0) * 36e5 + (+m[5] || 0) * 6e4 + (+m[6] || 0) * 1e3) : 0; }

  function parse(ics) {
    const out = []; let e = null, deep = 0;
    for (const line of ics.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
      const m = line.match(/^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^:;"]*)(?:,"[^"]*")*)*):(.*)$/); if (!m) continue;
      const k = m[1].toUpperCase(), v = m[3], p = {}; for (const [, a, b] of m[2].matchAll(/;([\w-]+)=("[^"]*"|[^;]*)/g)) p[a.toUpperCase()] = b;
      if (k === 'BEGIN') { if (v === 'VEVENT') { e = { ex: [], title: 'Busy', place: '' }; deep = 0; } else if (e) deep++; continue; }
      if (k === 'END') { if (v === 'VEVENT') { if (e?.start) out.push(e); e = null; } else if (e) deep--; continue; }
      if (!e || deep) continue;
      if (k === 'SUMMARY') e.title = text(v) || 'Busy'; else if (k === 'LOCATION') e.place = text(v); else if (k === 'DESCRIPTION') e.note = text(v).replace(/<[^>]*>/g, ' ').slice(0, 1500); else if (k === 'UID') e.uid = v;
      else if (k === 'DTSTART') e.start = time(v, p); else if (k === 'DTEND') e.end = time(v, p); else if (k === 'DURATION') e.len = length(v);
      else if (k === 'RRULE') e.rule = Object.fromEntries(v.split(';').map(x => x.split('=')).map(([a, b]) => [a.toUpperCase(), b]));
      else if (k === 'EXDATE') e.ex.push(...v.split(',').map(x => time(x, p)).filter(Boolean)); else if (k === 'RECURRENCE-ID') e.of = time(v, p); else if (k === 'STATUS') e.off = /^CANCELLED$/i.test(v);
    }
    return out;
  }

  // Every start of a repeating event, on the wall clock, from its first day until "to".
  function* starts(e, from, to) {
    const r = e.rule, s = e.start.wall, d0 = new Date(s), tod = s % DAY, base = s - tod, every = Math.max(1, +r.INTERVAL || 1);
    const list = (r.BYDAY || '').split(',').filter(Boolean).map(x => { const m = x.match(/^([+-]?\d+)?(\w\w)$/); return m && { n: +m[1] || 0, d: WD.indexOf(m[2]) }; }).filter(x => x && x.d >= 0);
    const months = (r.BYMONTH || '').split(',').filter(Boolean).map(Number), mdays = (r.BYMONTHDAY || '').split(',').filter(Boolean).map(Number), pos = (r.BYSETPOS || '').split(',').filter(Boolean).map(Number);
    const until = r.UNTIL ? time(r.UNTIL) : null, end = until ? (until.day ? until.wall + DAY - 1 : until.tz === 'UTC' && !e.start.day ? shownAt(until.wall, e.start) : until.wall) : Infinity;
    let left = r.COUNT ? +r.COUNT : Infinity;
    const inMonth = (y, m) => { // the days of one month that fit the rule
      const n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), first = new Date(Date.UTC(y, m, 1)).getUTCDay(); let days = [];
      if (list.length) for (const { n: k, d } of list) { const all = []; for (let x = 1 + (d - first + 7) % 7; x <= n; x += 7) all.push(x); if (!k) days.push(...all); else { const x = k > 0 ? all[k - 1] : all[all.length + k]; if (x) days.push(x); } }
      if (mdays.length) { const md = mdays.map(x => x < 0 ? n + 1 + x : x).filter(x => x >= 1 && x <= n); days = list.length ? days.filter(x => md.includes(x)) : md; }
      if (!list.length && !mdays.length) { const x = d0.getUTCDate(); if (x <= n) days = [x]; }
      days = [...new Set(days)].sort((a, b) => a - b); return pos.length ? pos.map(p => p > 0 ? days[p - 1] : days[days.length + p]).filter(Boolean).sort((a, b) => a - b) : days;
    };
    const skip = left === Infinity ? Math.max(0, from - 2 * DAY - base) : 0; let i = 0;
    const wk = Math.max(0, WD.indexOf(r.WKST || 'MO')), week0 = base - ((d0.getUTCDay() - wk + 7) % 7) * DAY;
    if (r.FREQ === 'DAILY') i = Math.floor(skip / DAY / every); else if (r.FREQ === 'WEEKLY') i = Math.floor(skip / DAY / 7 / every); else if (r.FREQ === 'MONTHLY') i = Math.max(0, Math.floor(skip / DAY / 31 / every) - 1); else if (r.FREQ === 'YEARLY') i = Math.max(0, Math.floor(skip / DAY / 366 / every) - 1); else { yield s; return; }
    for (let guard = 0; guard < 6000; guard++, i++) {
      let set = [], p0;
      if (r.FREQ === 'DAILY') { p0 = base + i * every * DAY; const d = new Date(p0); if ((!list.length || list.some(x => x.d === d.getUTCDay())) && (!months.length || months.includes(d.getUTCMonth() + 1))) set = [p0]; }
      else if (r.FREQ === 'WEEKLY') { p0 = week0 + i * every * 7 * DAY; set = (list.length ? list.map(x => x.d) : [d0.getUTCDay()]).map(d => p0 + ((d - wk + 7) % 7) * DAY).sort((a, b) => a - b); }
      else if (r.FREQ === 'MONTHLY') { const m = d0.getUTCMonth() + i * every, y = d0.getUTCFullYear() + Math.floor(m / 12), k = m % 12; p0 = Date.UTC(y, k, 1); if (!months.length || months.includes(k + 1)) set = inMonth(y, k).map(x => Date.UTC(y, k, x)); }
      else { const y = d0.getUTCFullYear() + i * every; p0 = Date.UTC(y, 0, 1); set = (months.length ? months.map(m => m - 1) : [d0.getUTCMonth()]).sort((a, b) => a - b).flatMap(m => inMonth(y, m).map(x => Date.UTC(y, m, x))); }
      if (p0 > to + DAY) return;
      for (const x of set) { const w = x + tod; if (w < s) continue; if (w > end || left-- <= 0) return; yield w; }
    }
  }
  const shownAt = (ms, t) => t.tz ? (t.tz === 'UTC' ? ms : shown(ms, t.tz)) : ms - new Date(ms).getTimezoneOffset() * 6e4;

  // Everything between two moments, in order.
  function between(events, from, to) {
    const out = [], changed = new Set(events.filter(e => e.of).map(e => e.uid + ' ' + at(e.of)));
    const add = (e, start) => { const len = e.len ?? (e.end ? (e.start.day ? e.end.wall - e.start.wall : at(e.end) - at(e.start)) : e.start.day ? DAY : 0), end = e.start.day ? real(e.wall + len, null) : start + len; if (start < to && (end > from || (start === end && start >= from))) out.push({ title: e.title, place: e.place, ...(e.note ? { note: e.note } : {}), ...(e.start.tz ? { tz: e.start.tz } : {}), start: new Date(start), end: new Date(end), day: e.start.day }); };
    for (const e of events) {
      if (e.off) continue;
      if (!e.rule || e.of) { e.wall = e.start.wall; add(e, at(e.start)); continue; }
      const ex = new Set(e.ex.map(at)), long = e.len ?? (e.end ? Math.max(0, e.end.wall - e.start.wall) : DAY);
      for (const w of starts(e, from - long - DAY, to + DAY)) { const t = real(w, e.start.day ? null : e.start.tz); if (ex.has(t) || changed.has(e.uid + ' ' + t)) continue; e.wall = w; add(e, t); }
    }
    return out.sort((a, b) => a.start - b.start || b.day - a.day);
  }
  const clock = d => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  const date = d => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const line = e => (e.day ? 'all day' : clock(e.start) + (e.end > e.start ? ' to ' + clock(e.end) : '')) + ': ' + e.title + (e.place ? ' (' + e.place.slice(0, 80) + ')' : '');
  function words(list, from) { let last = '', s = ''; for (const e of list) { const d = date(new Date(Math.max(e.start, from))); if (d !== last) { s += (s ? '\n' : '') + d + '\n'; last = d; } s += '- ' + line(e) + '\n'; } return s.trim(); }
  return { parse, between, words, line, date };
})();
