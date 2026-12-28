// Friends-App – Server (Cloudflare Worker). Der Speicher steht in gruppe.js, ein Durable Object pro Gruppe.
//   GET    /group/<id>                 alles, mit X-Since nur Neues · PATCH /group/<id>/<liste> Unterschied (abgleich.js) · PUT /group/<id>/meta {name, code}
//   DELETE /group/<id>                 Gruppe endgültig löschen · POST /group/<id>/code {neu, ich} neuer Zugangscode
//   POST   /group/<id>/abruf {url}     Kalender-Link abrufen (Link nie in der Adresse, damit er in keinem Protokoll steht)
//   PUT    /group/<id>/calurl|caldetails · GET /group/<id>/cal/<kalender>   hinterlegter Link, wird nie herausgegeben
//   GET    /push/key · PUT /push/<id> · DELETE /push/<id>/<mitglied> · GET /feed/<id>/<token>.ics · GET /ics?…
// Alle Gruppen-Aufrufe tragen X-Group-Code. Paare (c-…) sind Altbestand der Couple-App: nur noch lesen und löschen.
import { CoupleStore } from './couple-store.js';
import { Gruppe, kalender } from './gruppe.js';
import { vapidKeys } from './push.js';
export { CoupleStore, Gruppe };

const SEITEN = ['https://jamieriedel.github.io', 'https://couple-app.jamie-lee-riedel.workers.dev'];
const enc = new TextEncoder();
// Der Speicher liegt in der EU. Lokal (LOKAL=1) gibt es keine Regionen.
const gruppe = (env, id) => { const n = env.LOKAL ? env.GRUPPE : env.GRUPPE.jurisdiction('eu'); return n.get(n.idFromName(id)); };
const koerper = async r => { try { return await r.json(); } catch (e) { return null; } };
const STATUS = { zu: [403, 'locked'], gesperrt: [429, 'gesperrt'], weg: [410, 'gone'] };

const ENTRY_LABEL = { nacht: 'Nacht', homeoffice: 'Homeoffice', urlaub: 'Urlaub', arbeit: 'Arbeit', termin: 'Termin', sonstiges: 'Sonstiges' };
// Zeitpunkt als ms (Zahl oder ISO-String)
const toMsAny = v => typeof v === 'number' ? v : (typeof v === 'string' && /^\d+$/.test(v) ? +v : Date.parse(v));

