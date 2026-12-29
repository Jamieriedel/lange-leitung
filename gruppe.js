// Speicher der Friends-App: ein Durable Object pro Gruppe, in der EU. Alles läuft pro Gruppe nacheinander, Änderungen werden
// zusammengeführt (abgleich.js) statt überschrieben. Interne Bereiche beginnen mit „_“ und werden nie herausgegeben:
//   _url {kalender:{url, details, ok, fehl, next}} · _push {mitglied: abo} · _da {at, kv} · _weg {at} · _salz · _gesehen · _erinnert {treffen: zeit}
// Früher lag alles im KV-Speicher (g:, u:, p:). uebernehmen() holt den alten Stand beim ersten Zugriff, die alte Kopie verschwindet nach 30 Tagen.
import { DurableObject } from 'cloudflare:workers';
import { parseBusy } from './ics-busy.js';
import { sendPush, APP_URL } from './push.js';
import './abgleich.js';
const { anwenden, festZeit } = globalThis.FAbgleich;
const H = 3600000, TAG = 24 * H;
const LISTEN = ['members', 'wannados', 'polls', 'expenses', 'events', 'entries'];
const MAX_KEY = 1500000, MAX_ALLES = 4000000;
const FRISCH = H, PRO_LAUF = 3, RUHE = 45 * TAG;       // Kalender stündlich, höchstens drei pro Lauf, nach 45 Tagen ohne Besuch Pause
const VERSUCHE = 10;                                    // so viele verschiedene falsche Codes pro Stunde und Anschluss
const enc = new TextEncoder();
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
const alsId = x => typeof x === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(x);

export class Gruppe extends DurableObject {
  constructor(state, env) {
    super(state, env); this.sql = state.storage.sql;
    this.tabellen();
  }
  tabellen() {
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS versuch (ip TEXT NOT NULL, h TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (ip, h))');
  }
  get(k) { const r = this.sql.exec('SELECT v FROM kv WHERE k = ?', k).toArray()[0]; return r ? JSON.parse(r.v) : undefined; }
  put(k, v) { // at steigt immer, damit „nur Neues seit …“ funktioniert
    const m = this.sql.exec('SELECT COALESCE(MAX(at), 0) AS m FROM kv').toArray()[0].m, at = Math.max(Date.now(), m + 1);
    this.sql.exec('INSERT INTO kv (k, v, at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, at = excluded.at', k, JSON.stringify(v), at); return at;
  }
  weg(k) { this.sql.exec('DELETE FROM kv WHERE k = ?', k); }

