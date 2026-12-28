/* Friends-App, zweiter Teil: Abgleich mit dem Server, Gruppe verwalten, feste Arbeitszeiten, Kosten, Schnelleingabe.
   Wird vor dem Skript in index.html geladen und enthält deshalb nur Funktionen und eigene Variablen. */
'use strict';
const LISTEN = {
  members: [() => members, v => { members = v; }], wannados: [() => wannados, v => { wannados = v; }], polls: [() => polls, v => { polls = v; }],
  expenses: [() => expenses, v => { expenses = v; }], events: [() => events, v => { events = v; }], entries: [() => entries, v => { entries = v; }]
};
const klon = x => JSON.parse(JSON.stringify(x));
let stand = {};               // letzter bekannter Server-Stand je Liste, Grundlage für den Unterschied
let offen = new Set();        // Listen mit Änderungen, die noch nicht auf dem Server sind
let serverStand = 0, neuOffline = false, schreibNr = 0, kette = Promise.resolve();
const leeren = () => { for (const k in LISTEN) LISTEN[k][1]([]); stand = {}; offen = new Set(); serverStand = 0; neuOffline = false; };

/* ================= Daten von anderen nie ungeprüft anzeigen ================= */
const ID_OK = /^[A-Za-z0-9_.-]{1,64}$/;
function rein(k, l) {
  if (!Array.isArray(l)) return [];
  l = l.filter(x => x && typeof x === 'object' && ID_OK.test(x.id));
  if (k === 'members') for (const m of l) {
    m.name = String(m.name || '?').slice(0, 60);
    m.calendars = (Array.isArray(m.calendars) ? m.calendars : []).filter(c => c && (!c.id || ID_OK.test(c.id)));
    for (const c of m.calendars) { c.busy = (Array.isArray(c.busy) ? c.busy : []).filter(b => Array.isArray(b) && +b[1] > +b[0]).map(b => typeof b[3] === 'string' ? [+b[0], +b[1], b[2] ? 1 : 0, b[3]] : [+b[0], +b[1], b[2] ? 1 : 0]); if (c.fetchedAt) c.fetchedAt = +c.fetchedAt || 0; }
  }
  if (k === 'polls') for (const p of l) p.options = (Array.isArray(p.options) ? p.options : []).filter(o => o && ID_OK.test(o.id));
  if (k === 'events' || k === 'entries') { for (const e of l) { e.start = +e.start; e.end = +e.end; } l = l.filter(e => isFinite(e.start) && isFinite(e.end)); }
  if (k === 'expenses') for (const e of l) { e.amount = +e.amount || 0; if (e.fuer && !Array.isArray(e.fuer)) delete e.fuer; }
  return l;
}

/* ================= Lokal merken ================= */
function persistLocal() {
  if (!groupId) return;
  const o = { groupName, code: groupCode, offen: [...offen], stand: {}, neu: neuOffline };
  for (const k in LISTEN) o[k] = LISTEN[k][0](); for (const k of offen) o.stand[k] = stand[k] || [];
  try { localStorage.setItem('fs2.cache.' + groupId, JSON.stringify(o)); } catch (e) {}
}
function ausCache(id) {
  let c = null; try { c = JSON.parse(localStorage.getItem('fs2.cache.' + id) || 'null'); } catch (e) {} if (!c) return null;
  for (const k in LISTEN) { LISTEN[k][1](rein(k, c[k])); stand[k] = klon(LISTEN[k][0]()); }
  offen = new Set((c.offen || []).filter(k => LISTEN[k])); for (const k of offen) stand[k] = (c.stand || {})[k] || [];
  neuOffline = !!c.neu; return c;
}

