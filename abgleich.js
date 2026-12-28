// Gemeinsam für App (als <script>) und Server (als Import): Änderungen berechnen und anwenden, Feiertage, feste Arbeitszeiten.
// Statt ganzer Listen schickt die App nur, was sich geändert hat. So überschreibt niemand, was andere gleichzeitig eintragen.
(() => {
'use strict';
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const gleich = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const mitId = a => Array.isArray(a) && a.every(x => obj(x) && typeof x.id === 'string' && x.id);
const texte = a => Array.isArray(a) && a.every(x => typeof x === 'string');
const BOESE = new Set(['__proto__', 'constructor', 'prototype']);

// Unterschied von a nach b. undefined = gleich.
// {s:[neue oder ganze Einträge], u:{id:unterschied}, d:[gelöschte ids]} · {p:[dazu], m:[weg]} für Textlisten · {o:{feld:unterschied}, x:[felder weg]} · {v:wert}
function unterschied(a, b){
  if(gleich(a, b)) return undefined;
  if(mitId(a) && mitId(b) && (a.length || b.length)){
    const alt = new Map(a.map(x => [x.id, x])), neu = new Set(b.map(x => x.id)), r = { s: [], u: {}, d: [] };
    for(const x of b){ const y = alt.get(x.id); if(!y) r.s.push(x); else { const u = unterschied(y, x); if(u) r.u[x.id] = u; } }
    for(const x of a) if(!neu.has(x.id)) r.d.push(x.id);
    return r.s.length || r.d.length || Object.keys(r.u).length ? r : undefined; // nur andere Reihenfolge
  }
  if(texte(a) && texte(b)) return { p: b.filter(x => !a.includes(x)), m: a.filter(x => !b.includes(x)) };
  if(obj(a) && obj(b)){
    const r = { o: {}, x: Object.keys(a).filter(k => !(k in b)) };
    for(const k of Object.keys(b)){ const u = k in a ? unterschied(a[k], b[k]) : { v: b[k] }; if(u) r.o[k] = u; }
    return r;
  }
  return { v: b };
}
function anwenden(a, u){
  if(!obj(u)) return a;
  if('v' in u) return u.v;
  if(Array.isArray(u.s) && obj(u.u) && Array.isArray(u.d)){
    const weg = new Set(u.d), l = (Array.isArray(a) ? a : []).filter(x => x && !weg.has(x.id)).map(x => Object.prototype.hasOwnProperty.call(u.u, x.id) ? anwenden(x, u.u[x.id]) : x);
    for(const x of u.s) if(obj(x) && x.id){ const i = l.findIndex(y => y.id === x.id); if(i < 0) l.push(x); else l[i] = x; }
    return l;
  }
  if(Array.isArray(u.p) && Array.isArray(u.m)){ const l = (Array.isArray(a) ? a : []).filter(x => !u.m.includes(x)); for(const x of u.p) if(!l.includes(x)) l.push(x); return l; }
  if(obj(u.o) && Array.isArray(u.x)){
    const r = Object.assign({}, obj(a) ? a : {});
    for(const k of u.x) delete r[k];
    for(const k of Object.keys(u.o)) if(!BOESE.has(k)) r[k] = anwenden(r[k], u.o[k]);
    return r;
  }
  return a;
}

/* ---------- Feiertage ohne Netz ---------- */
const LAENDER = { BW:'Baden-Württemberg', BY:'Bayern', BE:'Berlin', BB:'Brandenburg', HB:'Bremen', HH:'Hamburg', HE:'Hessen', MV:'Mecklenburg-Vorpommern', NI:'Niedersachsen', NW:'Nordrhein-Westfalen', RP:'Rheinland-Pfalz', SL:'Saarland', SN:'Sachsen', ST:'Sachsen-Anhalt', SH:'Schleswig-Holstein', TH:'Thüringen' };
const tagIso = d => d.toISOString().slice(0, 10);
const cache = {};
function feiertage(jahr, land){
  const ck = jahr + land; if(cache[ck]) return cache[ck];
  const a = jahr % 19, b = Math.floor(jahr / 100), c = jahr % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), ta = (h + l - 7 * m + 114) % 31 + 1;
  const o = {}, fest = (mm, dd, n) => { o[`${jahr}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`] = n; }, ost = (n, t) => { o[tagIso(new Date(Date.UTC(jahr, mo - 1, ta + n)))] = t; }, in_ = (...x) => x.includes(land);
  fest(1, 1, 'Neujahr'); ost(-2, 'Karfreitag'); ost(1, 'Ostermontag'); fest(5, 1, 'Tag der Arbeit'); ost(39, 'Christi Himmelfahrt'); ost(50, 'Pfingstmontag'); fest(10, 3, 'Tag der Deutschen Einheit'); fest(12, 25, '1. Weihnachtstag'); fest(12, 26, '2. Weihnachtstag');
  if(in_('BW', 'BY', 'ST')) fest(1, 6, 'Heilige Drei Könige');
  if(in_('BE', 'MV')) fest(3, 8, 'Frauentag');
  if(in_('BB')){ ost(0, 'Ostersonntag'); ost(49, 'Pfingstsonntag'); }
  if(in_('BW', 'BY', 'HE', 'NW', 'RP', 'SL')) ost(60, 'Fronleichnam');
  if(in_('SL')) fest(8, 15, 'Mariä Himmelfahrt');
  if(in_('TH')) fest(9, 20, 'Weltkindertag');
  if(in_('BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH')) fest(10, 31, 'Reformationstag');
  if(in_('BW', 'BY', 'NW', 'RP', 'SL')) fest(11, 1, 'Allerheiligen');
  if(in_('SN')){ const n = new Date(Date.UTC(jahr, 10, 22)); n.setUTCDate(22 - (n.getUTCDay() + 4) % 7); o[tagIso(n)] = 'Buß- und Bettag'; }
  return cache[ck] = o;
}
/* Feste Arbeitszeiten: member.fest = {tage:{'1':['08:30','17:30'], …}, land:'NW'|''}, 1 = Montag … 7 = Sonntag.
   Ergibt für ein Datum die Zeiten oder null. Urlaub zieht der Aufrufer ab. */
function festZeit(fest, iso){
  if(!obj(fest) || !obj(fest.tage) || !/^\d{4}-\d\d-\d\d$/.test(iso)) return null;
  const wd = (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7 + 1, z = fest.tage[wd];
  if(!Array.isArray(z) || !/^\d\d:\d\d$/.test(z[0]) || !/^\d\d:\d\d$/.test(z[1])) return null;
  if(fest.land && LAENDER[fest.land] && feiertage(+iso.slice(0, 4), fest.land)[iso]) return null;
  return z;
}
globalThis.FAbgleich = { unterschied, anwenden, feiertage, festZeit, LAENDER };
})();