  // ---------- Umzug aus dem alten KV-Speicher ----------
  async uebernehmen(id) {
    if (this.get('_da') || this.get('_weg')) return;
    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.get('_da') || this.get('_weg')) return;
      const [g, u, p] = await Promise.all(['g:', 'u:', 'p:'].map(x => this.env.DATA.get(x + id)));
      if (!g) return;
      const d = JSON.parse(g);
      this.ctx.storage.transactionSync(() => {
        this.put('meta', { name: (d.meta && d.meta.name) || 'Gruppe', code: (d.meta && d.meta.code) || '' });
        for (const k of LISTEN) if (Array.isArray(d[k])) this.put(k, d[k].filter(x => x && alsId(x.id)));
        const url = {}; for (const [k, v] of Object.entries(u ? JSON.parse(u) : {})) { const e = typeof v === 'string' ? { url: v } : v; if (e && typeof e.url === 'string') url[k] = { url: e.url, details: e.details === true }; }
        this.put('_url', url); this.put('_push', p ? JSON.parse(p) : {});
        this.put('_da', { id, at: Date.now(), kv: true }); this.put('_gesehen', Date.now());
      });
      this.aufraeumen(); await this.wecker();
    });
  }

  // ---------- Zugang ----------
  // 'ok' · 'leer' (gibt es nicht) · 'weg' (gelöscht) · 'zu' (falscher Code) · 'gesperrt' (zu viele falsche Codes von diesem Anschluss)
  async zugang(id, code, ip) {
    await this.uebernehmen(id);
    if (this.get('_weg')) return 'weg';
    const m = this.get('meta'); if (!m) return 'leer';
    if (!m.code) return 'ok';
    let salz = this.get('_salz'); if (!salz) { salz = crypto.randomUUID(); this.put('_salz', salz); }
    const wer = await hash(salz + (ip || '')), jetzt = Date.now();
    const n = this.sql.exec('SELECT COUNT(*) AS n FROM versuch WHERE ip = ? AND at > ?', wer, jetzt - H).toArray()[0].n;
    if (n >= VERSUCHE) return 'gesperrt';
    if (typeof code === 'string' && code.length === m.code.length && code === m.code) return 'ok';
    // Derselbe alte Code zählt nur einmal, sonst würde ein altes Handy den ganzen Haushalt aussperren
    this.sql.exec('INSERT INTO versuch (ip, h, at) VALUES (?, ?, ?) ON CONFLICT(ip, h) DO NOTHING', wer, await hash(salz + 'c' + String(code || '').slice(0, 200)), jetzt);
    await this.wecker(); return 'zu';
  }

  // ---------- Daten ----------
  lesen(seit) {
    if (Date.now() - (this.get('_gesehen') || 0) > 12 * H) { this.put('_gesehen', Date.now()); this.ctx.waitUntil(this.wecker()); }
    const o = {}; let up = 0;
    for (const r of this.sql.exec("SELECT k, v, at FROM kv WHERE substr(k, 1, 1) <> '_'")) { if (r.at > up) up = r.at; if (r.k === 'meta' || !(seit && r.at <= seit)) o[r.k] = JSON.parse(r.v); }
    o.meta = { name: o.meta.name }; o._updated = up; return o;
  }
  anlegen(id, m) { // nur, wenn es die Gruppe noch nicht gibt
    const name = String((m && m.name) || '').trim().slice(0, 40), code = String((m && m.code) || '');
    if (!name || code.length < 6 || code.length > 128) return null;
    this.put('meta', { name, code }); this.put('_url', {}); this.put('_push', {}); this.put('_gesehen', Date.now()); this.put('_da', { id, at: Date.now() });
    return { ok: true, updated: this.lesen()._updated };
  }
  umbenennen(name) { name = String(name || '').trim().slice(0, 40); const m = this.get('meta'); if (name) this.put('meta', { name, code: m.code }); return { ok: true, updated: this.lesen()._updated }; }
  // p = Unterschied (abgleich.js) oder ganz = vollständige Liste (App-Stand vor diesem Umbau)
  async aendern(key, p, ganz, wer) {
    if (!LISTEN.includes(key)) return { status: 400 };
    const alt = this.get(key) || [], neu = ganz || anwenden(alt, p);
    if (!Array.isArray(neu) || !neu.every(x => x && typeof x === 'object' && alsId(x.id))) return { status: 400 };
    const s = JSON.stringify(neu), rest = this.sql.exec("SELECT COALESCE(SUM(LENGTH(v)), 0) AS n FROM kv WHERE k <> ?", key).toArray()[0].n;
    if (s.length > MAX_KEY || rest + s.length > MAX_ALLES) return { status: 413 };
    const updated = this.put(key, neu);
    if (key === 'members') this.aufraeumen();
    if (key === 'members' || key === 'events') await this.wecker();
    if (wer && !wer.leise) { const t = neues(key, alt, neu, wer.name); if (t) this.ctx.waitUntil(this.melden({ body: t, tag: key }, wer.id)); }
    return { status: 200, ok: true, updated, v: neu };
  }
  // Links von Kalendern, die niemand mehr hat, nicht aufheben
  aufraeumen() {
    const da = new Set((this.get('members') || []).flatMap(m => (m.calendars || []).map(c => c && c.id))), u = this.get('_url') || {}, n = Object.keys(u);
    const weg = n.filter(k => !da.has(k)); if (weg.length) { weg.forEach(k => delete u[k]); this.put('_url', u); }
  }
  async setzeUrl(cal, url, details) {
    if (!(this.get('members') || []).some(m => (m.calendars || []).some(c => c && c.id === cal))) return null;
    const u = this.get('_url') || {}, e = u[cal] || {}; if (url === undefined && !e.url) return null;
    const neu = { ...e, url: url === undefined ? e.url : String(url).slice(0, 2000), details: typeof details === 'boolean' ? details : !!e.details };
    if (neu.url !== e.url) { delete neu.fehl; neu.ok = Date.now(); neu.next = neu.ok + FRISCH; } // die App hat den Kalender gerade selbst geladen
    if (JSON.stringify(neu) !== JSON.stringify(e)) { u[cal] = neu; this.put('_url', u); await this.wecker(); }
    return { ok: true, details: neu.details };
  }
  url(cal) { const e = (this.get('_url') || {})[cal]; return e ? { url: e.url, details: !!e.details } : null; }
  setzePush(wer, abo) { const s = this.get('_push') || {}; if (abo) s[wer] = abo; else delete s[wer]; this.put('_push', s); this.ctx.waitUntil(this.wecker()); return true; }
  // Neuer Zugangscode: alte Links öffnen nichts mehr. Mitteilungen gelten erst wieder, wenn ein Handy mit dem neuen Code da war.
  neuerCode(code, ich) {
    code = String(code || ''); if (code.length < 10 || code.length > 128) return null;
    this.put('meta', { name: this.get('meta').name, code });
    const s = this.get('_push') || {}; this.put('_push', ich && s[ich] ? { [ich]: s[ich] } : {}); this.sql.exec('DELETE FROM versuch');
    return { ok: true };
  }
  async loeschen(id) {
    await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); this.tabellen();
    this.put('_weg', { at: Date.now() });                // nur der Vermerk bleibt, damit kein Handy die Gruppe wieder anlegt
    await this.kvWeg(id); return { ok: true, geloescht: true };
  }
  async kvWeg(id) { await Promise.all(['g:', 'u:', 'p:'].map(x => this.env.DATA.delete(x + id))); }
  feed() { return { meta: this.get('meta'), events: this.get('events') || [], entries: this.get('entries') || [] }; }
  bremse(wer) { const j = Date.now(); this.zuletzt = this.zuletzt || {}; if (j - (this.zuletzt[wer] || 0) < 20000) return true; this.zuletzt[wer] = j; return false; }

  // ---------- Mitteilungen ----------
  async melden({ title, body, tag }, ausser, nur) {
    const s = this.get('_push') || {}, da = this.get('_da') || {}, m = this.get('meta'); if (!m || !da.id) return;
    await Promise.all(Object.entries(s).filter(([k]) => k !== ausser && (!nur || nur(k))).map(async ([k, a]) => {
      try {
        const st = await sendPush(this.env, a, { title: title || m.name, body, tag: da.id + '-' + tag, url: APP_URL + '#g=' + da.id });
        if (st === 404 || st === 410) { const j = this.get('_push') || {}; if (j[k] && j[k].endpoint === a.endpoint) { delete j[k]; this.put('_push', j); } }
      } catch (e) {}
    }));
  }

  // ---------- Wecker: Kalender auffrischen, an Treffen erinnern, Sonntags-Vorschau, aufräumen ----------
  termine(jetzt) { // Treffen, an die noch erinnert wird: am Vortag um 18 Uhr
    const e = this.get('_erinnert') || {};
    return (this.get('events') || []).filter(x => x && !x.demo && x.start > jetzt && e[x.id] !== x.start).map(x => { const p = berlin(x.start - TAG); return { x, at: berlinMs(p.y, p.mo, p.d, 18) }; })
      .filter(z => z.at > (z.x.at || 0) && jetzt - z.at < 4 * H);
  }
  async wecker() {
    const da = this.get('_da'); if (!da || this.get('_weg')) return;
    const j = Date.now(), z = [], push = Object.keys(this.get('_push') || {}).length;
    if (j - (this.get('_gesehen') || 0) < RUHE) for (const u of Object.values(this.get('_url') || {})) z.push(u.next || 0);
    if (push) { for (const t of this.termine(j)) z.push(t.at); z.push(naechsterSonntag(j)); }
    if (da.kv) z.push(da.at + 30 * TAG);
    const v = this.sql.exec('SELECT MIN(at) AS a FROM versuch').toArray()[0].a; if (v) z.push(v + H);
    if (z.length) await this.ctx.storage.setAlarm(Math.max(j + 3000, Math.min(...z))); else await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    const da = this.get('_da'); if (!da || this.get('_weg')) return;
    const j = Date.now();
    this.sql.exec('DELETE FROM versuch WHERE at <= ?', j - H);
    if (da.kv && j >= da.at + 30 * TAG) { try { await this.kvWeg(da.id); this.put('_da', { id: da.id, at: da.at }); } catch (e) {} }
    if (j - (this.get('_gesehen') || 0) < RUHE) { try { await this.auffrischen(j); } catch (e) { console.error('auffrischen', e && e.name); } }
    // Erst austragen, dann senden: lieber einmal zu wenig als doppelt
    const faellig = this.termine(j).filter(z => z.at <= j + 5000);
    if (faellig.length) {
      const e = this.get('_erinnert') || {}, gibt = new Set((this.get('events') || []).map(x => x.id)); for (const k in e) if (!gibt.has(k)) delete e[k];
      faellig.forEach(z => { e[z.x.id] = z.x.start; }); this.put('_erinnert', e);
      for (const { x } of faellig) await this.melden({ body: `Morgen: ${x.title}, ${uhr(x.start)} Uhr`, tag: 'morgen-' + x.id }, '', k => !((x.rsvp || {})[k] && x.rsvp[k].v === 0));
    }
    const p = berlin(j), woche = p.y + '-' + p.mo + '-' + p.d;
    if (p.weekday === 0 && p.hour === 18 && this.get('_sonntag') !== woche) { this.put('_sonntag', woche); const t = vorschau({ members: this.get('members') || [], entries: this.get('entries') || [] }, j); if (t) await this.melden({ title: this.get('meta').name + ' · Deine Woche', body: t, tag: 'week' }); }
    await this.wecker();
  }
  async auffrischen(j) {
    const u = this.get('_url') || {}, dran = Object.entries(u).filter(([, e]) => (e.next || 0) <= j + 5000).sort((a, b) => (a[1].next || 0) - (b[1].next || 0)).slice(0, PRO_LAUF);
    if (!dran.length) return;
    const erg = await Promise.all(dran.map(async ([id, e]) => { const r = await kalender(e.url); let busy = null; if (r.ok) try { busy = parseBusy(r.body, 190, j, !!e.details); } catch (x) {} return [id, e, r, busy]; }));
    const jetzt = this.get('_url') || {}, ms = this.get('members') || []; let neu = false; // frisch lesen: während des Abrufs kann sich etwas geändert haben
    for (const [id, e, r, busy] of erg) {
      const n = jetzt[id]; if (!n || n.url !== e.url || !!n.details !== !!e.details) continue;
      const c = ms.flatMap(m => m.calendars || []).find(x => x && x.id === id);
      if (busy) { n.ok = Date.now(); delete n.fehl; n.next = n.ok + FRISCH; if (c) { if (c.kaputt || JSON.stringify(c.busy) !== JSON.stringify(busy) || n.ok - (c.fetchedAt || 0) > 2 * H) neu = true; c.busy = busy; c.fetchedAt = n.ok; delete c.kaputt; } }
      else { // erst nach mehreren Fehlern über mehr als einen Tag sagen, dass der Link nicht mehr geht
        n.fehl = (n.fehl || 0) + 1; n.next = Date.now() + Math.min(12 * H, 15 * 60000 * 2 ** Math.min(n.fehl, 6));
        if (c && !c.kaputt && n.fehl >= 4 && Date.now() - (n.ok || c.fetchedAt || 0) > TAG) { c.kaputt = r.status || 1; neu = true; }
      }
    }
    this.put('_url', jetzt); if (neu) this.put('members', ms);
  }
}