/* ================= Abgleich ================= */
// 'ok' | 'empty' (gibt es nicht) | 'locked' | 'gesperrt' | 'weg' | 'offline'
async function loadGroup() {
  const id = groupId, nr = schreibNr; if (!id) return 'offline';
  try {
    const r = await fetch(API + '/group/' + id, { headers: codeHeaders(serverStand ? { 'X-Since': String(serverStand) } : {}), cache: 'no-store' });
    if (id !== groupId) return 'offline';
    if (r.status === 403) return 'locked'; if (r.status === 410) return 'weg'; if (r.status === 429) return 'gesperrt'; if (!r.ok) return 'offline';
    const d = await r.json(); if (id !== groupId) return 'offline';
    if (!d || !d.meta) return 'empty';
    if (nr === schreibNr) einspielen(d); // sonst ist die Antwort älter als das, was wir gerade gespeichert haben
    if (offen.size) for (const k of [...offen]) schreib(k, true);
    return 'ok';
  } catch (e) { return 'offline'; }
}
function einspielen(d) {
  let neu = false; const { unterschied, anwenden } = FAbgleich;
  if (d.meta.name && d.meta.name !== groupName && !document.querySelector('.name-input')) { groupName = d.meta.name; neu = true; }
  for (const k in LISTEN) if (k in d) {
    const s = rein(k, d[k]), u = offen.has(k) ? unterschied(stand[k] || [], LISTEN[k][0]()) : null;
    stand[k] = klon(s); LISTEN[k][1](u ? anwenden(s, u) : s); neu = true;
  }
  serverStand = d._updated || 0; if (neu) { persistLocal(); renderAll(); }
}
// Schickt nur, was sich seit dem letzten Server-Stand geändert hat. Ohne Netz bleibt es vorgemerkt.
async function saveKey(key, value, leise) {
  LISTEN[key][1](value); offen.add(key); persistLocal(); if (!groupId) return false;
  return schreib(key, leise);
}
function schreib(key, leise) { const id = groupId, p = kette.then(() => id === groupId ? schreibJetzt(id, key, leise) : false); kette = p.catch(() => {}); return p; }
async function schreibJetzt(id, key, leise) {
  const { unterschied, anwenden } = FAbgleich, [hol, setz] = LISTEN[key], jetzt = klon(hol()), u = unterschied(stand[key] || [], jetzt);
  if (!u) { offen.delete(key); persistLocal(); return true; }
  let r; saving = true;
  try {
    const h = { 'Content-Type': 'application/json', 'X-Member-Id': myId || '', 'X-Member-Name': encodeURIComponent(myName()) }; if (leise) h['X-Silent'] = '1';
    r = await fetch(API + '/group/' + id + '/' + key, { method: 'PATCH', headers: codeHeaders(h), body: JSON.stringify(u) });
  } catch (e) { return false; } finally { saving = false; }
  if (id !== groupId) return r.ok;
  if (r.status === 410) { gruppeWeg(); return false; }
  if (r.status === 413) { toast('Die Gruppe ist voll. Löscht etwas Altes, dann geht es wieder.', 6000); return false; }
  if (r.status === 400) { offen.delete(key); serverStand = 0; loadGroup(); return false; }
  if (!r.ok) return false;
  const d = await r.json(); if (id !== groupId) return true;
  schreibNr++; const v = rein(key, d.v), spaeter = unterschied(jetzt, hol()), vorher = JSON.stringify(hol());
  stand[key] = klon(v); setz(spaeter ? anwenden(v, spaeter) : v); if (!spaeter) offen.delete(key);
  persistLocal(); if (JSON.stringify(hol()) !== vorher) renderAll();
  return true;
}
async function saveMeta() { // Name ändern oder Gruppe anlegen
  if (!groupId) return false;
  try { const r = await fetch(API + '/group/' + groupId + '/meta', { method: 'PUT', headers: codeHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ name: groupName, code: groupCode }) }); return r.ok; } catch (e) { return false; }
}
async function anlegen() {
  if (groupCode.length < 8) groupCode = zufall(14);
  neuOffline = !(await saveMeta()); for (const k in LISTEN) { stand[k] = []; if (LISTEN[k][0]().length) offen.add(k); } persistLocal();
  if (!neuOffline) for (const k of [...offen]) schreib(k, true);
  return !neuOffline;
}
let bedient = Date.now(), zuletztGeladen = 0;
['pointerdown', 'keydown', 'scroll'].forEach(e => addEventListener(e, () => { bedient = Date.now(); }, { passive: true }));
function startSync() {
  stopSync(); zuletztGeladen = Date.now();
  syncTimer = setInterval(() => { if (document.hidden || saving || Date.now() - zuletztGeladen < (Date.now() - bedient > 120000 ? 24000 : 7500)) return; abgleich(); }, 2000);
  clearInterval(window._refT); window._refT = setInterval(() => { if (!document.hidden) refreshCals(); }, 10 * 60000);
}
function stopSync() { clearInterval(syncTimer); syncTimer = null; clearInterval(window._refT); }
async function abgleich() {
  if (!groupId || !syncTimer) return; zuletztGeladen = Date.now(); const id = groupId, r = await loadGroup(); if (id !== groupId) return;
  if (r === 'weg') gruppeWeg(); else if (r === 'locked') { askCode(id); toast('Der Einladungs-Link wurde erneuert. Lass dir den neuen schicken.', 6000); } else if (r === 'empty' && neuOffline) anlegen();
}
addEventListener('online', () => abgleich()); document.addEventListener('visibilitychange', () => { if (!document.hidden) abgleich(); });

