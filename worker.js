import { parseBusy } from './ics-busy.js';
import { CoupleStore } from './couple-store.js';
export { CoupleStore };
// Lange Leitung – Worker: iCal-Proxy + Gruppen-Speicher (Cloudflare KV)
//
// Zwei Aufgaben:
//  1) /proxy?url=…  holt eine .ics-Datei serverseitig (umgeht CORS). Nur echte Kalender-Hosts.
//  2) /group/<id>   liest/schreibt die gemeinsamen Daten einer Gruppe im KV-Speicher "DATA".
//
// KV-Binding muss im Worker "DATA" heißen (wird in Cloudflare einmal verknüpft).

const ALLOWED_HOSTS = [
  'calendar.google.com', 'www.google.com',
  'outlook.office365.com', 'outlook.live.com',
];
function hostAllowed(host) {
  host = host.toLowerCase();
  if (host.endsWith('.icloud.com')) return true;
  if (host.endsWith('.calendar.google.com')) return true;
  if (host.endsWith('.office365.com')) return true;
  return ALLOWED_HOSTS.includes(host);
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Group-Code, X-Member-Id, X-Member-Name, X-Silent, X-Base',
};
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });


// ---------- Push (Web Push, VAPID + aes128gcm) ----------
// Die VAPID-Schlüssel erzeugt der Worker selbst beim ersten Bedarf und legt sie im KV ab –
// kein Geheimnis im Code, nichts manuell einzurichten.
const APP_URL = 'https://jamieriedel.github.io/lange-leitung/';
const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ub64 = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const concat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

async function vapidKeys(env) {
  const raw = await env.DATA.get('vapid');
  if (raw) {
    const k = JSON.parse(raw);
    return { pub: k.pub, priv: await crypto.subtle.importKey('jwk', k.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']) };
  }
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
  await env.DATA.put('vapid', JSON.stringify({ jwk, pub }));
  return { pub, priv: kp.privateKey };
}
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
async function encryptPayload(sub, text) {
  const uaPub = ub64(sub.keys.p256dh), auth = ub64(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, secret, concat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(enc.encode(text), new Uint8Array([2]))));
  return concat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), asPub, ct);
}
async function vapidAuth(env, endpoint) {
  const { pub, priv } = await vapidKeys(env);
  const h = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const c = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: APP_URL })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, enc.encode(h + '.' + c));
  return `vapid t=${h}.${c}.${b64u(sig)}, k=${pub}`;
}
async function sendPush(env, sub, payload) {
  const body = await encryptPayload(sub, JSON.stringify(payload));
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidAuth(env, sub.endpoint), 'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal' },
    body,
  });
  return res.status;
}
async function notifyGroup(env, id, exceptMember, payload) {
  const raw = await env.DATA.get('p:' + id); if (!raw) return;
  const subs = JSON.parse(raw); let changed = false;
  await Promise.all(Object.entries(subs).map(async ([m, s]) => {
    if (m === exceptMember) return;
    try { const st = await sendPush(env, s, payload); if (st === 404 || st === 410) { delete subs[m]; changed = true; } } catch (e) {}
  }));
  if (changed) await env.DATA.put('p:' + id, JSON.stringify(subs));
}
const fmtWhen = ms => new Date(ms).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const ENTRY_LABEL = { nacht: 'Nacht', homeoffice: 'Homeoffice', urlaub: 'Urlaub', arbeit: 'Arbeit', termin: 'Termin', sonstiges: 'Sonstiges' };
// Zeitpunkt als ms (Zahl oder ISO-String)
const toMsAny = v => typeof v === 'number' ? v : (typeof v === 'string' && /^\d+$/.test(v) ? +v : Date.parse(v));
function newsFor(key, prev, next, who) {
  if (!Array.isArray(next)) return null;
  const old = new Set((Array.isArray(prev) ? prev : []).map(x => x && x.id));
  const x = next.find(y => y && y.id && !old.has(y.id) && !y.demo);
  if (!x) return null;
  const by = who ? who + ': ' : '';
  if (key === 'events') return `${by}Neues Treffen – ${x.title} · ${fmtWhen(x.start)} Uhr`;
  if (key === 'polls') return `${by}Neue Umfrage – ${x.title}`;
  if (key === 'wannados') return `${by}Neues Wanna-do – ${x.text}`;
  if (key === 'entries') {
    const ms = toMsAny(x.start);
    const date = !isFinite(ms) ? '' : x.allDay
      ? new Date(ms).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit' })
      : fmtWhen(ms) + ' Uhr';
    const title = x.title || ENTRY_LABEL[x.type] || 'Eintrag';
    return `${by}Neuer Eintrag – ${title}${date ? ' · ' + date : ''}`;
  }
  if (key === 'expenses') return `${x.who} hat ${Number(x.amount).toFixed(2).replace('.', ',')} € eingetragen – ${x.what}`;
  return null;
}
const isCouple = id => id.startsWith('c-');
const coupleStub = (env, id) => env.COUPLE.get(env.COUPLE.idFromName(id));
async function groupData(env, id) {
  if (isCouple(id)) return env.COUPLE ? await (await coupleStub(env, id).fetch('https://do/_meta')).json() : {};
  const raw = await env.DATA.get('g:' + id); return raw ? JSON.parse(raw) : {}; }