// ---------- Kalender abrufen: durchgereicht wird nur echter Kalender-Inhalt ----------
const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', 'Accept': 'text/calendar, text/plain, */*', 'Accept-Language': 'de-DE,de;q=0.9' };
export async function kalender(raw) {
  const http = /^http:/i.test(raw); let u; try { u = new URL(String(raw).replace(/^webcals?:/i, 'https:')); } catch (e) { return { ok: false, status: 0 }; }
  if (u.protocol === 'http:') u.protocol = 'https:';
  if (u.protocol !== 'https:') return { ok: false, status: 0 };
  let r = await fetch(u, { headers: UA, redirect: 'follow' }).catch(() => null);
  if ((!r || !r.ok) && http) { u.protocol = 'http:'; r = await fetch(u, { headers: UA, redirect: 'follow' }).catch(() => null); }
  if (!r) return { ok: false, status: 502 };
  if (+(r.headers.get('content-length') || 0) > 5e6) return { ok: false, status: 413 };
  const t = (await r.text()).replace(/^\uFEFF/, '');
  if (!r.ok) return { ok: false, status: r.status };
  if (t.length > 5e6) return { ok: false, status: 413 };
  return /BEGIN:VCALENDAR/i.test(t.slice(0, 10000)) ? { ok: true, body: t } : { ok: false, status: r.status, page: true };
}

// ---------- Texte für Mitteilungen ----------
const ART = { nacht: 'Nacht', homeoffice: 'Homeoffice', urlaub: 'Urlaub', arbeit: 'Arbeit', termin: 'Termin', sonstiges: 'Sonstiges' };
const wann = ms => new Date(ms).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const uhr = ms => new Date(ms).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
function neues(key, alt, neu, wer) {
  const da = new Set(alt.map(x => x && x.id)), x = neu.find(y => !da.has(y.id) && !y.demo); if (!x) return null;
  const by = wer ? wer + ': ' : '', eur = n => Number(n).toFixed(2).replace('.', ',') + ' €';
  if (key === 'events') return `${by}Neues Treffen – ${x.title} · ${wann(x.start)} Uhr`;
  if (key === 'polls') return `${by}Neue Umfrage – ${x.title}`;
  if (key === 'wannados') return `${by}Neue Idee – ${x.text}`;
  if (key === 'entries') return `${by}Neuer Eintrag – ${x.title || ART[x.type] || 'Eintrag'} · ${x.allDay ? new Date(x.start).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit' }) : wann(x.start) + ' Uhr'}`;
  if (key === 'expenses') return x.zahlung ? `${x.who} hat ${x.an} ${eur(x.amount)} gegeben` : `${x.who} hat ${eur(x.amount)} ausgelegt – ${x.what}`;
  return null;
}

// ---------- Berliner Zeit ----------
const BERLIN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function berlin(ms) {
  const o = {}; for (const x of BERLIN.formatToParts(new Date(ms))) o[x.type] = x.value;
  return { weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday), y: +o.year, mo: +o.month - 1, d: +o.day, hour: +o.hour % 24, minute: +o.minute };
}
export function berlinMs(y, mo, d, h, mi = 0) { const p = berlin(Date.UTC(y, mo, d, 12)); return Date.UTC(y, mo, d, h, mi) - (p.hour - 12) * H; }
function naechsterSonntag(j) { const p = berlin(j); let t = berlinMs(p.y, p.mo, p.d + (7 - p.weekday) % 7, 18); if (t <= j) t = berlinMs(p.y, p.mo, p.d + (7 - p.weekday) % 7 + 7, 18); return t; }

// Gemeinsame freie Abende und Wochenenden der nächsten 7 Tage
export function vorschau(data, now) {
  const eigen = m => data.entries.filter(x => x && ['arbeit', 'urlaub', 'termin'].includes(x.type) && (x.memberId ? x.memberId === m.id : (x.person || '').toLowerCase() === (m.name || '').toLowerCase()));
  const leute = data.members.filter(m => !m.demo && ((m.calendars || []).length || m.fest)); if (leute.length < 2) return null;
  const t = berlin(now), tage = [...Array(8)].map((_, i) => { const b = new Date(Date.UTC(t.y, t.mo, t.d + i)); return { y: b.getUTCFullYear(), mo: b.getUTCMonth(), d: b.getUTCDate(), wd: b.getUTCDay(), iso: b.toISOString().slice(0, 10) }; });
  const busy = [];
  for (const m of leute) {
    for (const c of m.calendars || []) for (const b of c.busy || []) if (!(b[2] && c.incAllDay === false)) busy.push(b);
    const e = eigen(m); for (const x of e) busy.push([+x.start, +x.end]);
    for (const g of tage) { const z = festZeit(m.fest, g.iso); if (!z) continue; const [a, b] = z.map(q => q.split(':').map(Number)), s = berlinMs(g.y, g.mo, g.d, a[0], a[1]); let en = berlinMs(g.y, g.mo, g.d, b[0], b[1]); if (en <= s) en += TAG; if (!e.some(x => x.type === 'urlaub' && x.start <= s && x.end > s)) busy.push([s, en]); }
  }
  busy.sort((a, b) => a[0] - b[0]);
  const frei = [];
  for (const g of tage.slice(1)) {
    const ws = berlinMs(g.y, g.mo, g.d, g.wd === 0 || g.wd === 6 ? 10 : 17), we = berlinMs(g.y, g.mo, g.d, 23); let cur = ws, best = null;
    for (const b of busy) { if (b[1] <= cur) continue; if (b[0] >= we) break; if (b[0] - cur >= 2 * H) { best = [cur, b[0]]; break; } cur = Math.max(cur, b[1]); if (cur >= we) break; }
    if (!best && we - cur >= 2 * H) best = [cur, we];
    if (best) frei.push({ wd: g.wd, s: best[0], e: best[1] });
  }
  if (!frei.length) return 'Nächste Woche gibt es keinen gemeinsamen freien Abend.';
  const hh = ms => { const p = berlin(ms); return p.minute ? `${p.hour}:${String(p.minute).padStart(2, '0')}` : `${p.hour}`; };
  return `Ihr habt alle Zeit: ${frei.slice(0, 3).map(f => `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][f.wd]} ${hh(f.s)}–${hh(f.e)}`).join(' · ')} Uhr${frei.length > 3 ? ` (+${frei.length - 3} weitere)` : ''}. Jetzt Treffen festlegen?`;
}