/* ================= Gruppe öffnen, anlegen ================= */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const zufall = n => [...crypto.getRandomValues(new Uint32Array(n))].map(x => ALPHABET[x % ALPHABET.length]).join('');
function createGroup() {
  const name = $('newGroupName').value.trim().slice(0, 40); if (!name) { $('newGroupName').focus(); return; }
  const slug = name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'gruppe';
  enterGroup((slug === 'c' || slug.startsWith('c-') ? 'g-' : '') + slug + '-' + zufall(8), name, zufall(14), true);
}
function openRecent(i) { const g = recentGroups()[i]; if (g && /^[A-Za-z0-9_-]{4,64}$/.test(g.id)) enterGroup(g.id, null, g.code || null); }
async function enterGroup(id, presetName, code, isNew, viaJoin) {
  stopSync(); leeren(); groupId = id; groupName = presetName || (recentGroups().find(g => g.id === id) || {}).name || ''; groupCode = code == null ? '' : code;
  history.replaceState(null, '', location.pathname + '#g=' + id);
  $('groupGate').style.display = 'none'; $('appWrap').style.display = '';
  const c = ausCache(id); if (c) { groupName = c.groupName || groupName; if (c.code && code == null) groupCode = c.code; }
  renderAll();
  const res = isNew ? 'empty' : await loadGroup(); if (groupId !== id) return;
  if (res === 'locked') return askCode(id);
  if (res === 'weg') return gruppeWeg();
  if (res === 'gesperrt') { groupId = null; showGate(); toast('Zu viele falsche Codes von diesem Anschluss. Versuch es in einer Stunde nochmal.', 7000); return; }
  if (res === 'empty') {
    if (!isNew && !c) { groupId = null; showGate(); toast('Diese Gruppe gibt es nicht. Prüf den Link.', 5000); return; }
    if (!(await anlegen()) && isNew) toast('Du bist offline. Die Gruppe wird angelegt, sobald du Netz hast.', 5000);
  }
  if (res === 'offline' && !c) { groupId = null; showGate(); toast('Keine Verbindung. Versuch es gleich nochmal.', 5000); return; }
  await drin(id);
}
async function drin(id) {
  rememberGroup(id, groupName, groupCode); history.replaceState(null, '', location.pathname + '#g=' + id + (groupCode ? '~' + encodeURIComponent(groupCode) : ''));
  renderAll(); startSync(); maybeStartTour(); syncPush();
  syncMyCalUrls().then(() => refreshCals());
}
const codeAus = t => { const m = String(t).match(/[#&]g=[A-Za-z0-9_-]{4,64}~([^&\s]+)/); return m ? decodeURIComponent(m[1]) : String(t).trim(); };
function lokalWeg(id) { try { localStorage.removeItem('fs2.cache.' + id); localStorage.removeItem('fs2.push.' + id); localStorage.removeItem('fs2.pushAt.' + id); localStorage.setItem('fs2.recent', JSON.stringify(recentGroups().filter(g => g.id !== id))); } catch (e) {} }
function gruppeWeg(text) { const id = groupId; sheetZu(); lokalWeg(id); history.replaceState(null, '', location.pathname); switchGroup(); toast(text || 'Diese Gruppe wurde gelöscht.', 5000); }

/* ================= Gruppe verwalten ================= */
async function anfrage(pfad, method, body) { try { return await fetch(API + '/group/' + groupId + pfad, { method, headers: codeHeaders({ 'Content-Type': 'application/json' }), body: body ? JSON.stringify(body) : undefined }); } catch (e) { return { ok: false, status: 0 }; } }
function openNeuerLink() {
  sheetAuf(`<h2>Neuer Einladungs-Link</h2><p class="lead">Der bisherige Link funktioniert dann nicht mehr. Wer dabei bleiben soll, braucht den neuen. Auch der abonnierte Gruppenkalender muss neu eingerichtet werden.</p>
    <div class="stack"><button class="btn btn-main" onclick="neuerLink(this)">Neuen Link erzeugen</button><button class="btn btn-text" onclick="sheetZu()">Abbrechen</button></div>`, 'Neuer Einladungs-Link');
}
async function neuerLink(b) {
  b.disabled = true; const neu = zufall(14), r = await anfrage('/code', 'POST', { neu, ich: myId }); if (!r.ok) { b.disabled = false; toast('Hat nicht geklappt. Bist du online?'); return; }
  groupCode = neu; persistLocal(); rememberGroup(groupId, groupName, groupCode); history.replaceState(null, '', location.pathname + '#g=' + groupId + '~' + neu); renderAll();
  sheetAuf(`<h2>Fertig</h2><p class="lead">Schick den neuen Link jetzt an alle, die dabei bleiben sollen.</p><div class="stack"><button class="btn btn-main" onclick="shareRound()">${ico('share')}Link teilen</button><button class="btn btn-text" onclick="sheetZu()">Fertig</button></div>`, 'Neuer Link');
}
function openVerlassen() {
  sheetAuf(`<h2>Gruppe verlassen?</h2><p class="lead">Dein Name, dein Kalender, deine Einträge, Zusagen, Herzen und Stimmen verschwinden aus der Gruppe. Ideen, Umfragen und Kosten bleiben für die anderen stehen.</p>
    <div class="stack"><button class="btn btn-main" onclick="verlassen(this)">Verlassen</button><button class="btn btn-text" onclick="sheetZu()">Abbrechen</button></div>`, 'Gruppe verlassen');
}
async function verlassen(b) {
  b.disabled = true; if (await loadGroup() !== 'ok') { b.disabled = false; toast('Dafür brauchst du Internet.'); return; }
  const m = myMember(), n = myName().toLowerCase();
  if (m) members = members.filter(x => x.id !== m.id);
  entries = entries.filter(x => !((m && x.memberId === m.id) || (n && (x.person || '').toLowerCase() === n)));
  events.forEach(e => { if (e.rsvp) delete e.rsvp[myId]; }); wannados.forEach(w => { w.likes = (w.likes || []).filter(x => x !== myId); }); polls.forEach(p => p.options.forEach(o => { o.votes = (o.votes || []).filter(x => x !== myId); }));
  let ok = true; for (const k of ['members', 'entries', 'events', 'wannados', 'polls']) ok = await saveKey(k, LISTEN[k][0](), true) && ok;
  if (!ok) { b.disabled = false; toast('Hat nicht ganz geklappt. Versuch es nochmal.'); return; }
  try { await fetch(API + '/push/' + groupId + '/' + encodeURIComponent(myId), { method: 'DELETE', headers: codeHeaders() }); } catch (e) {}
  gruppeWeg('Du bist raus. Der Link öffnet die Gruppe wieder.');
}
function openLoeschen() {
  sheetAuf(`<h2>Gruppe für alle löschen?</h2><p class="lead">Treffen, Ideen, Umfragen, Kosten und Kalender verschwinden sofort für alle. Das lässt sich in der App nicht rückgängig machen. Sichere vorher, was ihr noch braucht.</p>
    <div><label for="wegName">Zur Sicherheit: Wie heißt die Gruppe?</label><input type="text" id="wegName" autocomplete="off" placeholder="${esc(groupName)}"></div>
    <div class="stack"><button class="btn btn-main" style="background:var(--red);color:#fff" onclick="loeschen(this)">Endgültig löschen</button><button class="btn btn-soft" onclick="sichern()">Erst sichern</button><button class="btn btn-text" onclick="sheetZu()">Abbrechen</button></div>`, 'Gruppe löschen');
}
async function loeschen(b) {
  if ($('wegName').value.trim().toLowerCase() !== groupName.trim().toLowerCase()) { toast('Der Name stimmt nicht'); $('wegName').focus(); return; }
  b.disabled = true; const r = await anfrage('', 'DELETE'); if (!r.ok && r.status !== 410) { b.disabled = false; toast('Hat nicht geklappt. Bist du online?'); return; }
  gruppeWeg('Die Gruppe ist gelöscht.');
}
async function sichern() {
  await loadGroup(); const o = { app: 'Friends-App', gruppe: groupName, stand: new Date().toISOString(), personen: members, treffen: events, eintraege: entries, ideen: wannados, umfragen: polls, kosten: expenses };
  const name = 'Friends-App ' + (groupName.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Gruppe') + '.json', f = new File([JSON.stringify(o, null, 2)], name, { type: 'application/json' });
  if (isIOS && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(() => {}); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); toast('Gesichert als „' + name + '“');
}

/* ================= Kalender ================= */
// Nur über den eigenen Server. Der Link steht nie in einer Adresse und geht an keinen anderen Dienst.
async function fetchIcs(url) { const r = await anfrage('/abruf', 'POST', { url }); if (!r.ok) return { ok: false, status: -1 }; try { return await r.json(); } catch (e) { return { ok: false, status: -1 }; } }
function linkProblem(d) {
  if (d.status === -1) return 'Unser Server ist gerade nicht erreichbar. Versuch es gleich nochmal.';
  if ([401, 403, 404, 410].includes(d.status)) return 'Der Kalender-Anbieter lehnt den Link ab (' + d.status + '). Meist ist er abgelaufen. Erzeug dort einen neuen.';
  if (d.page) return 'Unter dem Link liegt kein Kalender, sondern eine Webseite, z. B. ein Login. Nimm den Abo- oder iCal-Link.';
  if (d.status === 413) return 'Der Kalender ist zu groß.';
  return 'Der Kalender-Anbieter antwortet gerade nicht. Versuch es später nochmal oder nimm als Notlösung die .ics-Datei.';
}
let calArm = '';
async function calWeg(id, b) {
  if (calArm !== id) { calArm = id; b.textContent = 'Wirklich entfernen?'; b.classList.add('confirm'); setTimeout(() => { if (calArm === id) { calArm = ''; if (b.isConnected) { b.textContent = 'Kalender entfernen'; b.classList.remove('confirm'); } } }, 4000); return; }
  calArm = ''; sheetZu(); await loadGroup(); const m = myMember(), c = m && (m.calendars || []).find(x => x.id === id); if (!c) return;
  m.calendars = m.calendars.filter(x => x.id !== id); m.updatedAt = Date.now(); try { localStorage.setItem('fs2.mycals', JSON.stringify(myCals().filter(x => x.key !== c.key))); } catch (e) {}
  renderAll(); const ok = await saveMembers(); toast(ok ? 'Entfernt. Auch der Link ist vom Server gelöscht.' : 'Entfernt. Du bist offline, die anderen sehen es später.');
}

/* ================= Feste Arbeitszeiten ================= */
const TAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], festCache = new Map();
function festOf(m) {
  if (!m.fest) return [];
  const url = entriesOf(m).filter(x => x.type === 'urlaub').map(x => [x.start, x.end]), t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const key = JSON.stringify([m.fest, url, +t0]), c = festCache.get(m.id); if (c && c[0] === key) return c[1];
  const out = [];
  for (let i = -1; i <= 90; i++) {
    const d = new Date(t0); d.setDate(d.getDate() + i); const z = FAbgleich.festZeit(m.fest, isoDay(+d)); if (!z) continue;
    const [a, b] = z.map(x => x.split(':').map(Number)), s = new Date(d), e = new Date(d); s.setHours(a[0], a[1]); e.setHours(b[0], b[1]); if (e <= s) e.setDate(e.getDate() + 1);
    if (!url.some(u => u[0] <= +s && u[1] > +s)) out.push([+s, +e]);
  }
  festCache.set(m.id, [key, out]); return out;
}
function festText(f) {
  const t = Object.keys(f.tage || {}).map(Number).filter(n => n >= 1 && n <= 7).sort(), z = t.length && f.tage[t[0]]; if (!z) return 'Arbeitszeiten';
  const reihe = t.length > 2 && t[t.length - 1] - t[0] === t.length - 1; return (reihe ? TAGE[t[0] - 1] + ' bis ' + TAGE[t[t.length - 1] - 1] : t.map(n => TAGE[n - 1]).join(', ')) + ', ' + z[0] + '–' + z[1];
}
const festChip = (m, mine) => mine ? `<button type="button" class="calchip edit" onclick="openFest()">${ico('week')}<span>${esc(festText(m.fest))}</span><svg class="i chev" aria-hidden="true"><use href="#i-r"/></svg></button>` : `<span class="calchip">${ico('week')}<span>${esc(festText(m.fest))}</span></span>`;
function openFest() {
  if (!werBinIch()) return; const m = myMember(), f = m && m.fest, t = f ? Object.keys(f.tage) : ['1', '2', '3', '4', '5'], z = f && f.tage[t[0]] || ['09:00', '17:00'];
  sheetAuf(`<h2>Feste Arbeitszeiten</h2><p class="lead">Gilt jede Woche. Die Gruppe sieht „Arbeit“ mit diesen Zeiten.</p>
    <div class="f"><label>An diesen Tagen</label><div class="pills" id="festTage">${TAGE.map((n, i) => `<label><input type="checkbox" value="${i + 1}" ${t.includes(String(i + 1)) ? 'checked' : ''}>${n}</label>`).join('')}</div></div>
    <div class="f two"><div><label for="festV">Von</label><input type="time" id="festV" value="${esc(z[0])}"></div><div><label for="festB">Bis</label><input type="time" id="festB" value="${esc(z[1])}"></div></div>
    <div class="f"><label for="festL">An Feiertagen frei</label><select id="festL"><option value="">Nein</option>${Object.entries(FAbgleich.LAENDER).map(([k, n]) => `<option value="${k}" ${(f ? f.land : '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <p class="note">Hast du frei, trag in der „Woche“ Urlaub ein. Steht deine Arbeit schon in deinem Kalender, brauchst du das hier nicht.</p>
    <div class="stack"><button class="btn btn-main" onclick="festSpeichern()">Speichern</button>${f ? '<button class="btn btn-text ent-del" onclick="festSpeichern(true)">Entfernen</button>' : ''}</div>`, 'Feste Arbeitszeiten');
}
async function festSpeichern(weg) {
  const t = [...document.querySelectorAll('#festTage input:checked')].map(i => i.value), v = $('festV').value, b = $('festB').value, land = $('festL').value;
  if (!weg && (!t.length || !v || !b || v === b)) { toast('Wähl Tage und Zeiten aus'); return; }
  sheetZu(); await loadGroup(); let m = myMember(); if (!m) { if (weg) return; m = { id: uuid(), name: myName(), color: colorFor(myName()), calendars: [] }; members.push(m); }
  if (weg) delete m.fest; else m.fest = { tage: Object.fromEntries(t.map(x => [x, [v, b]])), land }; m.updatedAt = Date.now();
  renderAll(); const ok = await saveMembers(); toast((weg ? 'Entfernt' : 'Gespeichert') + (ok ? '' : '. Du bist offline, die anderen sehen es später.'));
}

/* ================= Mitteilungen ================= */
function pushTipp() {
  let nein = '1'; try { nein = localStorage.getItem('fs2.pushTipp'); } catch (e) {}
  if (!groupId || nein || pushOn() || (isIOS && !isStandalone) || !pushSupported() || Notification.permission !== 'default' || !myMember()) return '';
  return `<div class="nudge"><b>Nichts verpassen?</b> Du bekommst Bescheid bei neuen Treffen und Umfragen und am Abend vor einem Treffen.<br><button class="btn btn-main btn-sm" onclick="enablePush().then(renderNudge)">Einschalten</button> <button class="btn btn-text btn-sm" onclick="pushNein()">Nein danke</button></div>`;
}
function pushNein() { try { localStorage.setItem('fs2.pushTipp', '1'); } catch (e) {} renderNudge(); toast('Geht später unter „Gruppe“ immer noch.'); }
// Einmal am Tag und nach einem neuen Zugangscode wieder anmelden, sonst kommen irgendwann keine Mitteilungen mehr
async function syncPush() {
  if (!groupId || !pushOn() || !pushSupported() || Notification.permission !== 'granted') return;
  const id = groupId, sig = new Date().toDateString() + fnv(groupCode); try { if (localStorage.getItem('fs2.pushAt.' + id) === sig) return; } catch (e) {}
  try {
    const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes((await (await fetch(API + '/push/key')).text()).trim()) });
    const r = await fetch(API + '/push/' + id, { method: 'PUT', headers: codeHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ member: myId, sub: sub.toJSON() }) }); if (r.ok) localStorage.setItem('fs2.pushAt.' + id, sig);
  } catch (e) {}
}

/* ================= Kosten: wer bezahlt hat, für wen, und wer wem was gibt =================
   Ausgabe {who, what, amount, fuer:[namen]} · Ausgleich {zahlung:1, who, an, amount}. Gerechnet wird in ganzen Cent. */
const cent = x => Math.round((+x || 0) * 100), euro = c => (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
let expNicht = new Set(), expEdit = null, expWeg = null;
function leute() { const o = new Map(); for (const n of members.map(m => m.name).concat(expenses.flatMap(e => [e.who, e.an, ...(e.fuer || [])]))) if (n && !o.has(String(n).toLowerCase())) o.set(String(n).toLowerCase(), String(n)); return [...o.values()]; }
const wieIn = n => leute().find(x => x.toLowerCase() === n.toLowerCase()) || n;
function bilanz() {
  // Ausgaben von früher kennen kein „für wen“: Dort galt, wer etwas ausgelegt hatte
  const alt = [...new Set(expenses.filter(e => !e.zahlung && !(e.fuer && e.fuer.length)).map(e => e.who))], b = {}, plus = (n, c) => { b[n] = (b[n] || 0) + c; };
  for (const e of expenses) {
    const c = cent(e.amount); if (e.zahlung) { plus(e.who, c); plus(e.an, -c); continue; }
    const f = e.fuer && e.fuer.length ? e.fuer : alt, n = f.length, teil = Math.floor(c / n), rest = c - teil * n, ab = parseInt(fnv(e.id), 36) % n; // übrige Cent reihum
    plus(e.who, c); f.forEach((p, i) => plus(p, -teil - ((i - ab + n) % n < rest ? 1 : 0)));
  }
  return b;
}
function ausgleich(b) {
  const g = Object.entries(b).filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]), s = Object.entries(b).filter(x => x[1] < 0).sort((x, y) => x[1] - y[1]), tx = []; let i = 0, j = 0;
  while (i < s.length && j < g.length) { const c = Math.min(-s[i][1], g[j][1]); tx.push([s[i][0], g[j][0], c]); s[i][1] += c; g[j][1] -= c; if (!s[i][1]) i++; if (!g[j][1]) j++; }
  return tx;
}
function expPills() { const l = leute(); $('expFuerSect').style.display = l.length > 1 ? '' : 'none'; $('expFuer').innerHTML = l.map((n, i) => `<label><input type="checkbox" data-i="${i}" ${expNicht.has(n) ? '' : 'checked'} onchange="expHaken(${i},this.checked)">${esc(n)}</label>`).join(''); }
function expHaken(i, an) { const n = leute()[i]; if (an) expNicht.delete(n); else expNicht.add(n); }
function expAbbruch() { expEdit = null; expNicht = new Set(); ['expWhat', 'expAmount'].forEach(i => { $(i).value = ''; }); $('expWho').value = myName(); $('expBtn').textContent = 'Eintragen'; $('expStop').style.display = 'none'; expPills(); }
async function addExpense() {
  const who = $('expWho').value.trim(), what = $('expWhat').value.trim(), amt = parseFloat(($('expAmount').value || '').replace(',', '.'));
  if (!who || !(amt > 0)) { toast('Name und Betrag eintragen'); return; }
  const fuer = leute().filter(n => !expNicht.has(n)), edit = expEdit; await loadGroup();
  const w = wieIn(who); if (!leute().includes(w) && !edit) fuer.push(w);
  if (!fuer.length) { toast('Wähl aus, für wen das war'); return; }
  const rec = { who: w, what: what || 'Ausgabe', amount: Math.round(amt * 100) / 100, fuer }, x = edit && expenses.find(e => e.id === edit);
  if (x) Object.assign(x, rec); else expenses.push({ id: uuid(), ...rec, at: Date.now() });
  expAbbruch(); renderExpenses(); const ok = await saveExpenses(); toast((x ? 'Geändert' : 'Eingetragen') + (ok ? '' : '. Du bist offline, die anderen sehen es später.'));
}
function editExpense(id) {
  const e = expenses.find(x => x.id === id); if (!e || e.zahlung) return; expEdit = id; expNicht = new Set(e.fuer && e.fuer.length ? leute().filter(n => !e.fuer.includes(n)) : []);
  $('expWho').value = e.who; $('expWhat').value = e.what; $('expAmount').value = e.amount; $('expBtn').textContent = 'Änderung speichern'; $('expStop').style.display = ''; expPills(); window.scrollTo({ top: 0, behavior: ruhig() ? 'auto' : 'smooth' });
}
async function removeExpense(id) {
  if (expWeg !== id) { expWeg = id; renderExpenses(); setTimeout(() => { if (expWeg === id) { expWeg = null; renderExpenses(); } }, 4000); return; }
  expWeg = null; await loadGroup(); expenses = expenses.filter(x => x.id !== id); if (expEdit === id) expAbbruch(); renderExpenses(); await saveExpenses();
}
async function beglichen(i) {
  const t = ausgleich(bilanz())[i]; if (!t) return; await loadGroup();
  expenses.push({ id: uuid(), zahlung: 1, who: t[0], an: t[1], what: 'Ausgleich', amount: t[2] / 100, at: Date.now() }); renderExpenses(); const ok = await saveExpenses(); toast(`${t[0]} und ${t[1]} sind quitt` + (ok ? '' : '. Du bist offline.'));
}
function renderExpenses() {
  const el = $('expList'), box = $('settleBox'); if (!el) return; $('names').innerHTML = leute().map(n => `<option value="${esc(n)}">`).join('');
  if (!$('expWho').value && document.activeElement !== $('expWho')) $('expWho').value = myName(); expPills();
  if (!expenses.length) { el.innerHTML = '<li>' + sagt('blu', 'Trag ein, wer was bezahlt hat. Ich rechne aus, wer wem was schuldet.') + '</li>'; box.innerHTML = ''; return; }
  const l = leute().length; el.innerHTML = expenses.slice().sort((a, b) => (b.at || 0) - (a.at || 0)).map(e => {
    const sub = e.zahlung ? 'Ausgleich' : `${esc(e.who)}${e.fuer && e.fuer.length ? ', für ' + (e.fuer.length === l ? 'alle' : e.fuer.map(esc).join(', ')) : ''}`, main = `<b>${e.zahlung ? `${esc(e.who)} an ${esc(e.an)}` : esc(e.what)}</b><span>${sub}</span>`;
    return `<li class="exp">${e.zahlung ? `<div class="grow">${main}</div>` : `<button class="ed grow" aria-label="${esc(e.what)} bearbeiten" onclick="editExpense('${e.id}')">${main}</button>`}<span class="amt">${euro(cent(e.amount))}</span>
      ${expWeg === e.id ? `<button class="x confirm" onclick="removeExpense('${e.id}')">Löschen?</button>` : `<button class="x" aria-label="Löschen" onclick="removeExpense('${e.id}')">${ico('x')}</button>`}</li>`; }).join('');
  const b = bilanz(), tx = ausgleich(Object.fromEntries(Object.entries(b))), sum = expenses.filter(e => !e.zahlung).reduce((a, e) => a + cent(e.amount), 0);
  if (Object.keys(b).length < 2) { box.innerHTML = '<p class="note">Sobald noch jemand dabei ist, steht hier, wer wem was schuldet.</p>'; return; }
  box.innerHTML = `<div class="settle sec"><h2>${tx.length ? 'So seid ihr quitt' : 'Ihr seid quitt'}</h2><p class="lead">Zusammen ausgelegt: ${euro(sum)}. Die App rechnet nur, bezahlt wird außerhalb.</p>
    ${tx.map((t, i) => `<div class="row"><span><b>${esc(t[0])}</b> gibt <b>${esc(t[1])}</b></span><span class="amt">${euro(t[2])}</span><button class="btn btn-soft btn-sm" aria-label="${esc(t[0])} hat ${esc(t[1])} bezahlt" onclick="beglichen(${i})">Bezahlt</button></div>`).join('')}</div>`;
}

/* ================= Schnelleingabe ================= */
function satzGelesen() {
  const v = $('entSatz').value, info = $('entSatzInfo'); if (!v.trim()) { info.textContent = ''; return; }
  const o = lies(v), ruf = o.type === 'ruf'; entPick(ruf ? 'arbeit' : o.type);
  if (o.title || ruf) $('entTitle').value = (o.title || 'Rufdienst').slice(0, 60);
  $('entAllDay').checked = !!o.ad || (!o.f && ENT_DEF[ruf ? 'arbeit' : o.type][0]); if (o.d) { $('entDate').value = o.d; $('entDateTo').value = o.d2 || o.d; } if (o.f) { $('entFrom').value = o.f; $('entTo').value = o.t; }
  if (o.who) { const x = [...$('entWho').options].findIndex(q => q.textContent.toLowerCase() === o.who); if (x >= 0) $('entWho').selectedIndex = x; }
  entAllDayUi(); const d = new Date($('entDate').value + 'T00:00'), ad = $('entAllDay').checked;
  info.textContent = `${o.d ? '' : 'Ohne Tag: '}${fmtDayLong(d)}${o.d2 ? ' bis ' + fmtDayLong(new Date(o.d2 + 'T00:00')) : ''}${ad ? ', ganztägig' : ', ' + $('entFrom').value + ' bis ' + $('entTo').value + ' Uhr'}${o.rep ? '. Wiederholungen gehen hier nicht, es wird nur dieser Tag eingetragen' : ''}`;
}
const pad = n => String(n).padStart(2, '0');
// Aus der Couple-App: „Fr 19 Uhr Zahnarzt“, „12.3. bis 15.3. Urlaub“ → was sich herauslesen lässt
function lies(text, jetzt){
  let t = ' ' + String(text || '').replace(/\s+/g, ' ') + ' '; const o = {}, now = new Date(jetzt || Date.now()), heute = new Date(now); heute.setHours(0, 0, 0, 0);
  const nimm = (re, f) => { const m = t.match(re); if(!m) return false; if(f(m) === false) return false; t = t.replace(m[0], ' '); return true; };
  const WT = ['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa'], W = '(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag)', MON = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
  const wt = s => { s = s.toLowerCase(); return s.startsWith('sonna') ? 6 : WT.indexOf(s.slice(0, 2)); }, naechster = (n, extra) => { const d = new Date(heute); d.setDate(d.getDate() + ((n - d.getDay() + 7) % 7) + (extra || 0)); return d; };
  const tagM = (d, m, y) => { const j = y ? (+y < 100 ? 2000 + +y : +y) : heute.getFullYear(), x = new Date(j, m, d); if(x.getMonth() !== m || x.getDate() !== +d) return null; if(!y && x < heute) x.setFullYear(j + 1); return x; }; let d = null, d2 = null;
  // Wiederholung
  if(nimm(new RegExp('\\s(?:jeden|jede)\\s+(?:zweiten|2\\.)\\s+' + W + '(?=\\s)', 'i'), m => { d = naechster(wt(m[1])); o.rep = 'w2'; }) || nimm(new RegExp('\\s(?:jeden|immer)\\s+' + W + '(?=\\s)', 'i'), m => { d = naechster(wt(m[1])); o.rep = 'w1'; }) || nimm(new RegExp('\\s' + W + 's(?=\\s)', 'i'), m => { d = naechster(wt(m[1])); o.rep = 'w1'; })
    || nimm(/\s(?:alle (?:zwei|2) wochen|jede zweite woche)(?=\s)/i, () => { o.rep = 'w2'; }) || nimm(/\s(?:jede woche|wöchentlich)(?=\s)/i, () => { o.rep = 'w1'; }) || nimm(/\s(?:jeden monat|monatlich)(?=\s)/i, () => { o.rep = 'm1'; }) || nimm(/\s(?:jedes jahr|jährlich)(?=\s)/i, () => { o.rep = 'y1'; })) o.r = 1;
  // Zeitraum in Tagen, dann einzelnes Datum
  const DAT = '(\\d{1,2})\\.\\s?(\\d{1,2})\\.(\\d{4}|\\d{2}(?!\\d|[:.]|\\s?uhr))?';
  nimm(new RegExp('\\s(?:vom |von )?(\\d{1,2})\\.(?:\\s?(\\d{1,2})\\.)?(\\d{4}|\\d{2}(?!\\d|[:.]))?\\s?(?:-|–|bis)\\s?(?:zum )?' + DAT + '(?=[\\s,])', 'i'), m => { const b = tagM(m[4], m[5] - 1, m[6]); if(!b) return false; const a = new Date(b.getFullYear(), (m[2] || m[5]) - 1, +m[1]); if(a > b) a.setFullYear(a.getFullYear() - 1); d = a; d2 = b; })
    || nimm(new RegExp('\\s(?:am |den )?' + DAT + '(?=[\\s,])', 'i'), m => { const x = tagM(m[1], m[2] - 1, m[3]); if(!x) return false; d = x; })
    || nimm(/\s(?:am |den )?(\d{1,2})\.\s?(jan|feb|mär|mar|apr|mai|jun|jul|aug|sep|okt|nov|dez)[a-zä]*\.?\s?(\d{4})?(?=[\s,])/i, m => { const k = m[2].toLowerCase().replace('mar', 'mär'), x = tagM(m[1], MON.indexOf(k), m[3]); if(!x) return false; d = x; })
    || nimm(/\s(übermorgen|morgen|heute)(?: (früh|vormittag|mittag|nachmittag|abend))?(?=[\s,])/i, m => { d = new Date(heute); d.setDate(d.getDate() + { heute: 0, morgen: 1, übermorgen: 2 }[m[1].toLowerCase()]); if(m[2]) t += m[2] + 's '; })
    || nimm(new RegExp('\\s(?:am |diesen )?(nächsten |nächste |kommenden )?' + W + '(abend|nachmittag|morgen|vormittag)?(?=[\\s,])', 'i'), m => { d = naechster(wt(m[2])); if(+d === +heute && m[1]) d.setDate(d.getDate() + 7); if(m[3]) t += m[3] + 's '; })
    || nimm(/\s(?:am )?(Mo|Di|Mi|Do|Fr|Sa|So|mo|di|mi|do|fr|sa)\.?(?=[\s,]+(?:\d|um |ab |abends|$|[A-ZÄÖÜ]))/, m => { d = naechster(wt(m[1])); });
  // Uhrzeit
  const Z = (h, m) => +h < 24 && +(m || 0) < 60 ? pad(+h) + ':' + pad(+(m || 0)) : null;
  nimm(/\s(?:von |um |ab )?(\d{1,2})(?:[:.](\d{2}))?(?: ?uhr)? ?(?:-|–|bis) ?(\d{1,2})(?:[:.](\d{2}))?(?: ?uhr)?(?=[\s,])/i, m => { const a = Z(m[1], m[2]), b = Z(m[3], m[4]); if(!a || !b || !(m[2] || m[4] || /uhr|von |um /i.test(m[0]))) return false; o.f = a; o.t = b; })
    || nimm(/\s(?:um |ab )?(\d{1,2})(?:[:.](\d{2}))? ?uhr(?: (\d{2}))?(?=[\s,])/i, m => { const a = Z(m[1], m[2] || m[3]); if(!a) return false; o.f = a; }) || nimm(/\s(?:um |ab )?(\d{1,2}):(\d{2})(?=[\s,])/i, m => { const a = Z(m[1], m[2]); if(!a) return false; o.f = a; }) || nimm(/\s(?:um|ab) (\d{1,2})(?=[\s,])/i, m => { const a = Z(m[1]); if(!a) return false; o.f = a; });
  nimm(/\s(morgens|frühs|vormittags|mittags|nachmittags|abends)(?=[\s,])/i, m => { if(!o.f) o.f = { morgens: '08:00', frühs: '08:00', vormittags: '10:00', mittags: '12:00', nachmittags: '15:00', abends: '19:00' }[m[1].toLowerCase()]; else if(/abends|nachmittags/i.test(m[1]) && +o.f.slice(0, 2) < 12) o.f = pad(+o.f.slice(0, 2) + 12) + o.f.slice(2); });
  if(nimm(/\sganztägig(?=[\s,])/i, () => {}) || d2) o.ad = true;
  // Art und Person
  const lc = t.toLowerCase(); o.type = /urlaub|ferien/.test(lc) ? 'urlaub' : /home ?office/.test(lc) ? 'homeoffice' : /rufdienst|bereitschaft/.test(lc) ? 'ruf' : /(^|\s)(arbeit|arbeiten|dienst|früh|spät|nacht)(dienst|schicht)?(?=[\s,])/.test(lc) ? 'arbeit' : 'termin';
  for(const m of members) if(m.name && nimm(new RegExp('^\\s*' + m.name.replace(/[^\p{L}\p{N}]/gu, '.') + '(?: hat|:)?(?=\\s)', 'iu'), () => { o.who = m.name.toLowerCase(); })) break;
  t = t.replace(/\s(wir beide|wir|ich habe|ich hab|ich)(?=\s)/gi, ' ').replace(/\s+/g, ' ').replace(/^[\s,:–-]+|[\s,:–-]+$/g, '').replace(/^(am|um|von|ab|den) /i, '').replace(/ (am|um|von|ab|bis)$/i, '');
  if(!o.f && !o.ad && ['urlaub', 'homeoffice', 'ruf'].includes(o.type)) o.ad = true;
  if(!d && (o.f || o.ad)){ d = new Date(heute); if(o.f && !o.ad && new Date(heute).setHours(+o.f.slice(0, 2), +o.f.slice(3)) < now) d.setDate(d.getDate() + 1); }
  if(d) o.d = isoDay(d); if(d2) o.d2 = isoDay(d2); if(o.f && !o.t) o.t = pad((+o.f.slice(0, 2) + 1) % 24) + o.f.slice(2); o.title = t ? t.charAt(0).toUpperCase() + t.slice(1, 50) : ''; return o;
}