const codeOk = (data, request) => { const s = data.meta && data.meta.code; return !s || s === (request.headers.get('X-Group-Code') || ''); };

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

// ---------- Kalender holen (gemeinsam für Proxy + Auto-Update) ----------
async function fetchCal(url) {
  if (url.startsWith('webcal://')) url = 'https://' + url.slice(9);
  const t = new URL(url);
  if (t.protocol === 'http:') t.protocol = 'https:';
  if (t.protocol !== 'https:') throw new Error('only https');
  const res = await fetch(t.toString(), {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
      'Accept': 'text/calendar, text/plain, */*', 'Accept-Language': 'de-DE,de;q=0.9',
    },
    redirect: 'follow',
  });
  return { status: res.status, contentType: res.headers.get('content-type'), body: (await res.text()).replace(/^﻿/, '') };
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
// Gespeicherter Kalender-Link: alt = reiner String, neu = { url, details }
function calEntry(v) {
  if (!v) return null;
  if (typeof v === 'string') return { url: v, details: false };
  if (typeof v === 'object' && typeof v.url === 'string') return { url: v.url, details: v.details === true };
  return null;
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
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const u = new URL(request.url);
    const path = u.pathname.replace(/\/+$/, '');

    // ---- 1) iCal-Proxy ----
    if (path === '' || path === '/proxy') {
      let target = u.searchParams.get('url');
      if (!target) return new Response('Missing ?url=', { status: 400, headers: CORS });
      if (target.startsWith('webcal://')) target = 'https://' + target.slice(9);
      let t;
      try { t = new URL(target); } catch (e) { return new Response('Bad url', { status: 400, headers: CORS }); }
      // Jeder HTTPS-Kalender erlaubt (iCloud, Google, Dienstplan-Apps wie Swisio …),
      // aber durchgereicht wird NUR echter iCalendar-Inhalt – kein Allzweck-Proxy.
      if (t.protocol !== 'https:' && t.protocol !== 'http:')
        return new Response('Only http(s)', { status: 403, headers: CORS });
      if (t.protocol === 'http:') t.protocol = 'https:'; // erst verschlüsselt versuchen
      try {
        let res = await fetch(t.toString(), {
          headers: {
            // Manche Dienstplan-Server (z.B. Swisio) liefern nur „echten" Clients aus
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
            'Accept': 'text/calendar, text/plain, */*',
            'Accept-Language': 'de-DE,de;q=0.9',
          },
          redirect: 'follow',
        }).catch(() => null);
        if ((!res || !res.ok) && /^http:/i.test(u.searchParams.get('url') || '')) {
          const h = new URL(t.toString()); h.protocol = 'http:';
          res = await fetch(h.toString(), { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', 'Accept': 'text/calendar, text/plain, */*' }, redirect: 'follow' });
        }
        if (!res) throw new Error('fetch failed');
        const body = (await res.text()).replace(/^﻿/, '');
        if (u.searchParams.get('debug') === '1') {
          return new Response(JSON.stringify({
            status: res.status, contentType: res.headers.get('content-type'), length: body.length,
            isCalendar: /BEGIN:VCALENDAR/i.test(body.slice(0, 10000)),
            head: body.slice(0, 160).replace(/[^\x20-\x7E\n]/g, '?'),
          }, null, 2), { headers: { ...CORS, 'Content-Type': 'application/json' } });
        }
        if (body.length > 5_000_000) return new Response('Too large', { status: 413, headers: CORS });
        if (!/BEGIN:VCALENDAR/i.test(body.slice(0, 10000)))
          return new Response('Not a calendar', { status: 415, headers: CORS });
        return new Response(body, {
          status: res.status,
          headers: { ...CORS, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'public, max-age=900' },
        });
      } catch (e) { return new Response('Fetch failed', { status: 502, headers: CORS }); }
    }

    // ---- Termin als .ics (öffnet „Zum Kalender hinzufügen") ----
    if (path === '/ics') {
      const ics = icsFile(u);
      if (!ics) return new Response('Bad times', { status: 400, headers: CORS });
      return new Response(ics, { headers: { ...CORS, 'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="treffen.ics"' } });
    }

    // ---- Abo-Feed „Unser Kalender" (ohne Header, für Kalender-Apps) ----
    const fm = path.match(/^\/feed\/([A-Za-z0-9_-]{1,64})\/([0-9a-fA-F]{1,64})(?:\.ics)?$/);
    if (fm) {
      if (!env.DATA) return new Response('KV not configured', { status: 500, headers: CORS });
      const raw = await env.DATA.get('g:' + fm[1]);
      if (!raw) return new Response('Not found', { status: 404, headers: CORS });
      const data = JSON.parse(raw);
      const want = await feedToken(fm[1], data.meta && data.meta.code);
      if (!sameStr(want, fm[2].toLowerCase())) return new Response('Not found', { status: 404, headers: CORS });
      return new Response(buildFeed(data, Date.now()), { headers: { ...CORS, 'Content-Type': 'text/calendar; charset=utf-8',
        'Cache-Control': 'public, max-age=300', 'Content-Disposition': 'inline; filename="friends-app.ics"' } });
    }

    // ---- Push: Schlüssel + Anmeldungen ----
    if (path === '/push/key') {
      if (!env.DATA) return json({ error: 'KV not configured' }, 500);
      return new Response((await vapidKeys(env)).pub, { headers: { ...CORS, 'Content-Type': 'text/plain' } });
    }
    const pm = path.match(/^\/push\/([A-Za-z0-9_-]{1,64})(?:\/([A-Za-z0-9_-]{1,64}))?$/);
    if (pm) {
      const id = pm[1];
      const pdata = await groupData(env, id);
      if (!codeOk(pdata, request) || (isCouple(id) && !pdata.meta)) return json({ error: 'locked' }, 403);
      const raw = await env.DATA.get('p:' + id); const subs = raw ? JSON.parse(raw) : {};
      if (request.method === 'PUT') {
        let b; try { b = await request.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
        if (!b || !b.member || !b.sub || !/^https:\/\//.test(b.sub.endpoint || '') || !b.sub.keys) return json({ error: 'bad sub' }, 400);
        subs[String(b.member).slice(0, 64)] = { endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth } };
        await env.DATA.put('p:' + id, JSON.stringify(subs));
        return json({ ok: true });
      }
      if (request.method === 'DELETE' && pm[2]) {
        delete subs[pm[2]]; await env.DATA.put('p:' + id, JSON.stringify(subs));
        return json({ ok: true });
      }
      return json({ error: 'method not allowed' }, 405);
    }

    // ---- Kalender-Links einer Gruppe (privat, nie an Clients zurückgegeben) ----
    const cu = path.match(/^\/group\/([A-Za-z0-9_-]{1,64})\/(calurl|caldetails|cal\/([A-Za-z0-9_-]{1,64}))$/);
    if (cu) {
      if (!env.DATA) return json({ error: 'KV not configured' }, 500);
      const id = cu[1];
      if (isCouple(id)) return json({ error: 'not for couples' }, 400); // Couple-App speichert nie Klartext-Links
      if (!codeOk(await groupData(env, id), request)) return json({ error: 'locked' }, 403);
      const raw = await env.DATA.get('u:' + id); const urls = raw ? JSON.parse(raw) : {};
      if (cu[2] === 'calurl' && request.method === 'PUT') {
        let b; try { b = await request.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
        if (!b || !b.cal || !/^(https?|webcal):\/\//i.test(b.url || '')) return json({ error: 'bad' }, 400);
        const calId = String(b.cal).slice(0, 64), prevEntry = calEntry(urls[calId]);
        // details nicht mitgeschickt -> bisherige Einstellung behalten
        const details = typeof b.details === 'boolean' ? b.details : !!(prevEntry && prevEntry.details);
        urls[calId] = { url: String(b.url).slice(0, 2000), details };
        await env.DATA.put('u:' + id, JSON.stringify(urls));
        return json({ ok: true, details });
      }
      if (cu[2] === 'caldetails' && request.method === 'PUT') {
        let b; try { b = await request.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
        if (!b || !b.cal || typeof b.details !== 'boolean') return json({ error: 'bad' }, 400);
        const calId = String(b.cal).slice(0, 64), ce = calEntry(urls[calId]);
        if (!ce) return json({ error: 'unknown' }, 404);
        urls[calId] = { url: ce.url, details: b.details };
        await env.DATA.put('u:' + id, JSON.stringify(urls));
        return json({ ok: true, details: b.details });
      }
      if (cu[3] && request.method === 'GET') {
        const ce = calEntry(urls[cu[3]]); if (!ce) return json({ error: 'unknown' }, 404);
        try {
          const r = await fetchCal(ce.url);
          if (!/BEGIN:VCALENDAR/i.test(r.body.slice(0, 10000))) return json({ error: 'not a calendar', status: r.status }, 502);
          return new Response(busyOnly(r.body, ce.details), { headers: { ...CORS, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' } });
        } catch (e) { return json({ error: 'fetch failed' }, 502); }
      }
      return json({ error: 'method not allowed' }, 405);
    }

    // ---- Mitteilung an die anderen Mitglieder (z. B. Couple-App "Liebes-Ping") ----
    const nm = path.match(/^\/group\/([A-Za-z0-9_-]{1,64})\/notify$/);
    if (nm && request.method === 'POST') {
      if (!env.DATA) return json({ error: 'KV not configured' }, 500);
      const id = nm[1];
      const data = await groupData(env, id);
      if (!data.meta || !codeOk(data, request)) return json({ error: 'locked' }, 403);
      let b; try { b = await request.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
      const title = String((b && b.title) || 'Neue Nachricht').slice(0, 60);
      const body = String((b && b.body) || '').slice(0, 140);
      const tag = String((b && b.tag) || 'ping').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
      const from = String((b && b.from) || '').slice(0, 64);
      // Einfache Bremse gegen Spam: max. 1 Mitteilung pro 20 s und Absender
      const rk = 'n:' + id + ':' + from; const last = +(await env.DATA.get(rk) || 0);
      if (Date.now() - last < 20000) return json({ ok: true, throttled: true });
      await env.DATA.put(rk, String(Date.now()), { expirationTtl: 60 });
      const url = id.startsWith('c-') ? APP_URL + 'couple/' : APP_URL + '#g=' + id;
      if (ctx) ctx.waitUntil(notifyGroup(env, id, from, { title, body, tag: id + '-' + tag, url }));
      return json({ ok: true });
    }

    // ---- 2) Gruppen-Speicher ----
    // GET  /group/<id>         -> gesamte Gruppendaten
    // PUT  /group/<id>/<key>   -> speichert Body (JSON) unter diesem Teil (z.B. cals, wannados, polls, expenses, meta)
    const gm = path.match(/^\/group\/([A-Za-z0-9_-]{1,64})(?:\/([a-z]{1,32}))?$/);
    if (gm) {
      if (!env.DATA) return json({ error: 'KV not configured' }, 500);
      const id = gm[1], key = gm[2];
      if (isCouple(id)) {
        if (!env.COUPLE) return json({ error: 'couple store not configured' }, 500);
        // Couple-App ist umgezogen (eigenes Projekt). Hier nur noch lesen, damit bestehende Paare ihre Daten mitnehmen können.
        if (request.method === 'PUT') return json({ error: 'moved' }, 410);
        const headers = {};
        for (const h of ['X-Group-Code', 'X-Base']) { const v = request.headers.get(h); if (v !== null) headers[h] = v; }
        const init = { method: request.method, headers };
        if (request.method === 'PUT') init.body = await request.text();
        const r = await coupleStub(env, id).fetch('https://do/' + (key || ''), init);
        if (request.method === 'DELETE' && r.ok) await env.DATA.delete('p:' + id);
        return new Response(await r.text(), { status: r.status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
      }
      const storeKey = 'g:' + id;
      const raw = await env.DATA.get(storeKey);
      const data = raw ? JSON.parse(raw) : {};

      // Zugangscode serverseitig prüfen: hat die Gruppe einen Code, muss er passen.
      const savedCode = data.meta && data.meta.code;
      const givenCode = request.headers.get('X-Group-Code') || '';
      if (savedCode && savedCode !== givenCode) {
        return json({ error: 'locked' }, 403);
      }

      if (request.method === 'GET') {
        return json(data);
      }
      if (request.method === 'PUT' && key) {
        let value;
        try { value = await request.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
        // meta.code darf nur gesetzt werden, solange die Gruppe noch keinen hat (erstes Anlegen)
        if (key === 'meta' && value && value.code && savedCode && savedCode !== value.code) {
          return json({ error: 'locked' }, 403);
        }
        const prev = data[key];
        data[key] = value;
        data._updated = Date.now();
        const out = JSON.stringify(data);
        if (out.length > 800000) return json({ error: 'group full' }, 413);
        await env.DATA.put(storeKey, out);
        // Push an die anderen: nur bei neuen Einträgen, nicht beim stillen Nachsynchronisieren
        if (!request.headers.get('X-Silent')) {
          let who = ''; try { who = decodeURIComponent(request.headers.get('X-Member-Name') || '').slice(0, 40); } catch (e) {}
          const msg = newsFor(key, prev, value, who);
          if (msg && ctx) ctx.waitUntil(notifyGroup(env, id, request.headers.get('X-Member-Id') || '', {
            title: (data.meta && data.meta.name) || 'Friends-App', body: msg, tag: id + '-' + key, url: APP_URL + '#g=' + id }));
        }
        return json({ ok: true, updated: data._updated });
      }
      return json({ error: 'method not allowed' }, 405);
    }

    return new Response('Not found', { status: 404, headers: CORS });
  },

  // ---------- Zeitplan (alle 10 Min.): Kalender im Hintergrund auffrischen + Sonntags-Vorschau ----------
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runSchedule(env, event.scheduledTime || Date.now()));
  },
};

const STALE_MS = 50 * 60000;     // Kalender höchstens ~stündlich neu holen
const PER_RUN = 3;               // wenige Kalender pro Lauf (CPU-Limit im Free-Plan)
async function runSchedule(env, now) {
  if (!env.DATA) return;
  const list = await env.DATA.list({ prefix: 'u:' });
  const ids = list.keys.map(k => k.name.slice(2));
  // 1) Kalender auffrischen – die ältesten zuerst
  const todo = [];
  const groups = {};
  for (const id of ids) {
    const [raw, urlsRaw] = await Promise.all([env.DATA.get('g:' + id), env.DATA.get('u:' + id)]);
    if (!raw || !urlsRaw) continue;
    const data = JSON.parse(raw), urls = JSON.parse(urlsRaw);
    groups[id] = data;
    for (const m of data.members || []) for (const c of m.calendars || [])
      if (c.id && calEntry(urls[c.id]) && now - (c.fetchedAt || 0) > STALE_MS) { const ce = calEntry(urls[c.id]); todo.push({ id, cal: c, url: ce.url, details: ce.details, age: c.fetchedAt || 0 }); }
  }
  todo.sort((a, b) => a.age - b.age);
  const batch = todo.slice(0, PER_RUN);
  const touched = new Set();
  await Promise.all(batch.map(async t => {
    try {
      const r = await fetchCal(t.url);
      if (!/BEGIN:VCALENDAR/i.test(r.body.slice(0, 10000))) return;
      t.cal.busy = t.details ? parseBusy(busyOnly(r.body, true), 90, now, true) : parseBusy(busyOnly(r.body));
      t.cal.fetchedAt = now; touched.add(t.id);
    } catch (e) {}
  }));
  for (const id of touched) { groups[id]._updated = now; await env.DATA.put('g:' + id, JSON.stringify(groups[id])); }

  // 2) Sonntag 18:00 (Berlin): Wochen-Vorschau an alle mit Mitteilungen
  const p = berlinParts(now);
  if (p.weekday === 0 && p.hour === 18 && p.minute < 10) {
    for (const id of ids) {
      const data = groups[id] || JSON.parse((await env.DATA.get('g:' + id)) || '{}');
      const body = weekPreview(data, now);
      if (body) await notifyGroup(env, id, '', { title: ((data.meta && data.meta.name) || 'Friends-App') + ' · Deine Woche', body, tag: id + '-week', url: APP_URL + '#g=' + id });
    }
  }
}

const BERLIN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function berlinParts(ms) {
  const o = {}; for (const x of BERLIN.formatToParts(new Date(ms))) o[x.type] = x.value;
  return { weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday), y: +o.year, mo: +o.month - 1, d: +o.day, hour: +o.hour % 24, minute: +o.minute };
}
// Berlin-Wanduhrzeit -> UTC-ms (über den Offset zur Mittagszeit des Tages)
function berlinMs(y, mo, d, h) {
  const noon = Date.UTC(y, mo, d, 12);
  const p = berlinParts(noon);
  const off = (p.hour - 12) * 3600000;
  return Date.UTC(y, mo, d, h) - off;
}
// Gemeinsame freie Abende/Wochenenden der nächsten 7 Tage
function weekPreview(data, now) {
  const people = (data.members || []).filter(m => !m.demo && (m.calendars || []).length);
  if (people.length < 2) return null;
  const busy = [];
  for (const m of people) for (const c of m.calendars) for (const b of c.busy || []) if (!(b[2] && c.incAllDay === false)) busy.push(b);
  busy.sort((a, b) => a[0] - b[0]);
  const DAYN = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const found = [];
  const t = berlinParts(now);
  for (let i = 1; i <= 7; i++) {
    const base = new Date(Date.UTC(t.y, t.mo, t.d + i));
    const y = base.getUTCFullYear(), mo = base.getUTCMonth(), d = base.getUTCDate(), wd = base.getUTCDay();
    const ws = berlinMs(y, mo, d, wd === 0 || wd === 6 ? 10 : 17), we = berlinMs(y, mo, d, 23);
    let cur = ws, best = null;
    for (const b of busy) {
      if (b[1] <= cur || b[0] >= we) continue;
      if (b[0] > cur && b[0] - cur >= 2 * 3600000 && !best) best = [cur, Math.min(b[0], we)];
      cur = Math.max(cur, b[1]);
      if (cur >= we) break;
    }
    if (!best && we - cur >= 2 * 3600000) best = [cur, we];
    if (best) found.push({ wd, s: best[0], e: best[1] });
  }
  if (!found.length) return 'Diese Woche gibt es keinen gemeinsamen freien Abend – schaut mal aufs Wochenende danach.';
  const hhmm = ms => { const p = berlinParts(ms); return p.minute ? `${p.hour}:${String(p.minute).padStart(2, '0')}` : `${p.hour}`; };
  const parts = found.slice(0, 3).map(f => `${DAYN[f.wd]} ${hhmm(f.s)}–${hhmm(f.e)}`);
  return `Ihr habt alle Zeit: ${parts.join(' · ')} Uhr${found.length > 3 ? ` (+${found.length - 3} weitere)` : ''}. Jetzt Treffen festlegen?`;
}