// ---------- .ics für „In meinen Kalender" ----------
function icsFile(u) {
  const t = (u.searchParams.get('t') || 'Treffen').slice(0, 140);
  const s = +u.searchParams.get('s'), e = +u.searchParams.get('e');
  if (!(s > 0 && e > s)) return null;
  const f = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = x => x.replace(/[\;,]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
  const uid = (u.searchParams.get('id') || String(s)).replace(/[^A-Za-z0-9-]/g, '') + '@friends-app';
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Friends-App//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + f(Date.now()), 'DTSTART:' + f(s), 'DTEND:' + f(e),
    'SUMMARY:' + esc(t), 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

// Nur Zeiten behalten: Titel, Orte, Notizen, Teilnehmer usw. werden entfernt.
// keepSummary: Titel (SUMMARY) bleibt erhalten – nur wenn „Details teilen" für den Kalender an ist.
const STRIP_RE = /^(SUMMARY|DESCRIPTION|LOCATION|ATTENDEE|ORGANIZER|URL|ATTACH|CONTACT|COMMENT|CATEGORIES|GEO|RESOURCES|X-[A-Z0-9-]+)[;:]/i;
const STRIP_RE_KEEP = /^(DESCRIPTION|LOCATION|ATTENDEE|ORGANIZER|URL|ATTACH|CONTACT|COMMENT|CATEGORIES|GEO|RESOURCES|X-[A-Z0-9-]+)[;:]/i;
function busyOnly(ics, keepSummary = false) {
  const re = keepSummary ? STRIP_RE_KEEP : STRIP_RE;
  return ics.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)
    .filter(l => !re.test(l))
    .join('\r\n');
}

// ---------- Abo-Feed „Unser Kalender" (Apple/Google abonnieren) ----------
async function feedToken(groupId, code) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(`${groupId}:${code || ''}:friends-feed`));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
}
function sameStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const icsEsc = x => String(x == null ? '' : x).replace(/\\/g, '\\\\').replace(/[;,]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
const icsUtc = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// Zeile auf 75 Oktette falten (UTF-8-Zeichen nicht zerschneiden)
function foldLine(line) {
  const bytes = enc.encode(line);
  if (bytes.length <= 75) return line;
  const out = []; let cur = '', n = 0, limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > limit) { out.push(cur); cur = ''; n = 0; limit = 74; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}
// Berlin-Datum (YYYYMMDD) eines Zeitpunkts
const BERLIN_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
const berlinYmd = ms => BERLIN_DATE.format(new Date(ms)).replace(/-/g, '');
const ymdPlusDays = (ymd, n) => new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8) + n)).toISOString().slice(0, 10).replace(/-/g, '');
function buildFeed(data, now) {
  const name = (data.meta && data.meta.name) || 'Gruppe';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Friends-App//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:' + icsEsc(name + ' (Friends-App)'), 'X-WR-TIMEZONE:Europe/Berlin',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  const cutoff = now - 30 * 86400000, stamp = icsUtc(now);
  const uidOf = id => String(id).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 100) + '@friends-app';
  for (const ev of Array.isArray(data.events) ? data.events : []) {
    if (!ev || !ev.id || ev.demo) continue;
    const s = toMsAny(ev.start); let e = toMsAny(ev.end);
    if (!isFinite(s)) continue;
    if (!isFinite(e) || e <= s) e = s + 3600000;
    if (e < cutoff) continue;
    L.push('BEGIN:VEVENT', 'UID:' + uidOf(ev.id), 'DTSTAMP:' + stamp, 'DTSTART:' + icsUtc(s), 'DTEND:' + icsUtc(e),
      'SUMMARY:' + icsEsc(ev.title || 'Treffen'));
    if (ev.by) L.push('DESCRIPTION:' + icsEsc('Festgelegt von ' + ev.by));
    L.push('END:VEVENT');
  }
  for (const en of Array.isArray(data.entries) ? data.entries : []) {
    if (!en || !en.id || en.demo) continue;
    const s = toMsAny(en.start); let e = toMsAny(en.end);
    if (!isFinite(s)) continue;
    const title = en.title || ENTRY_LABEL[en.type] || 'Eintrag';
    const summary = en.type === 'nacht' ? `🌙 Nacht: ${title}` : (en.person ? `${en.person}: ${title}` : title);
    let times;
    if (en.allDay) {
      if (!isFinite(e) || e <= s) e = s + 1;
      // Ende kann exklusiv (Mitternacht) oder inklusiv (23:59) sein -> letzter belegter Tag + 1
      const ds = berlinYmd(s); let de = ymdPlusDays(berlinYmd(e - 1), 1);
      if (de <= ds) de = ymdPlusDays(ds, 1);
      times = ['DTSTART;VALUE=DATE:' + ds, 'DTEND;VALUE=DATE:' + de, 'TRANSP:TRANSPARENT'];
    } else {
      if (!isFinite(e) || e <= s) e = s + 3600000;
      times = ['DTSTART:' + icsUtc(s), 'DTEND:' + icsUtc(e)];
      if (en.type === 'nacht' || en.type === 'homeoffice') times.push('TRANSP:TRANSPARENT'); // nicht als belegt anzeigen
    }
    if (e < cutoff) continue;
    L.push('BEGIN:VEVENT', 'UID:' + uidOf(en.id), 'DTSTAMP:' + stamp, ...times);
    L.push('SUMMARY:' + icsEsc(summary));
    if (en.type) L.push('CATEGORIES:' + icsEsc(ENTRY_LABEL[en.type] || en.type));
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(foldLine).join('\r\n') + '\r\n';
}

