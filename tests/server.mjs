// Server-Test. Vorher:  node tests/start.mjs   (legt Altbestand an und startet den Server auf Port 8788)
// Dann:  node tests/server.mjs
import '../abgleich.js';
import { readFileSync } from 'node:fs';
const { unterschied: un, anwenden: an, feiertage, festZeit } = globalThis.FAbgleich;
const B = 'http://localhost:8788', O = { Origin: 'http://localhost:8790' }; let ok = 0, bad = 0;
const t = (n, c, x) => { c ? ok++ : bad++; if (!c) console.log('FAIL', n, JSON.stringify(x === undefined ? null : x).slice(0, 400)); };
const f = (m, p, b, h = {}) => fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...O, ...h }, body: b === undefined ? undefined : JSON.stringify(b) }).then(async r => { const s = await r.text(); let j; try { j = JSON.parse(s); } catch (e) { j = s; } return [r.status, j, r.headers]; });
const gl = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// ---------- Abgleich
const A = [{ id: 'a', t: 1, likes: ['x'], r: { p: { v: 1 } } }, { id: 'b', opt: [{ id: 'o1', votes: [] }, { id: 'o2', votes: ['z'] }] }], kl = x => JSON.parse(JSON.stringify(x));
const Q = kl(A); Q[0].likes.push('ich'); Q[0].r.ich = { v: 0 }; const W = kl(A); W[0].likes.push('du'); W[0].r.du = { v: 1 }; W[0].t = 5; W[1].opt[0].votes.push('du'); W.push({ id: 'c' });
const beide = an(an(A, un(A, Q)), un(A, W)); t('gleichzeitig: Herzen', gl(beide[0].likes, ['x', 'ich', 'du']), beide); t('gleichzeitig: Zusagen', Object.keys(beide[0].r).length === 3); t('gleichzeitig: Feld und Neues', beide[0].t === 5 && beide.length === 3 && gl(beide[1].opt[0].votes, ['du']));
t('gelöscht', gl(an(A, un(A, [A[1]])), [A[1]])); t('nichts geändert', un(A, kl(A)) === undefined); t('leer gefüllt', gl(an(undefined, un([], [{ id: 'q' }])), [{ id: 'q' }])); t('kein Prototyp', ({}).boese === undefined && an({}, { o: JSON.parse('{"__proto__":{"v":{"boese":1}}}'), x: [] }).boese === undefined);
t('Änderung an Gelöschtem bleibt weg', gl(an([A[1]], un(A, Q)), [A[1]]));
t('Feiertage NRW', feiertage(2027, 'NW')['2027-05-27'] === 'Fronleichnam' && feiertage(2027, 'NW')['2027-03-26'] === 'Karfreitag' && !feiertage(2027, 'NW')['2027-01-06'] && feiertage(2026, 'SN')['2026-11-18'] === 'Buß- und Bettag');
const fest = { tage: { 1: ['08:30', '17:30'] }, land: 'NW' }; t('feste Zeiten', gl(festZeit(fest, '2027-01-04'), ['08:30', '17:30']) && festZeit(fest, '2027-01-05') === null && festZeit(fest, '2027-03-29') === null);
// ---------- Zugang
const id = 'test-' + Math.random().toString(36).slice(2, 10), C = { 'X-Group-Code': 'geheim-123456' }, G = '/group/' + id; let r;
r = await f('GET', G); t('leer', r[0] === 200 && gl(r[1], {}), r); r = await f('PATCH', G + '/wannados', { s: [{ id: 'x' }], u: {}, d: [] }, C); t('erst anlegen', r[0] === 404, r);
r = await f('PUT', G + '/meta', { name: 'Test', code: '1234' }, C); t('kurzer Code abgelehnt', r[0] === 400, r); r = await f('PUT', G + '/meta', { name: 'Test', code: C['X-Group-Code'] }, C); t('angelegt', r[0] === 200, r);
r = await f('GET', G, undefined, C); t('Code bleibt geheim', r[1].meta.name === 'Test' && !JSON.stringify(r[1]).includes('geheim'), r); r = await f('GET', G); t('ohne Code zu', r[0] === 403, r);
r = await f('GET', G, undefined, { ...C, Origin: 'https://boese.example' }); t('fremde Seite', r[0] === 403, r);
// ---------- gleichzeitiges Schreiben
const v = await Promise.all([...Array(15)].map((_, i) => f('PATCH', G + '/wannados', { s: [{ id: 'w' + i, text: 'Idee ' + i, likes: [] }], u: {}, d: [] }, C))); t('15 gleichzeitig', v.every(x => x[0] === 200)); r = await f('GET', G, undefined, C); t('alle da', r[1].wannados.length === 15, r[1].wannados);
const seit = r[1]._updated; r = await f('GET', G, undefined, { ...C, 'X-Since': String(seit) }); t('nichts Neues', !r[1].wannados && r[1]._updated === seit, r); await f('PATCH', G + '/polls', { s: [{ id: 'p1', title: 'Essen', options: [] }], u: {}, d: [] }, C); r = await f('GET', G, undefined, { ...C, 'X-Since': String(seit) }); t('nur das Neue', r[1].polls && !r[1].wannados, r);
r = await f('PATCH', G + '/wannados', { s: [{ id: "x');alert(1)//" }], u: {}, d: [] }, C); t('kaputte Nummer abgelehnt', r[0] === 400, r); r = await f('PATCH', G + '/fremd', { s: [], u: {}, d: [] }, C); t('unbekannter Bereich', r[0] === 400, r); r = await f('PUT', G + '/_push', [], C); t('interne Bereiche zu', r[0] === 404, r);
r = await f('PUT', G + '/events', [{ id: 'e1', title: 'Alt', start: Date.now() + 9e8, end: Date.now() + 9.1e8 }], C); t('alter App-Stand kann noch speichern', r[0] === 200, r);
// ---------- Kalender-Links
r = await f('PUT', G + '/calurl', { cal: 'k1', url: 'https://a.example/x.ics' }, C); t('Link nur zu vorhandenem Kalender', r[0] === 404, r);
await f('PATCH', G + '/members', { s: [{ id: 'm1', name: 'Jamie', calendars: [{ id: 'k1', src: 'link', busy: [] }] }], u: {}, d: [] }, C); r = await f('PUT', G + '/calurl', { cal: 'k1', url: 'https://a.example/geheimlink.ics', details: true }, C); t('Link hinterlegt', r[0] === 200 && r[1].details === true, r);
r = await f('GET', G, undefined, C); t('Link kommt nie zurück', !JSON.stringify(r[1]).includes('geheimlink')); r = await f('PUT', G + '/caldetails', { cal: 'k1', details: false }, C); t('Details aus', r[1].details === false, r);
await f('PATCH', G + '/members', { s: [], u: { m1: { o: { calendars: { s: [], u: {}, d: ['k1'] } }, x: [] } }, d: [] }, C); r = await f('GET', G + '/cal/k1', undefined, C); t('Kalender weg, Link weg', r[0] === 404, r);
r = await f('POST', G + '/abruf', { url: 'http://localhost:8791/kal.ics' }, C); t('Abruf', r[1].ok === true && r[1].body.includes('VEVENT'), r); r = await f('POST', G + '/abruf', { url: 'https://x' }); t('Abruf braucht Code', r[0] === 403, r); r = await f('GET', '/?url=https://a.example/x.ics'); t('kein offener Abruf mehr', r[0] === 404, r);
// ---------- Push
const abo = { endpoint: 'https://push.example/1', keys: { p256dh: 'a', auth: 'b' } }; r = await f('PUT', '/push/' + id, { member: 'ich', sub: abo }, C); t('Push an', r[0] === 200, r); r = await f('PUT', '/push/' + id, { member: 'du', sub: abo }); t('Push braucht Code', r[0] === 403, r); r = await f('DELETE', '/push/' + id + '/abcdef', undefined, C); t('Push aus', r[0] === 200, r); r = await f('GET', '/push/key'); t('Push-Schlüssel', r[0] === 200 && r[1].length > 80, r);
// ---------- Abo
const tok = async c => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${id}:${c}:friends-feed`)))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 24);
r = await f('GET', `/feed/${id}/${await tok(C['X-Group-Code'])}.ics`); t('Abo', r[0] === 200 && String(r[1]).includes('SUMMARY:Alt'), r); r = await f('GET', `/feed/${id}/${'0'.repeat(24)}.ics`); t('Abo falsch', r[0] === 404, r);
// ---------- neuer Code
r = await f('POST', G + '/code', { neu: 'kurz' }, C); t('neuer Code zu kurz', r[0] === 400, r); r = await f('POST', G + '/code', { neu: 'ganz-neuer-code', ich: 'ich' }, C); t('neuer Code', r[0] === 200, r); r = await f('GET', G, undefined, C); t('alter Code zu', r[0] === 403, r); const N = { 'X-Group-Code': 'ganz-neuer-code' }; r = await f('GET', G, undefined, N); t('neuer Code offen', r[0] === 200, r);
r = await f('GET', `/feed/${id}/${await tok(C['X-Group-Code'])}.ics`); t('altes Abo zu', r[0] === 404, r);
// ---------- Sperre
for (let i = 0; i < 30; i++) await f('GET', G, undefined, { 'X-Group-Code': 'immer-derselbe' }); r = await f('GET', G, undefined, N); t('derselbe falsche Code sperrt nicht', r[0] === 200, r);
let st = 0; for (let i = 0; i < 12; i++) st = (await f('GET', G, undefined, { 'X-Group-Code': 'raten' + i }))[0]; t('Raten wird gesperrt', st === 429, st); r = await f('GET', G, undefined, N); t('Anschluss gesperrt', r[0] === 429, r);
// ---------- löschen
const id2 = id + 'b', G2 = '/group/' + id2; await f('PUT', G2 + '/meta', { name: 'Weg', code: 'abcdefgh' }); const D = { 'X-Group-Code': 'abcdefgh' }; await f('PATCH', G2 + '/wannados', { s: [{ id: 'x', text: 'y' }], u: {}, d: [] }, D);
r = await f('DELETE', G2, undefined, { 'X-Group-Code': 'nein' }); t('löschen braucht Code', r[0] === 403, r); r = await f('DELETE', G2, undefined, D); t('gelöscht', r[0] === 200, r); r = await f('GET', G2, undefined, D); t('bleibt weg', r[0] === 410, r); r = await f('PUT', G2 + '/meta', { name: 'Weg', code: 'abcdefgh' }, D); t('kein Wiederanlegen', r[0] === 410, r);
// ---------- Altbestand aus dem KV-Speicher
r = await f('GET', '/group/altgruppe-abc123', undefined, { 'X-Group-Code': '1234' }); t('Altbestand übernommen', r[0] === 200 && r[1].meta.name === 'Alte Runde' && r[1].members.length === 1 && r[1].expenses.length === 1, r); r = await f('GET', '/group/altgruppe-abc123'); t('Altbestand weiter geschützt', r[0] === 403, r); r = await f('PUT', '/group/altgruppe-abc123/caldetails', { cal: 'kalt', details: true }, { 'X-Group-Code': '1234' }); t('alter Kalender-Link übernommen', r[0] === 200, r);
await new Promise(z => setTimeout(z, 9000)); r = await f('GET', '/group/altgruppe-abc123', undefined, { 'X-Group-Code': '1234' }); const kb = r[1].members[0].calendars[0]; t('Hintergrund-Abgleich', kb.busy.length === 1 && kb.busy[0][1] - kb.busy[0][0] === 8 * 36e5 && kb.busy[0][3] === 'Frühdienst', kb);
r = await f('PUT', '/group/c-abcdefghijklmnop/members', {}, {}); t('Paare umgezogen', r[0] === 410, r);
console.log('server ok', ok, 'bad', bad); process.exit(bad ? 1 : 0);
