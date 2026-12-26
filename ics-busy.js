// Schlanker ICS-Parser für den Worker: liefert nur Belegt-Blöcke [startMs, endMs, ganztägig 0|1]
// im Fenster [jetzt-1 Tag, jetzt+HORIZON Tage] – dasselbe Format wie parseICS() in der App.
// Bewusst klein und schnell (Cloudflare-Free-Plan hat wenig CPU-Zeit pro Aufruf).

const DAY = 86400000;
const HOME_TZ = 'Europe/Berlin';
// Häufige Windows-/Outlook-Zeitzonennamen → IANA
const WIN_TZ = {
  'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest',
  'Romance Standard Time': 'Europe/Paris', 'Central European Standard Time': 'Europe/Warsaw',
  'GMT Standard Time': 'Europe/London', 'UTC': 'UTC', 'Coordinated Universal Time': 'UTC',
  'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Kiev',
  'Eastern Standard Time': 'America/New_York', 'Pacific Standard Time': 'America/Los_Angeles',
};
const fmtCache = {};
function zoneOk(tz) {
  if (fmtCache[tz] !== undefined) return !!fmtCache[tz];
  try {
    fmtCache[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  } catch (e) { fmtCache[tz] = null; }
  return !!fmtCache[tz];
}
function resolveTz(tzid) {
  if (!tzid) return HOME_TZ;
  tzid = tzid.replace(/^"|"$/g, '');
  if (WIN_TZ[tzid]) return WIN_TZ[tzid];
  const m = tzid.match(/([A-Za-z]+\/[A-Za-z_\-]+(?:\/[A-Za-z_\-]+)?)/); // z. B. "/citadel.org/.../Europe/Berlin"
  const cand = m ? m[1] : tzid;
  return zoneOk(cand) ? cand : HOME_TZ;
}
// Offset (ms) der Zone zum Zeitpunkt utcMs
const offCache = {};
function tzOffset(utcMs, tz) {
  if (tz === 'UTC') return 0;
  // Zeitzonen wechseln nur zur vollen (Viertel-)Stunde -> pro Stunde cachen
  const key = tz + '|' + Math.floor(utcMs / 3600000);
  const c = offCache[key]; if (c !== undefined) return c;
  return (offCache[key] = tzOffsetRaw(Math.floor(utcMs / 3600000) * 3600000, tz));
}
function tzOffsetRaw(utcMs, tz) {
  zoneOk(tz);
  const p = {}; for (const x of fmtCache[tz].formatToParts(new Date(utcMs))) p[x.type] = x.value;
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(utcMs / 1000) * 1000;
}
// Wanduhrzeit in Zone → UTC-ms
function wallToUtc(y, mo, d, h, mi, s, tz) {
  const guess = Date.UTC(y, mo, d, h, mi, s);
  let off = tzOffset(guess, tz);
  let t = guess - off;
  const off2 = tzOffset(t, tz);
  if (off2 !== off) t = guess - off2;
  return t;
}

// "20261203T090000Z" / "20261203T090000" / "20261203"
function parseDT(val, params) {
  const m = val.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return null;
  const date = !m[4] || /VALUE=DATE(?!-)/i.test(params || '');
  const tzm = (params || '').match(/TZID=([^;:]+)/i);
  return { y: +m[1], mo: +m[2] - 1, d: +m[3], h: date ? 0 : +m[4], mi: date ? 0 : +m[5], s: date ? 0 : +(m[6] || 0),
    utc: !!m[7], date, tz: date ? HOME_TZ : (m[7] ? 'UTC' : resolveTz(tzm && tzm[1])) };
}
const toMs = t => wallToUtc(t.y, t.mo, t.d, t.h, t.mi, t.s, t.tz);
function parseDuration(v) {
  const m = v.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/);
  if (!m) return 0;
  const ms = ((+m[2] || 0) * 7 * DAY) + ((+m[3] || 0) * DAY) + ((+m[4] || 0) * 3600000) + ((+m[5] || 0) * 60000) + ((+m[6] || 0) * 1000);
  return m[1] === '-' ? -ms : ms;
}
const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// Wiederholungen in Wanduhr-Komponenten erzeugen (Uhrzeit bleibt, Datum läuft)
function* expand(start, rule, untilMs, rangeEnd) {
  const r = {}; for (const part of rule.split(';')) { const [k, v] = part.split('='); r[k.toUpperCase()] = v; }
  const freq = r.FREQ, interval = Math.max(1, +r.INTERVAL || 1), count = r.COUNT ? +r.COUNT : Infinity;
  const byday = r.BYDAY ? r.BYDAY.split(',').map(x => { const m = x.match(/^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/); return m ? { n: m[1] ? +m[1] : 0, wd: WD[m[2]] } : null; }).filter(Boolean) : null;
  const bymd = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null;
  const bymonth = r.BYMONTH ? r.BYMONTH.split(',').map(x => +x - 1) : null;
  if (r.UNTIL) { const u = parseDT(r.UNTIL, ''); if (u) { if (u.date) { u.h = 23; u.mi = 59; u.s = 59; } untilMs = Math.min(untilMs, u.utc ? Date.UTC(u.y, u.mo, u.d, u.h, u.mi, u.s) : toMs({ ...u, tz: start.tz })); } }
  let n = 0, guard = 0;
  const startUtcDay = Date.UTC(start.y, start.mo, start.d);
  const emit = function* (y, mo, d) {
    const day = Date.UTC(y, mo, d);
    if (day < startUtcDay) return false;
    const dt = new Date(day);
    const t = { ...start, y: dt.getUTCFullYear(), mo: dt.getUTCMonth(), d: dt.getUTCDate() };
    const ms = toMs(t);
    if (ms > untilMs || n >= count) return true;
    n++; yield ms; return false;
  };
  const done = ms => ms > untilMs || ms > rangeEnd || n >= count;
  if (freq === 'DAILY') {
    for (let k = 0; guard++ < 2000; k += interval) {
      const dt = new Date(Date.UTC(start.y, start.mo, start.d + k));
      if (bymonth && !bymonth.includes(dt.getUTCMonth())) { if (Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()) > rangeEnd) return; continue; }
      if (byday && !byday.some(b => b.wd === dt.getUTCDay())) { if (dt.getTime() > rangeEnd) return; continue; }
      const stop = yield* emit(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
      if (stop || dt.getTime() > rangeEnd + DAY) return;
    }
  } else if (freq === 'WEEKLY') {
    const days = byday ? byday.map(b => b.wd) : [new Date(startUtcDay).getUTCDay()];
    // Woche beginnt Montag (WKST=MO Standard)
    const sw = new Date(startUtcDay); const off = (sw.getUTCDay() + 6) % 7;
    const weekStart = startUtcDay - off * DAY;
    const order = [...new Set(days)].map(w => (w + 6) % 7).sort((a, b) => a - b);
    for (let k = 0; guard++ < 2000; k += interval) {
      const ws = weekStart + k * 7 * DAY;
      if (ws > rangeEnd + 7 * DAY) return;
      for (const o of order) {
        const dt = new Date(ws + o * DAY);
        const stop = yield* emit(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
        if (stop) return;
      }
    }
  } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
    const step = freq === 'MONTHLY' ? interval : interval * 12;
    for (let k = 0; guard++ < 1200; k += step) {
      const y = start.y + Math.floor((start.mo + k) / 12), mo = (start.mo + k) % 12;
      if (Date.UTC(y, mo, 1) > rangeEnd + DAY) return;
      if (freq === 'YEARLY' && bymonth && !bymonth.includes(mo)) continue;
      const dim = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
      let dlist = [];
      if (byday) {
        for (const b of byday) {
          const all = []; for (let d = 1; d <= dim; d++) if (new Date(Date.UTC(y, mo, d)).getUTCDay() === b.wd) all.push(d);
          if (b.n > 0) { if (all[b.n - 1]) dlist.push(all[b.n - 1]); } else if (b.n < 0) { if (all[all.length + b.n]) dlist.push(all[all.length + b.n]); } else dlist.push(...all);
        }
      } else if (bymd) dlist = bymd.map(d => d < 0 ? dim + d + 1 : d).filter(d => d >= 1 && d <= dim);
      else if (start.d <= dim) dlist = [start.d];
      dlist.sort((a, b) => a - b);
      for (const d of dlist) { const stop = yield* emit(y, mo, d); if (stop) return; }
    }
  }
}