export default {
  async fetch(request, env) {
    const u = new URL(request.url), path = u.pathname.replace(/\/+$/, ''), method = request.method, origin = request.headers.get('Origin');
    const lokal = !!env.LOKAL && /^http:\/\/localhost(:\d+)?$/.test(origin || '');
    // Nur die eigenen Seiten dürfen mit dem Server reden. Kalender-Apps schicken keinen Origin.
    if (origin && !SEITEN.includes(origin) && !lokal) return new Response('Nicht erlaubt', { status: 403 });
    const CORS = { 'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}) };
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    const text = (t, h = {}) => new Response(t, { headers: { ...CORS, ...h } });
    if (method === 'OPTIONS') return new Response(null, { headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET, PUT, PATCH, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Group-Code, X-Member-Id, X-Member-Name, X-Silent, X-Since, X-Base', 'Access-Control-Max-Age': '86400' } });

    if (path === '/ics' && method === 'GET') {
      const ics = icsFile(u); if (!ics) return new Response('Bad times', { status: 400, headers: CORS });
      return text(ics, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="treffen.ics"', 'Cache-Control': 'no-store' });
    }
    if (path === '/push/key' && method === 'GET') return text((await vapidKeys(env)).pub, { 'Content-Type': 'text/plain' });

    const fm = path.match(/^\/feed\/([A-Za-z0-9_-]{1,64})\/([0-9a-fA-F]{1,64})(?:\.ics)?$/);
    if (fm && method === 'GET') {
      const g = gruppe(env, fm[1]); await g.uebernehmen(fm[1]); const d = await g.feed();
      if (!d.meta || !sameStr(await feedToken(fm[1], d.meta.code), fm[2].toLowerCase())) return new Response('Not found', { status: 404, headers: CORS });
      return text(buildFeed(d, Date.now()), { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=300', 'Content-Disposition': 'inline; filename="friends-app.ics"', 'X-Robots-Tag': 'noindex' });
    }

    // ---- Altbestand der Couple-App ----
    const cm = path.match(/^\/group\/(c-[A-Za-z0-9_-]{16})(?:\/([a-z]{1,32}))?$/);
    if (cm) {
      if (method === 'PUT') return json({ error: 'moved' }, 410);
      const headers = {}, c = request.headers.get('X-Group-Code'); if (c !== null) headers['X-Group-Code'] = c;
      const r = await env.COUPLE.get(env.COUPLE.idFromName(cm[1])).fetch('https://do/' + (cm[2] || ''), { method, headers });
      if (method === 'DELETE' && r.ok) await env.DATA.delete('p:' + cm[1]);
      return new Response(await r.text(), { status: r.status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }

    const m = path.match(/^\/(group|push)\/([A-Za-z0-9_-]{4,64})(?:\/([a-z]{1,32}))?(?:\/([A-Za-z0-9_-]{1,64}))?$/) || path.match(/^\/(push)\/([A-Za-z0-9_-]{4,64})()\/([A-Za-z0-9_-]{1,64})$/);
    if (!m) return new Response('Not found', { status: 404, headers: CORS });
    const [, art, id] = m, key = m[3] || '', sub = m[4] || '', g = gruppe(env, id), code = request.headers.get('X-Group-Code') || '';
    const z = await g.zugang(id, code, request.headers.get('CF-Connecting-IP') || '');
    if (STATUS[z]) return json({ error: STATUS[z][1] }, STATUS[z][0]);

    if (z === 'leer') {
      if (art === 'group' && !key && method === 'GET') return json({});
      if (art === 'group' && key === 'meta' && method === 'PUT') { const r = await g.anlegen(id, await koerper(request)); return r ? json(r) : json({ error: 'bad meta' }, 400); }
      return json({ error: 'unbekannt' }, 404);
    }

    if (art === 'push') {
      const wer = sub || key; // das Muster oben kann eine Mitgliedsnummer nur aus Buchstaben als Bereich lesen
      if (method === 'PUT' && !wer) {
        const b = await koerper(request), s = b && b.sub;
        if (!b || !b.member || !s || !/^https:\/\//.test(s.endpoint || '') || !s.keys) return json({ error: 'bad sub' }, 400);
        await g.setzePush(String(b.member).slice(0, 64), { endpoint: String(s.endpoint).slice(0, 1000), keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }); return json({ ok: true });
      }
      if (method === 'DELETE' && wer) { await g.setzePush(wer, null); return json({ ok: true }); }
      return json({ error: 'method not allowed' }, 405);
    }

    if (!key && sub) return json({ error: 'unbekannt' }, 404);
    if (!key) {
      if (method === 'GET') return json(await g.lesen(+request.headers.get('X-Since') || 0));
      if (method === 'DELETE') return json(await g.loeschen(id));
      return json({ error: 'method not allowed' }, 405);
    }
    if (key === 'cal' && sub && method === 'GET') {
      const e = await g.url(sub); if (!e) return json({ error: 'unknown' }, 404);
      const r = await kalender(e.url); if (!r.ok) return json({ error: 'fetch failed', status: r.status }, 502);
      return text(busyOnly(r.body, e.details), { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' });
    }
    if (sub) return json({ error: 'method not allowed' }, 405);
    if (!['PUT', 'PATCH', 'POST'].includes(method)) return json({ error: 'method not allowed' }, 405);
    if (+(request.headers.get('Content-Length') || 0) > 2e6) return json({ error: 'group full' }, 413);
    const b = await koerper(request); if (!b) return json({ error: 'bad json' }, 400);
    if (key === 'abruf' && method === 'POST') return json(await kalender(String(b.url || '').slice(0, 2000)));
    if (key === 'code' && method === 'POST') { const r = await g.neuerCode(b.neu, String(b.ich || '').slice(0, 64)); return r ? json(r) : json({ error: 'bad code' }, 400); }
    if ((key === 'calurl' || key === 'caldetails') && method === 'PUT') {
      if (!b.cal || (key === 'calurl' ? !/^(https?|webcals?):\/\//i.test(b.url || '') : typeof b.details !== 'boolean')) return json({ error: 'bad' }, 400);
      const r = await g.setzeUrl(String(b.cal).slice(0, 64), key === 'calurl' ? b.url : undefined, b.details); return r ? json(r) : json({ error: 'unknown' }, 404);
    }
    if (key === 'meta' && method === 'PUT') return json(await g.umbenennen(b.name));
    if (method === 'PATCH' || method === 'PUT') {
      let name = ''; try { name = decodeURIComponent(request.headers.get('X-Member-Name') || '').slice(0, 40); } catch (e) {}
      const r = await g.aendern(key, method === 'PATCH' ? b : null, method === 'PUT' ? b : null, { id: (request.headers.get('X-Member-Id') || '').slice(0, 64), name, leise: !!request.headers.get('X-Silent') });
      return json(r.status === 200 ? r : { error: r.status === 413 ? 'group full' : 'bad' }, r.status);
    }
    return json({ error: 'method not allowed' }, 405);
  },

  // Holt Gruppen aus dem alten Speicher, auch wenn gerade niemand die App öffnet. Alles Weitere erledigt der Wecker jeder Gruppe.
  async scheduled(event, env) {
    let cursor; do { const l = await env.DATA.list({ prefix: 'g:', cursor }); for (const k of l.keys) { const id = k.name.slice(2); if (!id.startsWith('c-')) try { await gruppe(env, id).uebernehmen(id); } catch (e) { console.error('umzug', e && e.name); } } cursor = l.list_complete ? null : l.cursor; } while (cursor);
  },
};