export function parseBusy(text, horizonDays = 90, now = Date.now(), withTitles = false) {
  const rs = now - DAY, re = now + horizonDays * DAY;
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const events = []; let cur = null, depth = 0;
  for (const line of lines) {
    if (/^BEGIN:VEVENT/i.test(line)) { if (depth === 0) cur = { ex: [] }; depth++; continue; }
    if (/^END:VEVENT/i.test(line)) { depth--; if (depth === 0 && cur) { events.push(cur); cur = null; } continue; }
    if (!cur) continue;
    if (/^BEGIN:/i.test(line)) { depth++; continue; } // VALARM etc.
    if (/^END:/i.test(line)) { depth--; continue; }
    if (depth !== 1) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const head = line.slice(0, i), val = line.slice(i + 1).trim();
    const sc = head.indexOf(';');
    const name = (sc < 0 ? head : head.slice(0, sc)).toUpperCase(), params = sc < 0 ? '' : head.slice(sc + 1);
    if (name === 'DTSTART') cur.start = parseDT(val, params);
    else if (name === 'DTEND') cur.end = parseDT(val, params);
    else if (name === 'DURATION') cur.dur = parseDuration(val);
    else if (name === 'RRULE') cur.rrule = val;
    else if (name === 'EXDATE') for (const v of val.split(',')) { const t = parseDT(v, params); if (t) cur.ex.push(toMs(t)); }
    else if (name === 'RECURRENCE-ID') cur.rid = parseDT(val, params);
    else if (name === 'UID') cur.uid = val;
    else if (name === 'STATUS') cur.status = val.toUpperCase();
    else if (name === 'SUMMARY' && withTitles) cur.title = unescapeText(val).trim().slice(0, 60);
  }
  // Einzeln geänderte Termine einer Serie
  const overridden = {};
  for (const e of events) if (e.rid && e.uid) (overridden[e.uid] = overridden[e.uid] || new Set()).add(toMs(e.rid));
  const out = [];
  let title = '';
  const push = (s, e, ad) => { if (e > rs && s < re && e > s) out.push(withTitles ? [Math.max(s, rs), Math.min(e, re), ad ? 1 : 0, title] : [Math.max(s, rs), Math.min(e, re), ad ? 1 : 0]); };
  for (const e of events) {
    title = e.title || '';
    if (!e.start || e.status === 'CANCELLED') continue;
    const sMs = toMs(e.start);
    let len;
    if (e.end) len = toMs(e.end) - sMs;
    else if (e.dur) len = e.dur;
    else len = e.start.date ? DAY : 0;
    if (e.rrule && !e.rid) {
      const ex = new Set(e.ex), ov = overridden[e.uid] || new Set();
      let g = 0;
      for (const occ of expand(e.start, e.rrule, Infinity, re)) {
        if (g++ > 1500 || occ > re) break;
        if (ex.has(occ) || ov.has(occ)) continue;
        // Ganztägig: Länge in Kalendertagen (Sommerzeit-sicher)
        const end = e.start.date ? occEndAllDay(occ, len) : occ + len;
        push(occ, end, e.start.date);
      }
    } else push(sMs, sMs + len, e.start.date);
  }
  return withTitles ? mergeTitled(out) : merge(out);
}
// ICS-Text-Escapes auflösen: \\ \; \, \n
function unescapeText(v) { return v.replace(/\\([\\;,nN])/g, (m, c) => (c === 'n' || c === 'N') ? '\n' : c); }
function occEndAllDay(occMs, len) {
  const days = Math.max(1, Math.round(len / DAY));
  const p = {}; zoneOk(HOME_TZ); for (const x of fmtCache[HOME_TZ].formatToParts(new Date(occMs))) p[x.type] = x.value;
  return wallToUtc(+p.year, +p.month - 1, +p.day + days, 0, 0, 0, HOME_TZ);
}
function merge(out) {
  const merged = [];
  for (const flag of [0, 1]) {
    const arr = out.filter(x => x[2] === flag).sort((a, b) => a[0] - b[0]);
    for (const b of arr) {
      const last = merged.length && merged[merged.length - 1][2] === flag ? merged[merged.length - 1] : null;
      if (last && b[0] <= last[1]) last[1] = Math.max(last[1], b[1]); else merged.push([...b]);
    }
  }
  return merged;
}
// Mit Titeln: nur überlappende Blöcke mit identischem Titel zusammenfassen
function mergeTitled(out) {
  const merged = [];
  for (const flag of [0, 1]) {
    const arr = out.filter(x => x[2] === flag).sort((a, b) => a[0] - b[0]);
    const last = new Map();
    for (const b of arr) {
      const l = last.get(b[3]);
      if (l && b[0] <= l[1]) l[1] = Math.max(l[1], b[1]);
      else { const n = [...b]; merged.push(n); last.set(b[3], n); }
    }
  }
  return merged;
}
