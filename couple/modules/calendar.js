/* =====================================================================
   Couple-App – Modul „Kalender“ (order 10)
   Unsere Woche: Dienstpläne & Kalender beider (ICS), eigene Einträge,
   Nacht-Planer, Ruhe nach Nachtdienst, „Wann sehen wir uns?“, Dates.

   Privatsphäre:
   - Kalender-Links (ICS-URLs) liegen NUR im localStorage des Besitzers
     (ca.cal.<coupleId>) und gehen nie verschlüsselt oder im Klartext an den
     Sync-Server. Abgerufen wird clientseitig über CA.proxyUrl(url).
   - Synchronisiert (E2E-verschlüsselt) werden nur die geparsten Blöcke:
     calcache  {memberId: {calId: {label, details, inc, fetchedAt, cv, busy:[[s,e,allDay,title?,cat?,mode?]]}}}
               Titel nur, wenn der Besitzer „Details teilen“ an hat. mode: 'near' = nicht belegt, aber in der Nähe · 'free' = frei
     calcodes  {memberId: {at, map:{KÜRZEL: {l:Bezeichnung, c:Kategorie, m:'busy'|'near'|'free'}}}} – Bedeutung der Dienstplan-Kürzel
     calentries Items {id, memberId:'<id>'|'both'|'', type, title, start, end, allDay, where?, place?, note?, idea?, by, at}
     calprefs  {restUntil:'13:00'|''}
   ===================================================================== */
(function(){
'use strict';

const ICAL_SRC = 'vendor/ical.min.js' /* lokal: kein fremder Code in einer verschlüsselten App */;
const H = 36e5, DAY = 864e5, MIN = 6e4;
const HORIZON_D = 63;          // so weit voraus werden Blöcke gespeichert (deckt 8 Wochen ab)
const WK_MAX = 7;              // Woche 0 … 7 = 8 Wochen
const REFRESH_MS = 30 * MIN;
const MAX_BLOCKS = 700;        // pro Kalender, damit calcache schlank bleibt

const ENTRY = {
  homeoffice: ['🏠', 'Homeoffice'], urlaub: ['🌴', 'Urlaub'], arbeit: ['💼', 'Arbeit'],
  termin: ['📌', 'Termin'], ruf: ['📟', 'Rufdienst'], sonstiges: ['✏️', 'Sonstiges'], date: ['💌', 'Date'], nacht: ['🌙', 'Nacht']
};
const ENT_DEF = { homeoffice: [true], ruf: [true], urlaub: [true], arbeit: [false, '09:00', '17:00'], termin: [false, '18:00', '19:00'], sonstiges: [false, '12:00', '13:00'] };
const BUSY_TYPES = ['arbeit', 'urlaub', 'termin'];
const CAT = {
  frueh: ['🌅', 'Früh'], spaet: ['🌇', 'Spät'], nacht: ['🌙', 'Nacht'], ruf: ['📟', 'Rufdienst'],
  arbeit: ['💼', 'Arbeit'], ho: ['🏠', 'Homeoffice'], urlaub: ['🌴', 'Urlaub'], termin: ['📌', 'Termin'], frei: ['', 'Frei'], neutral: ['', 'Belegt']
};

/* ---------------- CSS ---------------- */
const css = document.createElement('style');
css.textContent = `
.cal-hero{padding:20px 18px 16px}
.cal-hk{font-size:12.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--accent-ink);display:flex;align-items:center;gap:6px}
.cal-hh{font-family:var(--font-serif);font-size:26px;font-weight:600;line-height:1.15;letter-spacing:-.015em;margin-top:6px;overflow-wrap:anywhere}
.cal-hh em{font-style:italic;color:var(--accent)}
.cal-hs{margin-top:4px;font-size:15px;color:color-mix(in srgb,var(--ink) 75%,transparent);font-weight:550}
.cal-hacts{margin-top:14px;display:flex;gap:8px;flex-wrap:wrap}
.cal-glass{background:color-mix(in srgb,var(--card) 62%,transparent);border-radius:var(--r-md);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.cal-hnight{display:flex;align-items:center;gap:10px;width:100%;margin-top:14px;padding:11px 14px;border:0;text-align:left;font-size:15px;color:var(--ink)}
.cal-hnight .grow{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cal-hnight .i{color:var(--accent);width:18px;height:18px}
.cal-nudge{margin-top:12px;padding:12px 14px;font-size:14.5px}
.cal-nudge .btn{margin-top:10px}
.cal-stat{display:flex;align-items:center;gap:10px;margin-top:12px;padding:10px 14px;font-size:14.5px}
.cal-dots{display:flex;gap:5px;margin-left:auto;flex:none}
.cal-dots i{width:10px;height:10px;border-radius:50%;background:color-mix(in srgb,var(--ink) 14%,transparent);display:block}
.cal-dots i.on{background:var(--accent-2)}
.cal-dots i.dt{background:none;width:auto;height:auto;font-style:normal;font-size:10px;line-height:10px}
.cal-dots i.past{opacity:.35}
.cal-ppl{margin-top:12px;display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
.cal-p{display:flex;align-items:center;gap:11px;padding:10px 12px}
.cal-p p{min-width:0;font-size:14.5px;line-height:1.3}
.cal-p small{display:block;color:var(--muted);font-size:13px;margin-top:1px}
.cal-st{font-weight:700}
.cal-st.frei{color:var(--ok)}
.cal-av{width:36px;height:36px;border-radius:50%;flex:none;overflow:hidden;display:flex;align-items:flex-end;justify-content:center;background:color-mix(in srgb,var(--cal-mc,var(--mo)) 26%,var(--card))}
.cal-av .mascot{width:28px;margin-bottom:-6px}
.cal-av.sm{width:30px;height:30px}.cal-av.sm .mascot{width:23px;margin-bottom:-5px}
.cal-wkhead{display:flex;align-items:center;gap:8px;margin:26px 2px 10px}
.cal-wkhead .grow h3{font-family:var(--font-serif);font-size:21px;font-weight:600;line-height:1.15}
.cal-wkhead .grow span{font-size:13.5px;color:var(--muted)}
.cal-legend{display:flex;flex-wrap:wrap;gap:6px;margin:0 2px 12px}
.cal-legend span{font-size:12.5px;font-weight:650;padding:3px 9px 3px 8px;border-radius:var(--r-pill);background:color-mix(in srgb,var(--d) 20%,var(--card));color:var(--ink);display:inline-flex;align-items:center;gap:5px}
.cal-legend span::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--d)}
.cal-c-frueh{--d:#ffa66b}.cal-c-spaet{--d:#b08ef0}.cal-c-nacht{--d:#6b7fe0}.cal-c-ruf{--d:#efa52f}
.cal-c-arbeit{--d:#78a6ea}.cal-c-ho{--d:#4fc392}.cal-c-urlaub{--d:#f2c443}.cal-c-termin{--d:var(--rose)}.cal-c-neutral{--d:var(--faint)}
.cal-c-ruhe{--d:var(--lilac)}.cal-c-frei{--d:var(--ok)}
.cal-near{display:block;margin-top:2px;font-size:13px;opacity:.85}
.cal-code{display:flex;align-items:center;gap:10px;width:100%;padding:11px 2px;border:0;border-top:1px solid var(--line);background:none;color:var(--ink);text-align:left;font:inherit}
.cal-code b{overflow-wrap:anywhere}.cal-code small{display:block;color:var(--muted);font-size:13.5px}
.cal-code .new{color:var(--accent-ink);font-weight:700}
.card.cal-day{padding:14px 14px 12px}
.card.cal-day+.card.cal-day{margin-top:10px}
.cal-day.today{border:1.5px solid color-mix(in srgb,var(--accent) 45%,transparent);background:var(--grad-soft);box-shadow:var(--shadow-2)}
.cal-day.we .cal-date{background:var(--blush)}
.cal-dh{display:flex;align-items:center;gap:11px}
.cal-date{width:44px;height:48px;border-radius:14px;background:var(--soft);display:flex;flex-direction:column;align-items:center;justify-content:center;flex:none;line-height:1}
.cal-date small{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.cal-date b{font-family:var(--font-serif);font-size:21px;margin-top:2px}
.cal-day.today .cal-date{background:var(--grad-accent);color:var(--on-accent)}
.cal-day.today .cal-date small{color:inherit;opacity:.85}
.cal-dt{flex:1;min-width:0}
.cal-dt b{display:block;font-size:16px}
.cal-dt span{display:block;font-size:13.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cal-dates{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;margin-top:10px}
.cal-dpill{display:flex;align-items:center;gap:9px;width:100%;min-height:44px;padding:8px 12px;border:0;border-radius:14px;text-align:left;
  background:var(--grad-accent);color:var(--on-accent);box-shadow:0 6px 16px -8px color-mix(in srgb,var(--accent) 80%,transparent);font-size:14.5px}
.cal-dpill .grow{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cal-dpill b{font-variant-numeric:tabular-nums}
.cal-dpill .hz{font-size:17px;animation:beat 1.8s infinite;flex:none}
.cal-lanes{display:grid;grid-template-columns:minmax(0,1fr);gap:9px;margin-top:11px}
.cal-lane{display:flex;gap:10px;align-items:flex-start;min-width:0}
.cal-lane>.grow{padding-top:1px}
.cal-nm{font-size:12.5px;font-weight:700;color:var(--muted);margin-bottom:3px}
.cal-items{display:flex;flex-wrap:wrap;gap:5px;min-width:0}
.cal-none{font-size:13.5px;color:var(--faint);padding:3px 0}
.cal-pill{display:inline-flex;align-items:center;gap:6px;max-width:100%;min-width:0;min-height:30px;padding:4px 10px 4px 9px;border-radius:10px;border:0;
  background:color-mix(in srgb,var(--d) 22%,var(--card));color:var(--ink);box-shadow:inset 3px 0 0 var(--d);font-size:13.5px;font-weight:600;line-height:1.2;text-align:left}
button.cal-pill{min-height:34px}
button.cal-pill:active{transform:scale(.97)}
.cal-pill .pe{font-size:12.5px;line-height:1;flex:none}
.cal-pill .pt{font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;flex:none}
.cal-pill .pn{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.cal-pill .pt+.pn::before{content:"·";margin-right:6px;opacity:.5}
.cal-pill.ad{border-radius:var(--r-pill);box-shadow:none;min-height:26px;padding:3px 10px}
.cal-pill.ruhe{box-shadow:none;border:1.5px dashed var(--d);background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--d) 22%,transparent) 0 5px,transparent 5px 10px),var(--card)}
.cal-foot{display:flex;flex-wrap:wrap;gap:6px;margin-top:11px;padding-top:10px;border-top:1px dashed var(--line-2)}
.cal-nrow{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 12px;border-radius:var(--r-pill);border:1.5px solid var(--line-2);background:var(--card-2);font-size:13.5px;font-weight:600;color:var(--ink);max-width:100%}
.cal-nrow.open{border-style:dashed;color:var(--muted)}
.cal-nrow span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.cal-free{display:flex;align-items:center;gap:8px;flex-wrap:wrap;width:100%;margin-top:10px;padding:9px 10px 9px 12px;border-radius:14px;background:var(--accent-soft);color:var(--accent-ink);font-size:14px}
.cal-free>span{flex:1;min-width:150px}
.cal-free .btn{min-height:34px;padding:0 13px;font-size:14px}
.cal-srcs .row-ico{font-size:18px}
.cal-srcs .row-sub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cal-srcs .row-sub.err{color:var(--danger);white-space:normal}
.cal-who{font-size:13px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;margin:16px 4px 8px;display:flex;align-items:center;gap:8px}
.cal-who:first-child{margin-top:0}
.cal-help{margin-top:14px;border-radius:var(--r-md);background:var(--card-2);border:1px solid var(--line);padding:2px 14px}
.cal-help summary{cursor:pointer;font-weight:650;padding:12px 0;list-style:none;display:flex;align-items:center;gap:8px;color:var(--accent-ink)}
.cal-help summary::-webkit-details-marker{display:none}
.cal-help summary::after{content:"›";margin-left:auto;font-size:20px;line-height:1;transition:transform .2s}
.cal-help[open] summary::after{transform:rotate(90deg)}
.cal-help dl{margin:0 0 12px;font-size:14.5px}
.cal-help dt{font-weight:700;margin-top:10px}
.cal-help dd{margin:2px 0 0;color:var(--muted)}
.cal-tog{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:var(--r-md);background:var(--card-2);border:1.5px solid var(--line-2)}
.cal-tog+.cal-tog{margin-top:8px}
.cal-tog .grow b{display:block;font-size:15.5px}
.cal-tog .grow small{display:block;font-size:13px;color:var(--muted);line-height:1.35;margin-top:2px}
.cal-types{display:flex;flex-wrap:wrap;gap:7px}
.cal-types .chip{padding:0 12px}
.cal-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
.cal-two{margin-top:14px}
.cal-sheet .cal-two .field,.cal-two .field+.field{margin-top:0}
.cal-sheet .field{margin-top:14px}
.cal-sheet .btn-row{margin-top:20px}
.cal-nopts{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.cal-nopts button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:92px;padding:10px 6px;border-radius:var(--r-md);border:1.5px solid var(--line-2);background:var(--card-2);font-weight:650;font-size:14.5px;color:var(--ink);transition:all .15s}
.cal-nopts button .e{font-size:26px;line-height:1}
.cal-nopts button[aria-pressed=true]{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-ink);transform:scale(1.02)}
.cal-nopts .cal-av{width:40px;height:40px}.cal-nopts .cal-av .mascot{width:31px}
.cal-ideas{display:flex;gap:7px;overflow-x:auto;padding:2px 2px 6px;margin:0 -2px;scrollbar-width:none}
.cal-ideas::-webkit-scrollbar{display:none}
.cal-ideas .chip{flex:none;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cal-hc{display:flex;align-items:center;gap:14px}
.cal-hc .cal-cd{min-width:62px;height:62px;border-radius:20px;background:var(--grad-accent);color:var(--on-accent);display:flex;flex-direction:column;align-items:center;justify-content:center;flex:none;padding:0 6px}
.cal-hc .cal-cd b{font-family:var(--font-serif);font-size:24px;line-height:1}
.cal-hc .cal-cd span{font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:.05em}
.cal-hc .cal-cd.soft{background:var(--accent-soft);color:var(--accent-ink);font-size:26px}
.cal-hc p{font-size:14.5px}
.cal-hc .grow>b{display:block;font-family:var(--font-serif);font-size:18px;font-weight:600;line-height:1.25}
.cal-hc-date{margin-top:12px;padding-top:12px;border-top:1px solid var(--line);display:flex;align-items:center;gap:10px;font-size:14.5px}
.cal-hc-date .grow{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cal-hc-date .badge{flex:none}
.cal-empty .mascot{width:84px}
.cal-tog-flat{padding:0;border:0;background:none}
.cal-rest{display:flex;align-items:center;gap:10px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)}
.cal-rest .input{width:auto;min-height:42px;padding:8px 12px}
@media (max-width:360px){
  .cal-hh{font-size:23px}
  .cal-dots{display:none}
  .card.cal-day{padding:12px 11px 10px}
  .cal-av{width:30px;height:30px}.cal-av .mascot{width:23px;margin-bottom:-5px}
  .cal-nopts button{min-height:84px}
}`;
document.head.appendChild(css);

/* ---------------- Helfer ---------------- */
const esc = s => CA.esc(s);
const pad = n => String(n).padStart(2, '0');
const hm = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const isoDay = ms => CA.fmt.iso(ms);
const dayAt = (i, h) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); if(h != null) d.setHours(h, 0, 0, 0); return d; };
const wdShort = d => new Date(d).toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
const wdLong = d => new Date(d).toLocaleDateString('de-DE', { weekday: 'long' });
const dayLong = d => CA.fmt.dateLong(d);
function tagName(d){ const k = CA.fmt.daysBetween(CA.fmt.today(), d); return k === 0 ? 'Heute' : k === 1 ? 'Morgen' : ''; }
function untilTxt(e){ const n = tagName(new Date(e)); return (n === 'Heute' ? '' : n === 'Morgen' ? 'morgen ' : wdShort(e) + ' ') + hm(e); }
function whenTxt(s){ const n = tagName(new Date(s)); return (n || wdShort(s) + ' ' + new Date(s).getDate() + '.') + ' ' + hm(s); }
const ceilQ = ms => Math.ceil(ms / 9e5) * 9e5;
const nm = m => CA.firstName(m);
const av = (m, sm) => m ? `<span class="cal-av${sm ? ' sm' : ''}" style="--cal-mc:${esc(m.color || 'var(--mo)')}">${CA.memberMascot(m)}</span>` : '';
const sheetIsOpen = () => { const w = document.getElementById('sheetWrap'); return !!(w && w.classList.contains('open')); };
const people = () => { const m = CA.me, p = CA.partner; return [m, p].filter(Boolean); };
const prefs = () => Object.assign({ restUntil: '13:00' }, CA.state.calprefs || {});

/* ---------------- Lokaler Speicher (nur dieses Gerät) ---------------- */
// ca.cal.<coupleId> = {src:[{id,url,label,details,inc,at,fetchedAt?,err?}], full:{calId: busy mit Titeln}, removed:[calId]}
const locKey = () => 'ca.cal.' + (CA.coupleId || 'x');
function loc(){
  let v = null; try{ v = JSON.parse(localStorage.getItem(locKey()) || 'null'); }catch(e){}
  v = v && typeof v === 'object' ? v : {};
  return { src: Array.isArray(v.src) ? v.src : [], full: v.full && typeof v.full === 'object' ? v.full : {}, removed: Array.isArray(v.removed) ? v.removed : [] };
}
function setLoc(v){ try{ localStorage.setItem(locKey(), JSON.stringify(v)); }catch(e){ CA.toast('Dein Handy-Speicher ist voll'); } memo = null; }

/* ---------------- Memo (pro Render) ---------------- */
let memo = null;
const M = (k, f) => { if(!memo) memo = new Map(); if(!memo.has(k)) memo.set(k, f()); return memo.get(k); };

/* ---------------- Dienstplan-Kürzel ----------------
   Roh-Titel bleiben lokal; die Bedeutung wird beim Anzeigen und beim Teilen angewendet.
   Reihenfolge: ganzer Titel → einzelnes Wort daraus → eindeutige Voreinstellungen. */
const MODES = { busy: 'Belegt', near: 'Frei, aber in der Nähe', free: 'Frei' };
const normRaw = t => String(t || '').replace(/\(?\d{1,2}[:.]\d{2}(\s*(-|–|bis)\s*\d{1,2}[:.]\d{2})?\)?(\s*uhr)?/gi, ' ').replace(/\s+/g, ' ').replace(/^[\s:,;–-]+|[\s:,;–-]+$/g, '').slice(0, 40);
const normCode = t => normRaw(t).toUpperCase();
const isShort = c => /^[A-ZÄÖÜ0-9]{1,5}([ .\/+-][A-ZÄÖÜ0-9]{1,3})?$/.test(c);
const myCodes = () => { const c = CA.me && (CA.state.calcodes || {})[CA.me.id]; return c && c.map && typeof c.map === 'object' ? c : { at: 0, map: {} }; };
function preset(c){
  if(/RUFDIENST|RUFBEREITSCHAFT/.test(c) || c.split(/[^A-ZÄÖÜ0-9]+/).includes('RD')) return { l: /^RD$/.test(c) || !/RUF/.test(c) ? 'Rufdienst' : '', c: 'ruf', m: 'near' };
  if(/^(DIENST)?FREI(ER TAG)?$/.test(c)) return { l: 'Frei', c: 'frei', m: 'free' };
  return null;
}
function meaning(title, map){
  const c = normCode(title); if(!c) return null;
  if(map[c]) return map[c];
  const w = c.split(/[^A-ZÄÖÜ0-9]+/).find(x => x && isShort(x) && map[x]);
  return w ? map[w] : preset(c);
}
// Roh-Blöcke → Blöcke mit Bedeutung
function apply(busy){
  const map = myCodes().map;
  return busy.map(b => { const k = meaning(b[3], map); return k ? [b[0], b[1], b[2], k.l || b[3], k.c, k.m === 'busy' ? '' : k.m] : b; });
}

/* ---------------- Kalender eines Mitglieds ---------------- */
function calsOf(m){
  if(!m) return [];
  return M('cals:' + m.id, () => {
    const cc = (CA.state.calcache || {})[m.id] || {};
    let out = Object.keys(cc).map(id => Object.assign({ id }, cc[id]));
    if(CA.me && m.id === CA.me.id){
      const L = loc();
      L.src.forEach(s => {
        const f = L.full[s.id]; if(!f) return;
        const v = { id: s.id, label: s.label, details: s.details, inc: s.inc, fetchedAt: s.fetchedAt, busy: apply(f), local: true };
        const i = out.findIndex(o => o.id === s.id); if(i >= 0) out[i] = v; else out.push(v);
      });
      out = out.filter(o => !L.removed.includes(o.id));
    }
    return out;
  });
}
const allEntries = () => M('entries', () => CA.items('calentries'));
const entriesOf = m => allEntries().filter(x => x.type !== 'nacht' && x.type !== 'date' && (x.memberId === m.id || x.memberId === 'both'));
const datesIn = (a, b) => allEntries().filter(x => x.type === 'date' && x.end > a && x.start < b).sort((p, q) => p.start - q.start);
const eveDate = d => { const ws = new Date(d).setHours(17, 0, 0, 0), we = new Date(d).setHours(23, 0, 0, 0); return datesIn(ws, we)[0]; };
const nightId = ms => 'n' + isoDay(ms).replace(/-/g, '');
const nightOf = ms => allEntries().find(x => x.type === 'nacht' && x.id === nightId(ms)) || allEntries().find(x => x.type === 'nacht' && isoDay(x.start) === isoDay(ms));

function catOf(title, type){
  if(type === 'homeoffice') return 'ho';
  if(type === 'urlaub') return 'urlaub';
  if(type === 'ruf') return 'ruf';
  const t = (title || '').toLowerCase();
  if(/ruf|bereitschaft/.test(t)) return 'ruf';
  if(/nacht/.test(t)) return 'nacht';
  if(/früh|frueh/.test(t)) return 'frueh';
  if(/spät|spaet/.test(t)) return 'spaet';
  if(/urlaub|ferien/.test(t)) return 'urlaub';
  if(/home ?office|mobiles arbeiten/.test(t)) return 'ho';
  if(/dienst|schicht|arbeit/.test(t) || type === 'arbeit') return 'arbeit';
  if(type === 'termin') return 'termin';
  return 'neutral';
}
/* Ruhe nach Nachtdienst: endet ein „Nacht…“-Block zwischen 4 und 11 Uhr, schläft die Person bis restUntil */
function restOf(m){
  return M('rest:' + m.id, () => {
    const ru = prefs().restUntil; if(!/^\d{1,2}:\d{2}$/.test(ru || '')) return [];
    const [rh, rm] = ru.split(':').map(Number), out = [];
    const chk = (e, t, c) => { if(c ? c !== 'nacht' : !/nacht/i.test(t || '')) return; const d = new Date(e), mi = d.getHours() * 60 + d.getMinutes(); if(mi < 240 || mi > 660) return;
      const r = new Date(d); r.setHours(rh, rm, 0, 0); if(r.getTime() > e && !out.some(o => o[0] === e)) out.push([e, r.getTime()]); };
    calsOf(m).forEach(c => (c.busy || []).forEach(([s, e, ad, t, k, md]) => { if(!ad && !md) chk(e, t, k); }));
    entriesOf(m).forEach(x => { if(!x.allDay && x.type !== 'urlaub' && x.type !== 'homeoffice') chk(x.end, x.title); });
    return out;
  });
}
function dayItems(m, a, b){
  const out = [];
  calsOf(m).forEach(c => (c.busy || []).forEach(bl => { const [s, e, ad, t, k, md] = bl; if(e <= a || s >= b) return;
    out.push({ s, e, ad: !!ad, title: t || (md === 'near' ? 'in der Nähe' : md === 'free' ? 'Frei' : ''), cat: CAT[k] ? k : catOf(t), near: md === 'near', free: md === 'free' }); }));
  entriesOf(m).forEach(x => { if(x.end <= a || x.start >= b) return;
    out.push({ s: x.start, e: x.end, ad: !!x.allDay, title: x.title || (ENTRY[x.type] || ENTRY.sonstiges)[1], cat: catOf(x.title, x.type), entry: x, near: x.type === 'ruf' }); });
  restOf(m).forEach(([s, e]) => { if(e > a && s < b) out.push({ s, e, ad: false, title: 'Ruhe', cat: 'ruhe', rest: true }); });
  return out.sort((p, q) => (q.ad - p.ad) || p.s - q.s);
}
function busyOf(m){
  return M('busy:' + m.id, () => {
    const out = [];
    calsOf(m).forEach(c => (c.busy || []).forEach(([s, e, ad, , , md]) => { if(md || (ad && c.inc === false)) return; out.push([s, e]); }));
    entriesOf(m).forEach(x => { if(BUSY_TYPES.includes(x.type)) out.push([x.start, x.end]); });
    return out.concat(restOf(m));
  });
}
// Wer hat in diesem Zeitraum Rufdienst (= Zeit, aber muss in der Nähe bleiben)?
const nearIn = (ppl, a, b) => ppl.filter(m => dayItems(m, a, b).some(i => i.near));
function nearTxt(ppl, a, b){
  const n = nearIn(ppl, a, b); if(!n.length) return '';
  return n.length > 1 ? 'Ihr müsst beide in der Nähe bleiben (Rufdienst).' : CA.me && n[0].id === CA.me.id ? 'Du hast Rufdienst und bleibst in der Nähe.' : nm(n[0]) + ' hat Rufdienst und bleibt in der Nähe.';
}
function freeWins(ppl, winS, winE, min){
  const bs = ppl.flatMap(busyOf).map(([s, e]) => [Math.max(s, winS), Math.min(e, winE)]).filter(([s, e]) => e > s).sort((x, y) => x[0] - y[0]);
  const out = []; let cur = winS;
  const add = (a, b) => { a = ceilQ(a); if(b - a >= min) out.push([a, b]); };
  for(const [s, e] of bs){ add(cur, s); cur = Math.max(cur, e); }
  add(cur, winE);
  return out;
}
// Abends (17–23 Uhr) gemeinsam mindestens 2 Std. frei? → längstes Fenster
function eveningFree(d, ppl){
  const ws = new Date(d).setHours(17, 0, 0, 0), we = new Date(d).setHours(23, 0, 0, 0);
  const winS = ceilQ(Math.max(ws, Date.now()));
  if(we - winS < 2 * H) return null;
  const w = freeWins(ppl, winS, we, 2 * H).sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]));
  return w[0] || null;
}
// „Frei“ darf nur behaupten, wer Termine kennt: verbundener Kalender oder eigene Einträge
const known = m => calsOf(m).length > 0 || CA.items('calentries').some(x => (x.memberId === m.id || x.memberId === 'both') && !['nacht', 'date'].includes(x.type) && x.end > Date.now() - 7 * DAY);
const unknown = ppl => ppl.filter(m => !known(m));
function missTxt(miss){
  if(miss.length > 1) return ['Verbindet eure Kalender', 'Dann seht ihr auf einen Blick, wann ihr Zeit füreinander habt.'];
  return CA.me && miss[0].id === CA.me.id ? ['Es fehlt nur noch dein Kalender', 'Verbinde ihn, dann rechne ich eure gemeinsame Zeit aus.'] : [nm(miss[0]) + ' hat noch keinen Kalender verbunden', 'Sobald er da ist, seht ihr hier eure gemeinsame Zeit.'];
}
function statusOf(m){
  const now = Date.now(), a = dayAt(0).getTime(), b = dayAt(1).getTime();
  const its = dayItems(m, a - DAY, b);
  const all = its.filter(i => i.s <= now && i.e > now), cov = all.filter(i => !i.near && !i.free), nr = all.find(i => i.near);
  const r = cov.find(i => i.rest);
  if(r) return { cls: 'cal-c-ruhe', txt: 'schläft nach dem Nachtdienst', sub: 'bis ' + untilTxt(r.e) };
  const tm = cov.filter(i => !i.ad).sort((x, y) => (x.cat === 'neutral') - (y.cat === 'neutral') || y.e - x.e)[0];
  if(tm) return { cls: 'cal-c-' + tm.cat, txt: tm.title || 'beschäftigt', sub: 'bis ' + untilTxt(tm.e) };
  const ad = cov.find(i => i.ad);
  const nx = its.filter(i => !i.ad && !i.rest && !i.near && !i.free && i.s > now && i.s < b).sort((x, y) => x.s - y.s)[0];
  if(ad) return { cls: 'cal-c-' + ad.cat, txt: ad.cat === 'urlaub' ? 'Urlaub 🌴' : ad.cat === 'ho' ? 'Homeoffice' : (ad.title || 'ganztags belegt'), sub: nx ? (nx.title || 'belegt') + ' ab ' + hm(nx.s) : '' };
  if(nr) return { cls: 'cal-c-ruf', txt: 'frei, bleibt in der Nähe', sub: nx ? 'bis ' + hm(nx.s) : nr.ad ? '' : 'bis ' + untilTxt(nr.e) };
  if(!known(m)) return { cls: '', txt: 'noch kein Kalender', sub: '' };
  return { cls: 'frei', txt: 'frei', sub: nx ? 'bis ' + hm(nx.s) + (nx.title ? ', dann ' + nx.title : '') : '' };
}
function tomorrowOf(m){
  const a = dayAt(1).getTime(), b = dayAt(2).getTime();
  const its = dayItems(m, a, b).filter(i => !i.free && (i.ad || i.e - i.s >= 15 * MIN));
  if(!its.length) return known(m) ? 'Morgen frei' : '';
  const t = its.slice(0, 2).map(i => { const n = i.rest ? 'Ruhe' : (i.title || (i.ad ? 'ganztags belegt' : 'belegt'));
    if(i.ad) return n; if(i.rest) return n + ' bis ' + hm(i.e);
    return n + ' ' + (i.s < a ? 'bis ' + hm(i.e) : i.e > b ? 'ab ' + hm(i.s) : hm(i.s) + '–' + hm(i.e)); });
  return 'Morgen: ' + t.join(' · ') + (its.length > 2 ? ' · +' + (its.length - 2) : '');
}
function nightLabel(x){
  if(!x) return '';
  if(x.where === 'apart') return 'getrennt' + (x.note ? ' · ' + x.note : '');
  if(x.where === 'other') return x.title || 'unterwegs';
  const m = CA.memberById(x.where);
  return (m ? 'bei ' + nm(m) : x.title || '?') + (x.note ? ' · ' + x.note : '');
}

/* ---------------- „Wann sehen wir uns?“ – Berechnung ---------------- */
function overview(){
  return M('ov', () => {
    const ppl = people(), duo = ppl.length === 2, now = Date.now();
    const o = { duo, ppl };
    const upcoming = datesIn(now, dayAt(60).getTime());
    o.nextDate = upcoming[0] || null;
    if(!duo) return o;
    const t2 = dayAt(2).getTime();
    o.soonDate = upcoming.find(x => x.start < t2) || null;
    for(let i = 0; i < 7 && !o.free; i++){ const d = dayAt(i); if(eveDate(d)) continue; const fr = eveningFree(d, ppl); if(fr){ o.free = fr; o.freeI = i; } }
    const tIdx = (new Date().getDay() + 6) % 7; let cnt = 0; const dots = [];
    for(let k = 0; k < 7; k++){ const d = dayAt(k - tIdx); let c = '';
      if(k >= tIdx){ if(eveDate(d)) c = 'dt'; else if(eveningFree(d, ppl)) c = 'on'; if(c) cnt++; }
      dots.push(c === 'dt' ? `<i class="dt" title="${wdShort(d)}">💗</i>` : `<i class="${c}${k < tIdx ? ' past' : ''}" title="${wdShort(d)}"></i>`); }
    o.cnt = cnt; o.dots = dots.join('');
    const t4 = dayAt(4).getTime();
    if(!upcoming.some(x => x.start < t4) && !(o.free && o.free[0] < t4)){
      let br = null; for(let i = 0; i < 4 && !br; i++){ const w = freeWins(ppl, Math.max(dayAt(i, 7).getTime(), now), dayAt(i, 23).getTime(), H); if(w.length) br = w[0]; }
      o.nudge = { br };
    }
    return o;
  });
}

/* ---------------- ical.js laden + ICS parsen ---------------- */
let icalP = null;
function loadIcal(){
  if(typeof ICAL !== 'undefined') return Promise.resolve();
  if(icalP) return icalP;
  icalP = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = ICAL_SRC; s.async = true;
    s.onload = () => typeof ICAL !== 'undefined' ? ok() : no(new Error('ical'));
    s.onerror = () => { icalP = null; s.remove(); no(new Error('ical')); };
    document.head.appendChild(s);
  });
  return icalP;
}
function parseICS(text){
  const rs = Date.now() - DAY, re = Date.now() + HORIZON_D * DAY;
  const comp = new ICAL.Component(ICAL.parse(text)), codes = myCodes().map;
  try{ comp.getAllSubcomponents('vtimezone').forEach(tz => { try{ ICAL.TimezoneService.register(tz); }catch(e){} }); }catch(e){}
  const out = [];
  const push = (s, e, ad, t) => { s = s.getTime(); e = e.getTime(); if(e > rs && s < re && e > s) out.push([Math.max(s, rs), Math.min(e, re), ad ? 1 : 0, t]); };
  for(const ve of comp.getAllSubcomponents('vevent')){
    let ev; try{ ev = new ICAL.Event(ve); }catch(e){ continue; }
    if(!ev.startDate) continue;
    const st = String(ve.getFirstPropertyValue('status') || '').toUpperCase(); if(st === 'CANCELLED') continue;
    const transp = String(ve.getFirstPropertyValue('transp') || '').toUpperCase();
    const ad = ev.startDate.isDate;
    const tt = String(ev.summary || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if(transp === 'TRANSPARENT' && !ad){ const k = meaning(tt, codes); if(!k || k.m === 'busy') continue; } // „frei“ markierte Termine
    if(ev.isRecurring()){
      let it; try{ it = ev.iterator(); }catch(e){ continue; }
      let n, g = 0;
      while((n = it.next()) && g++ < 1500){
        if(n.toJSDate() > re) break;
        let det; try{ det = ev.getOccurrenceDetails(n); }catch(e){ continue; }
        push(det.startDate.toJSDate(), det.endDate.toJSDate(), ad, tt);
      }
    } else {
      const s = ev.startDate.toJSDate(); let e = ev.endDate ? ev.endDate.toJSDate() : s;
      if(ad && e <= s) e = new Date(s.getTime() + DAY);
      push(s, e, ad, tt);
    }
  }
  // gleiche Titel zusammenfassen
  const mt = [];
  for(const flag of [0, 1]){
    const arr = out.filter(x => x[2] === flag).sort((a, b) => a[0] - b[0] || a[3].localeCompare(b[3]));
    const open = {};
    for(const b of arr){ const last = open[b[3]];
      if(last && b[0] <= last[1]) last[1] = Math.max(last[1], b[1]); else { const n = b.slice(); open[b[3]] = n; mt.push(n); } }
  }
  return mt.sort((a, b) => a[0] - b[0]).slice(0, MAX_BLOCKS);
}
// ohne Details: Titel weg, Überlappungen verschmelzen
function strip(busy){
  const extra = busy.filter(x => x[5] === 'near').map(x => [x[0], x[1], x[2], '', 'ruf', 'near']); // ohne Bezeichnung: nur „in der Nähe“
  busy = busy.filter(x => !x[5]);
  const merged = [];
  for(const flag of [0, 1]){
    const arr = busy.filter(x => x[2] === flag).map(x => [x[0], x[1], flag]).sort((a, b) => a[0] - b[0]);
    for(const b of arr){ const last = merged.length && merged[merged.length - 1][2] === flag ? merged[merged.length - 1] : null;
      if(last && b[0] <= last[1]) last[1] = Math.max(last[1], b[1]); else merged.push(b); }
  }
  return merged.concat(extra).sort((a, b) => a[0] - b[0]);
}
function cleanUrl(raw){
  const m = String(raw || '').match(/(webcals?|https?):\/\/[^\s<>"'`]+/i);
  let url = (m ? m[0] : String(raw || '').trim()).replace(/[).,;!?\]]+$/, '');
  if(/^webcals?:\/\//i.test(url)) url = 'https://' + url.replace(/^webcals?:\/\//i, '');
  return /^https?:\/\/[^\s/]+\.[^\s]+/i.test(url) ? url : null;
}
async function fetchIcs(url){
  let res;
  try{ res = await fetch(CA.proxyUrl(url), { redirect: 'follow' }); }catch(e){ return { err: 'offline' }; }
  if(!res.ok) return { err: 'status', status: res.status };
  const text = await res.text();
  if(!text || text.indexOf('BEGIN:VCALENDAR') === -1) return { err: 'nocal' };
  return { text };
}
async function linkProblem(url, r){
  if(r && r.err === 'offline') return 'Gerade keine Verbindung. Versuch es gleich nochmal.';
  try{
    const d = await (await fetch(CA.WORKER_URL + '/?debug=1&url=' + encodeURIComponent(url))).json();
    if([401, 403, 404, 410].includes(d.status)) return 'Der Kalender-Anbieter lehnt den Link ab. Meist ist er abgelaufen – erzeug in deiner Kalender- oder Dienstplan-App einen neuen.';
    if(d.status >= 500) return 'Beim Kalender-Anbieter hakt es gerade. Probier es später nochmal.';
    if(!d.isCalendar) return 'Hinter dem Link steckt eine Webseite, kein Kalender. Nimm den Abo- bzw. iCal-Link (endet oft auf .ics).';
  }catch(e){}
  return 'Der Link lädt leider nicht. Schau ihn dir nochmal an.';
}

/* ---------------- Eigene Kalender abrufen & teilen ---------------- */
let lastRefresh = 0, refreshing = null, saveT = null, saving = false;
function mineShared(){
  const L = loc(), out = {};
  L.src.forEach(s => { const f = L.full[s.id]; if(!f) return;
    out[s.id] = { label: s.label, details: !!s.details, inc: s.inc !== false, fetchedAt: s.fetchedAt || 0, cv: Math.max(1, myCodes().at || 0), busy: s.details ? apply(f) : strip(apply(f)) }; });
  return out;
}
async function saveMine(){
  const me = CA.me; if(!me) return false;
  saving = true;
  try{
    await CA.pull();
    const L = loc(), cur = Object.assign({}, CA.state.calcache || {});
    const ids = new Set(CA.members.map(m => m.id));
    Object.keys(cur).forEach(k => { if(!ids.has(k)) delete cur[k]; });
    const mine = Object.assign({}, cur[me.id] || {});
    L.removed.forEach(id => delete mine[id]);
    Object.assign(mine, mineShared());
    cur[me.id] = mine;
    return await CA.save('calcache', cur);
  } finally { saving = false; }
}
// Hat der Server einen älteren Stand meiner Kalender (z. B. durch gleichzeitiges Speichern), nochmal senden
function needsHeal(){
  const me = CA.me; if(!me || saving) return false;
  const L = loc(); if(!L.src.length && !L.removed.length) return false;
  const srv = (CA.state.calcache || {})[me.id] || {};
  const mine = mineShared();
  if(L.removed.some(id => srv[id])) return true;
  return Object.keys(mine).some(id => !srv[id] || (srv[id].fetchedAt || 0) < mine[id].fetchedAt || (srv[id].cv || 0) < mine[id].cv || srv[id].details !== mine[id].details || srv[id].label !== mine[id].label);
}
function scheduleHeal(){ clearTimeout(saveT); saveT = setTimeout(() => { if(needsHeal()) saveMine(); }, 2500); }

async function refreshOne(s, L){
  const r = await fetchIcs(s.url);
  if(!r.text){ s.err = await linkProblem(s.url, r); return false; }
  try{ L.full[s.id] = parseICS(r.text); s.fetchedAt = Date.now(); delete s.err; return true; }
  catch(e){ s.err = 'Der Kalender ließ sich nicht lesen.'; return false; }
}
function refreshMine(force){
  if(refreshing) return refreshing;
  if(!CA.coupleId || !CA.me) return Promise.resolve(false);
  const L0 = loc(); if(!L0.src.length) return Promise.resolve(false);
  if(!force && Date.now() - lastRefresh < REFRESH_MS) return Promise.resolve(false);
  lastRefresh = Date.now();
  refreshing = (async () => {
    try{ await loadIcal(); }catch(e){ return false; }
    const L = loc(); let any = false;
    for(const s of L.src){ if(await refreshOne(s, L)) any = true; }
    setLoc(L);
    if(any) await saveMine();
    else if(CA.activeTab === 'calendar' && !sheetIsOpen()) CA.rerender();
    return any;
  })().finally(() => { refreshing = null; });
  return refreshing;
}
function kick(){ if(document.visibilityState === 'visible') refreshMine(false); }
setTimeout(kick, 1500);
setInterval(kick, 60 * 1000);
document.addEventListener('visibilitychange', kick);
CA.on('change', keys => {
  memo = null;
  if(keys.includes('calcache') && needsHeal()) scheduleHeal();
  if(keys.includes('members')) kick();
});
// „Jetzt“-Status jede Minute auffrischen
setInterval(() => {
  if(CA.activeTab !== 'calendar' || document.visibilityState !== 'visible' || sheetIsOpen()) return;
  const a = document.activeElement, pane = document.getElementById('pane-calendar');
  if(pane && a && pane.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
  memo = null; CA.rerender();
}, 60 * 1000);

/* ---------------- Export (.ics entsteht komplett auf dem Handy) ---------------- */
function icsText(x){
  const t = x.type === 'date' ? (x.title || 'Date') : x.title || (ENTRY[x.type] || ENTRY.sonstiges)[1];
  const q = v => String(v || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
  const z = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''), d = ms => CA.fmt.iso(ms).replace(/-/g, '');
  let when;
  if(x.allDay){ const last = new Date(Math.max(x.start, x.end - 1)); last.setHours(12, 0, 0, 0); last.setDate(last.getDate() + 1); when = ['DTSTART;VALUE=DATE:' + d(x.start), 'DTEND;VALUE=DATE:' + d(last)]; }
  else when = ['DTSTART:' + z(x.start), 'DTEND:' + z(x.end)];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Couple-App//DE', 'BEGIN:VEVENT', 'UID:' + String(x.id).replace(/[^A-Za-z0-9-]/g, '') + '@couple-app', 'DTSTAMP:' + z(Date.now()),
    ...when, 'SUMMARY:' + q(t), ...(x.place ? ['LOCATION:' + q(x.place)] : []), ...(x.note ? ['DESCRIPTION:' + q(x.note)] : []), 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
async function exportIcs(x){
  const file = new File([icsText(x)], 'termin.ics', { type: 'text/calendar' });
  if(/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })){
    try{ await navigator.share({ files: [file] }); return; }catch(e){ if(e.name === 'AbortError') return; }
  }
  const u = URL.createObjectURL(file), a = document.createElement('a'); a.href = u; a.download = 'termin.ics'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
}

/* =====================================================================
   Rendering
   ===================================================================== */
let wkOff = 0;

function pillHtml(it, a, b){
  if(it.rest) return `<span class="cal-pill ruhe cal-c-ruhe" title="Schläft nach dem Nachtdienst"><span class="pe" aria-hidden="true">😴</span><span class="pn">Ruhe bis ${hm(it.e)}</span></span>`;
  let when = '';
  if(!it.ad){ const s0 = it.s < a, e0 = it.e >= b; when = s0 && e0 ? 'ganztags' : s0 ? 'bis ' + hm(it.e) : e0 ? 'ab ' + hm(it.s) : hm(it.s) + '–' + hm(it.e); }
  const emo = it.entry ? (ENTRY[it.entry.type] || ENTRY.sonstiges)[0] : (CAT[it.cat] || CAT.neutral)[0];
  const name = it.title || (it.ad ? 'Ganztägig belegt' : 'Belegt');
  const inner = `${emo ? `<span class="pe" aria-hidden="true">${emo}</span>` : ''}${when ? `<span class="pt">${when}</span>` : ''}<span class="pn">${esc(name)}</span>`;
  const cls = `cal-pill cal-c-${it.cat}${it.ad ? ' ad' : ''}`;
  return it.entry ? `<button class="${cls}" data-cal-entry="${esc(it.entry.id)}" aria-label="${esc(name)}${when ? ', ' + when : ''}, bearbeiten">${inner}</button>` : `<span class="${cls}">${inner}</span>`;
}
function datePill(x, a, b){
  const when = x.start < a ? 'bis ' + hm(x.end) : hm(x.start);
  return `<button class="cal-dpill" data-cal-date-edit="${esc(x.id)}"><span class="hz" aria-hidden="true">💗</span><span class="grow"><b>${when}</b> · ${esc(x.title || 'Date')}${x.place ? ' · ' + esc(x.place) : ''}</span>${CA.icon('r', 'sm')}</button>`;
}

function heroHtml(){
  const o = overview(), me = CA.me, p = CA.partner;
  const ppl = `<div class="cal-ppl">${o.ppl.map(m => { const st = statusOf(m);
    return `<div class="cal-p cal-glass">${av(m)}<p class="grow"><b>${esc(nm(m))}</b> · <span class="cal-st ${st.cls}">${esc(st.txt)}</span>${st.sub ? ' ' + esc(st.sub) : ''}<small>${esc(tomorrowOf(m))}</small></p></div>`; }).join('')}</div>`;
  if(!o.duo){
    const pn = (CA.state.settings && CA.state.settings.partnerName) || 'die andere Person';
    return `<div class="card card-hero cal-hero"><p class="cal-hk">Wann sehen wir uns?</p>
      <h2 class="cal-hh">Sobald <em>${esc(pn)}</em> dabei ist, seht ihr hier eure gemeinsame Zeit.</h2>
      <p class="cal-hs">Verbinde schon mal deinen Kalender – dann geht's gleich los.</p>${me ? ppl : ''}</div>`;
  }
  let head, sub = '', acts = '';
  if(o.soonDate){
    const x = o.soonDate, now = Date.now();
    head = x.start <= now ? `Gerade: <em>${esc(x.title || 'Date')}</em> 💗` : `${esc(tagName(new Date(x.start)) || wdShort(x.start))} ${hm(x.start)}: <em>${esc(x.title || 'Date')}</em>`;
    sub = (x.start <= now ? 'bis ' + hm(x.end) + ' Uhr' : hm(x.start) + '–' + hm(x.end) + ' Uhr') + (x.place ? ' · ' + x.place : '');
    acts = `<button class="btn btn-line btn-sm" data-cal-date-edit="${esc(x.id)}">Ansehen ${CA.icon('r', 'sm')}</button>`;
  } else if(unknown(o.ppl).length){
    const miss = unknown(o.ppl), tx = missTxt(miss);
    head = esc(tx[0]); sub = tx[1];
    acts = (CA.me && miss.some(m => m.id === CA.me.id) ? `<button class="btn btn-primary btn-sm" data-cal-connect>${CA.icon('cal', 'sm')}Kalender verbinden</button>` : '') + `<button class="btn btn-line btn-sm" data-cal-plan="">Date planen</button>`;
  } else if(o.free){
    const tn = o.freeI === 0 ? 'Heute' : o.freeI === 1 ? 'Morgen' : null;
    head = tn ? `${tn} ab <em>${hm(o.free[0])}</em> habt ihr beide Zeit` : `Nächster freier Abend: <em>${wdShort(o.free[0])} ab ${hm(o.free[0])}</em>`;
    sub = (tn ? '' : dayLong(o.free[0]) + ', ') + 'frei bis ' + hm(o.free[1]) + ' Uhr';
    const nt = nearTxt(o.ppl, o.free[0], o.free[1]); if(nt) sub += '. ' + nt;
    acts = `<button class="btn btn-primary btn-sm" data-cal-plan="${o.free[0]},${o.free[1]}">Date planen</button>`;
  } else {
    head = 'Kein gemeinsamer freier Abend';
    sub = 'In den nächsten 7 Tagen habt ihr keinen Abend, an dem ihr beide 2 Std. frei seid.';
    acts = `<button class="btn btn-line btn-sm" data-cal-plan="">Trotzdem ein Date planen</button>`;
  }
  const nx = nightOf(dayAt(0).getTime());
  const night = `<button class="cal-hnight cal-glass" data-cal-night="${dayAt(0).getTime()}"><span aria-hidden="true">🌙</span><span class="grow">Heute Nacht: <b>${esc(nx ? nightLabel(nx) : 'noch offen')}</b></span>${CA.icon('r')}</button>`;
  let nudge = '';
  if(o.nudge && !unknown(o.ppl).length){
    const br = o.nudge.br;
    nudge = `<div class="cal-nudge cal-glass"><p>Die nächsten vier Tage sind voll. Hier habt ihr beide zumindest kurz Zeit:</p>${br ? `<button class="btn btn-soft btn-sm" data-cal-plan="${br[0]},${Math.min(br[1], br[0] + 2 * H)}">${esc(tagName(new Date(br[0])) || wdShort(br[0]))} ${hm(br[0])}–${hm(br[1])} planen</button>` : ''}</div>`;
  }
  const stat = unknown(o.ppl).length ? '' : `<div class="cal-stat cal-glass"><span>Diese Woche: <b>${o.cnt ? o.cnt + (o.cnt === 1 ? ' gemeinsamer Abend' : ' gemeinsame Abende') : 'kein gemeinsamer Abend'}</b></span><span class="cal-dots" aria-hidden="true">${o.dots}</span></div>`;
  return `<div class="card card-hero cal-hero"><p class="cal-hk">Wann sehen wir uns?</p><h2 class="cal-hh">${head}</h2>${sub ? `<p class="cal-hs">${esc(sub)}</p>` : ''}
    ${acts ? `<div class="cal-hacts">${acts}</div>` : ''}${night}${nudge}${stat}${ppl}</div>`;
}

function weekHtml(){
  const ppl = people(), duo = ppl.length === 2;
  const t0 = CA.fmt.today();
  const mon = new Date(t0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const start = new Date(mon); start.setDate(start.getDate() + wkOff * 7);
  const end = new Date(start); end.setDate(end.getDate() + 7);
  const last = new Date(end); last.setDate(last.getDate() - 1);
  const title = wkOff === 0 ? 'Unsere Woche' : wkOff === 1 ? 'Nächste Woche' : 'In ' + wkOff + ' Wochen';
  const dm = d => d.getDate() + '.' + (d.getMonth() + 1) + '.';
  const used = new Set(), days = [], blind = unknown(ppl).length > 0;
  const d = new Date(Math.max(start.getTime(), t0.getTime()));
  while(d < end){
    const a = d.getTime(), nx = new Date(d); nx.setDate(nx.getDate() + 1); const b = nx.getTime();
    const isToday = a === t0.getTime(), we = [0, 6].includes(d.getDay());
    const dts = datesIn(a, b);
    let any = false;
    const lanes = ppl.map(m => {
      const its = dayItems(m, a, b); its.forEach(i => used.add(i.cat)); if(its.length) any = true;
      return `<div class="cal-lane">${av(m, true)}<div class="grow"><p class="cal-nm">${esc(nm(m))}</p><div class="cal-items">${its.length ? its.map(i => pillHtml(i, a, b)).join('') : '<span class="cal-none">Nichts eingetragen</span>'}</div></div></div>`;
    }).join('');
    const fr = duo && !blind && !eveDate(d) ? eveningFree(d, ppl) : null;
    const nt = duo ? nightOf(a) : null;
    const tn = tagName(d);
    days.push(`<article class="card cal-day${isToday ? ' today' : ''}${we ? ' we' : ''}" aria-label="${esc(dayLong(d))}">
      <div class="cal-dh"><div class="cal-date"><small>${wdShort(d)}</small><b>${d.getDate()}</b></div>
        <div class="cal-dt"><b>${tn || wdLong(d)}</b><span>${tn ? wdLong(d) + ', ' : ''}${esc(CA.fmt.date(d))}</span></div>
        <button class="btn btn-soft btn-icon btn-sm" data-cal-add="${a}" aria-label="Eintrag am ${esc(dayLong(d))}">${CA.icon('plus', 'sm')}</button></div>
      ${dts.length ? `<div class="cal-dates">${dts.map(x => datePill(x, a, b)).join('')}</div>` : ''}
      <div class="cal-lanes">${lanes}</div>
      ${fr ? `<div class="cal-free"><span>Ihr habt beide Zeit: <b>${hm(fr[0])}–${hm(fr[1])}</b>${nearTxt(ppl, fr[0], fr[1]) ? `<span class="cal-near">${esc(nearTxt(ppl, fr[0], fr[1]))}</span>` : ''}</span><button class="btn btn-primary" data-cal-plan="${fr[0]},${fr[1]}">Date planen</button></div>` : ''}
      ${duo ? `<div class="cal-foot"><button class="cal-nrow${nt ? '' : ' open'}" data-cal-night="${a}" aria-label="Nacht: ${esc(nt ? nightLabel(nt) : 'noch offen')}, ändern"><span aria-hidden="true">🌙</span><span>${nt ? esc(nightLabel(nt)) : 'Wo schlaft ihr?'}</span></button>${!any && !dts.length && !blind ? '<span class="cal-none" style="margin-left:auto;padding:7px 2px">Nichts eingetragen</span>' : ''}</div>` : ''}
    </article>`);
    d.setDate(d.getDate() + 1);
  }
  const order = ['frueh', 'spaet', 'nacht', 'ruf', 'arbeit', 'ho', 'urlaub', 'termin', 'frei'];
  const legend = order.filter(k => used.has(k)).map(k => `<span class="cal-c-${k}">${CAT[k][1]}</span>`).join('');
  return `<div class="cal-wkhead"><button class="btn btn-line btn-icon btn-sm" data-cal-wk="-1" aria-label="Woche zurück" ${wkOff <= 0 ? 'disabled' : ''}>${CA.icon('l', 'sm')}</button>
      <div class="grow center"><h3>${title}</h3><span>KW ${isoWeek(start)} · ${dm(start)} – ${dm(last)}</span></div>
      <button class="btn btn-line btn-icon btn-sm" data-cal-wk="1" aria-label="Woche vor" ${wkOff >= WK_MAX ? 'disabled' : ''}>${CA.icon('r', 'sm')}</button></div>
    ${legend ? `<div class="cal-legend">${legend}</div>` : ''}${days.join('')}`;
}
function isoWeek(d){ const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const n = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - n + 3); const f = new Date(Date.UTC(t.getUTCFullYear(), 0, 4)); return 1 + Math.round(((t - f) / DAY - 3 + (f.getUTCDay() + 6) % 7) / 7); }

function srcSub(c, extra){
  const bits = [c.details ? 'Titel sichtbar' : 'nur belegt/frei'];
  if(c.fetchedAt) bits.push('aktualisiert ' + CA.fmt.rel(c.fetchedAt));
  if(extra) bits.push(extra);
  return bits.join(' · ');
}
function sourcesHtml(){
  const me = CA.me, p = CA.partner, L = loc();
  const srv = me ? ((CA.state.calcache || {})[me.id] || {}) : {};
  const mineRows = L.src.map(s => `<li><button class="row" data-cal-src="${esc(s.id)}"><span class="row-ico">${s.err ? '⚠️' : '🗓️'}</span><span class="row-main"><b>${esc(s.label)}</b>
      <span class="row-sub${s.err ? ' err' : ''}">${s.err ? esc(s.err) : openCodesOf(s.id).length ? `<b style="display:inline;color:var(--accent-ink)">${openCodesOf(s.id).length} Kürzel zuordnen</b>` : esc(srcSub(s))}</span></span><span class="row-end">${CA.icon('pen', 'sm')}</span></button></li>`);
  Object.keys(srv).filter(id => !L.src.some(s => s.id === id) && !L.removed.includes(id)).forEach(id => {
    const c = srv[id];
    mineRows.push(`<li><button class="row" data-cal-other="${esc(id)}"><span class="row-ico">📱</span><span class="row-main"><b>${esc(c.label || 'Kalender')}</b>
      <span class="row-sub">${esc(srcSub(c, 'auf einem anderen Gerät verbunden'))}</span></span><span class="row-end">${CA.icon('x', 'sm')}</span></button></li>`);
  });
  const mine = mineRows.length ? `<ul class="list cal-srcs">${mineRows.join('')}</ul>`
    : `<div class="card card-soft center cal-empty" style="padding:22px 18px">${CA.mascot('mo', { heart: true, cls: 'mx' })}<h3 class="serif" style="font-size:20px;margin-top:10px">Noch kein Kalender</h3>
      <p class="small muted" style="max-width:300px;margin:4px auto 0">Verbinde deinen Dienstplan oder Kalender – ${p ? esc(nm(p)) : 'die andere Person'} sieht dann, wann du Zeit hast.</p></div>`;
  let theirs = '';
  if(p){
    const pc = calsOf(p);
    theirs = `<p class="cal-who">${av(p, true)}${esc(nm(p))}s Kalender</p>` + (pc.length ? `<ul class="list cal-srcs">${pc.map(c => `<li><div class="row"><span class="row-ico">🗓️</span><span class="row-main"><b>${esc(c.label || 'Kalender')}</b>
        <span class="row-sub">${esc(srcSub(c, c.fetchedAt && Date.now() - c.fetchedAt > DAY ? 'frischt sich auf, wenn ' + nm(p) + ' die App öffnet' : ''))}</span></span></div></li>`).join('')}</ul>`
      : `<div class="card card-soft"><p class="small muted">${esc(nm(p))} hat noch keinen Kalender verbunden.</p></div>`);
  }
  const ru = prefs().restUntil;
  return `<h3 class="section-title">${CA.icon('cal')}Kalender<span class="end"><button class="btn btn-soft btn-sm" data-cal-connect>${CA.icon('plus', 'sm')}Verbinden</button></span></h3>
    ${me ? `<p class="cal-who">${av(me, true)}Deine</p>` : ''}${mine}${theirs}
    <div class="card" style="margin-top:14px"><label class="cal-tog cal-tog-flat"><span class="grow"><b>😴 Ruhe nach Nachtdienst</b><small>Wer Nachtdienst hatte, schläft danach – da plant euch die App nichts rein.</small></span>
      <input type="checkbox" class="toggle" id="calRestOn" ${ru ? 'checked' : ''}></label>
      <div class="cal-rest" ${ru ? '' : 'hidden'}><span class="small muted grow">Schlafen bis</span><input type="time" class="input" id="calRestT" value="${esc(ru || '13:00')}" aria-label="Ruhe bis"></div></div>
    <div class="lock-note" style="margin-top:14px">${CA.icon('lock')}<span>Deine Kalender-Links bleiben nur auf diesem Handy. Geteilt werden nur die Zeiten – verschlüsselt, und Titel nur, wenn du „Details teilen“ an hast.</span></div>`;
}

function render(root){
  memo = null;
  if(!CA.me){ root.innerHTML = `<div class="card empty">${CA.mascot('mo', { heart: true })}<h3>Einen Moment …</h3><p>Euer Kalender lädt.</p></div>`; return; }
  root.innerHTML = heroHtml() + weekHtml() + sourcesHtml();
  root.onclick = e => {
    const t = e.target.closest('button'); if(!t || !root.contains(t)) return;
    const ds = t.dataset;
    if(ds.calWk){ wkOff = Math.max(0, Math.min(WK_MAX, wkOff + (+ds.calWk))); CA.rerender(); const h = root.querySelector('.cal-wkhead'); if(h) h.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); return; }
    if(ds.calAdd) return openEntry(null, +ds.calAdd);
    if(ds.calEntry) return openEntry(ds.calEntry);
    if(ds.calPlan != null){ const [s, en] = ds.calPlan ? ds.calPlan.split(',').map(Number) : []; return openDate(null, s, en); }
    if(ds.calDateEdit) return openDate(ds.calDateEdit);
    if(ds.calNight) return openNight(+ds.calNight);
    if('calConnect' in ds) return openConnect();
    if(ds.calSrc) return openSource(ds.calSrc);
    if(ds.calOther) return removeOther(ds.calOther);
  };
  const on = root.querySelector('#calRestOn'), tm = root.querySelector('#calRestT');
  if(on) on.onchange = () => { savePrefs(on.checked ? (tm.value || '13:00') : ''); };
  if(tm) tm.onchange = () => { if(on.checked && /^\d{1,2}:\d{2}$/.test(tm.value)) savePrefs(tm.value); };
}
async function savePrefs(ru){
  await CA.save('calprefs', Object.assign({}, CA.state.calprefs || {}, { restUntil: ru }));
  memo = null; CA.rerender();
  CA.toast(ru ? 'Ruhe bis ' + ru + ' 😴' : 'Ruhezeit aus');
}

/* =====================================================================
   Sheets
   ===================================================================== */
const timeVal = ms => hm(ms);
const toMs = (dateStr, timeStr) => { const d = CA.fmt.parse(dateStr); if(!d || isNaN(d)) return NaN; const [h, m] = String(timeStr || '0:0').split(':').map(Number); d.setHours(h || 0, m || 0, 0, 0); return d.getTime(); };

/* ---------- Kalender verbinden ---------- */
const HELP = `<details class="cal-help"><summary>💡 Wo finde ich den Link?</summary><dl>
  <dt>🍏 Apple-Kalender (iCloud)</dt><dd>Kalender-App → unten „Kalender“ → ⓘ neben deinem Kalender → „Öffentlicher Kalender“ einschalten → „Link teilen“ → kopieren.</dd>
  <dt>🟦 Google Kalender</dt><dd>Am Computer: calendar.google.com → Einstellungen → deinen Kalender wählen → „Geheime Adresse im iCal-Format“ kopieren.</dd>
  <dt>🩺 Dienstplan-Apps</dt><dd>In der App nach „Kalender-Abo“, „iCal-Link“ oder „Export → Abonnieren“ suchen. Der Link beginnt meist mit webcal:// oder https://.</dd>
  <dt>📧 Outlook</dt><dd>outlook.com → Einstellungen → Kalender → Freigegebene Kalender → „Kalender veröffentlichen“ → ICS-Link.</dd>
  </dl><p class="tiny muted" style="margin-bottom:12px">Du kannst auch einfach den ganzen geteilten Text einfügen – die App erkennt den Link darin.</p></details>`;
function openConnect(){
  const p = CA.partner, pn = p ? nm(p) : 'die andere Person';
  const body = CA.openSheet(`<form class="cal-sheet" id="calFConn" autocomplete="off">
    <p class="muted small">Dein Dienstplan oder Kalender aktualisiert sich hier von selbst, sobald du die App öffnest.</p>
    <label class="field"><span>Kalender-Link</span><textarea class="textarea" name="url" rows="2" style="min-height:74px" placeholder="webcal://… oder https://…" inputmode="url" autocapitalize="off" spellcheck="false"></textarea></label>
    <label class="field"><span>Name</span><input class="input" name="label" maxlength="30" placeholder="z. B. Dienstplan"></label>
    <div style="margin-top:14px">
      <label class="cal-tog"><span class="grow"><b>Details teilen</b><small>${esc(pn)} sieht Titel wie „Frühdienst“ oder „Rufdienst“. Aus: nur, wann du belegt bist oder in der Nähe bleiben musst.</small></span><input type="checkbox" class="toggle" name="details" checked></label>
      <label class="cal-tog"><span class="grow"><b>Ganztägige Termine zählen</b><small>z. B. Urlaub. Aus, wenn dort nur Feiertage o. Ä. stehen.</small></span><input type="checkbox" class="toggle" name="inc" checked></label>
    </div>
    ${HELP}
    <div class="btn-row"><button class="btn btn-primary btn-block" type="submit">${CA.icon('link', 'sm')}Verbinden</button></div>
    <div class="lock-note">${CA.icon('lock')}<span>Der Link bleibt nur auf diesem Handy und wird nie gespeichert oder geteilt.</span></div></form>`, { title: '🗓️ Kalender verbinden' });
  const f = body.querySelector('#calFConn');
  f.url.addEventListener('input', () => { if(!f.label.value.trim()){ const u = cleanUrl(f.url.value); if(u && /dienst|shift|roster|plan/i.test(u)) f.label.placeholder = 'Dienstplan'; } });
  f.onsubmit = async e => {
    e.preventDefault();
    const url = cleanUrl(f.url.value);
    if(!url){ CA.toast('Das sieht nicht wie ein Kalender-Link aus (webcal:// oder https://)', 4500); f.url.focus(); return; }
    const L = loc();
    if(L.src.some(s => s.url === url)){ CA.toast('Den Kalender hast du schon verbunden'); return; }
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Lädt …';
    const reset = () => { btn.disabled = false; btn.innerHTML = CA.icon('link', 'sm') + 'Verbinden'; };
    try{ await loadIcal(); }catch(err){ reset(); CA.toast('Der Kalender-Baustein lädt gerade nicht. Prüf deine Verbindung.', 4500); return; }
    let label = f.label.value.trim().slice(0, 30);
    if(!label){ label = f.label.placeholder === 'Dienstplan' ? 'Dienstplan' : 'Kalender'; }
    const s = { id: 'k' + Math.random().toString(36).slice(2, 10), url, label, details: f.details.checked, inc: f.inc.checked, at: Date.now() };
    const ok = await refreshOne(s, L);
    if(!ok){ reset(); delete L.full[s.id]; CA.toast(s.err, 6500); return; }
    L.src.push(s); L.removed = L.removed.filter(x => x !== s.id); setLoc(L);
    CA.closeSheet();
    const n = (L.full[s.id] || []).length;
    CA.toast(n ? `„${label}“ ist verbunden` : `Verbunden – in den nächsten Wochen steht dort aber nichts`, 3500);
    await saveMine();
    if(openCodesOf(s.id).length) openCodes(s.id);
  };
}
/* ---------- Dienstplan-Kürzel zuordnen ---------- */
// alle Titel dieses Kalenders: [{c, n, k|null}], Kürzel zuerst
function codeList(id){
  const L = loc(), map = myCodes().map, seen = new Map();
  (L.full[id] || []).forEach(b => { const w = normRaw(b[3]), c = w.toUpperCase(); if(!c) return; const o = seen.get(c) || { c, n: 0, s: false }; o.n++; if(isShort(w)) o.s = true; seen.set(c, o); }); // s: sieht aus wie ein Kürzel („RD“, nicht „Yoga“)
  return [...seen.values()].map(o => Object.assign(o, { k: meaning(o.c, map) })).sort((x, y) => y.s - x.s || y.n - x.n || x.c.localeCompare(y.c));
}
const openCodesOf = id => codeList(id).filter(x => x.s && !x.k && catOf(x.c) === 'neutral');
function openCodes(id){
  const L = loc(), s = L.src.find(x => x.id === id); if(!s) return;
  const list = codeList(id), map = myCodes().map;
  Object.keys(map).filter(c => !list.some(x => x.c === c)).forEach(c => list.push({ c, n: 0, s: true, k: map[c] }));
  const row = x => `<button type="button" class="cal-code" data-code="${esc(x.c)}"><span class="grow"><b>${esc(x.c)}</b><small>${x.k ? esc((x.k.l || (CAT[x.k.c] || CAT.neutral)[1]) + ' · ' + MODES[x.k.m || 'busy']) : x.s && catOf(x.c) === 'neutral' ? '<span class="new">Was heißt das?</span>' : 'Belegt'}${x.n ? '' : ' · gerade nicht im Plan'}</small></span>${CA.icon('r', 'sm')}</button>`;
  const a = list.filter(x => x.s || map[x.c] || x.k), b = list.filter(x => !a.includes(x));
  const body = CA.openSheet(`<div class="cal-sheet"><p class="muted small">Sag der App, was die Kürzel in deinem Plan bedeuten. Bei „Rufdienst“ giltst du als frei, bleibst aber in der Nähe.</p>
    <div style="margin-top:12px">${a.map(row).join('') || '<p class="small muted">In den nächsten Wochen stehen keine Kürzel im Plan.</p>'}</div>
    ${b.length ? `<details class="cal-help"><summary>Andere Titel (${b.length})</summary>${b.slice(0, 60).map(row).join('')}</details>` : ''}
    <div class="btn-row"><button type="button" class="btn btn-soft" id="calCNew">${CA.icon('plus', 'sm')}Kürzel ergänzen</button><button type="button" class="btn btn-primary" id="calCOk">Fertig</button></div></div>`, { title: 'Dienstplan-Kürzel' });
  body.querySelectorAll('[data-code]').forEach(x => x.onclick = () => editCode(id, x.dataset.code));
  body.querySelector('#calCNew').onclick = () => editCode(id, '');
  body.querySelector('#calCOk').onclick = () => CA.closeSheet();
}
const GUESS = { F: ['Frühdienst', 'frueh', 'busy'], FD: ['Frühdienst', 'frueh', 'busy'], S: ['Spätdienst', 'spaet', 'busy'], SD: ['Spätdienst', 'spaet', 'busy'], N: ['Nachtdienst', 'nacht', 'busy'], ND: ['Nachtdienst', 'nacht', 'busy'], U: ['Urlaub', 'urlaub', 'busy'], UL: ['Urlaub', 'urlaub', 'busy'], X: ['Frei', 'frei', 'free'] };
function editCode(id, code){
  const own = myCodes().map[code], g = GUESS[code], cur = own || (code && meaning(code, {})) || (g ? { l: g[0], c: g[1], m: g[2] } : { l: '', c: 'neutral', m: 'busy' });
  const KIND = [['frueh', 'Frühdienst', 'busy'], ['spaet', 'Spätdienst', 'busy'], ['nacht', 'Nachtdienst', 'busy'], ['ruf', 'Rufdienst', 'near'], ['arbeit', 'Dienst', 'busy'], ['urlaub', 'Urlaub', 'busy'], ['frei', 'Frei', 'free'], ['neutral', 'Sonstiges', 'busy']];
  let kind = cur.c, mode = cur.m || 'busy', label = cur.l || (kind === 'neutral' ? '' : (KIND.find(k => k[0] === kind) || ['', ''])[1]);
  if(!code){ kind = 'ruf'; mode = 'near'; label = 'Rufdienst'; }
  const body = CA.openSheet(`<form class="cal-sheet" autocomplete="off">
    ${code ? '' : '<label class="field"><span>Kürzel, wie es im Plan steht</span><input class="input" name="code" maxlength="20" required autocapitalize="characters" placeholder="z. B. RD"></label>'}
    <div class="field"><span class="label">Bedeutung</span><div class="cal-types">${KIND.map(k => `<button type="button" class="chip cal-c-${k[0]}" data-k="${k[0]}" aria-pressed="${k[0] === kind}">${k[1]}</button>`).join('')}</div></div>
    <label class="field"><span>Anzeigen als</span><input class="input" name="label" maxlength="30" value="${esc(label)}" placeholder="z. B. Rufdienst"></label>
    <div class="field"><span class="label">In dieser Zeit bin ich</span><div class="cal-types" id="calCM">${Object.keys(MODES).map(m => `<button type="button" class="chip" data-m="${m}" aria-pressed="${m === mode}">${{ busy: 'belegt', near: 'in der Nähe', free: 'frei' }[m]}</button>`).join('')}</div>
      <p class="hint" id="calCH"></p></div>
    <div class="btn-row">${own ? '<button type="button" class="btn btn-line" id="calCDel">Zurücksetzen</button>' : '<button type="button" class="btn btn-line" id="calCBack">Zurück</button>'}<button class="btn btn-primary" type="submit">Speichern</button></div></form>`, { title: code ? 'Was heißt „' + code + '“?' : 'Kürzel ergänzen' });
  const f = body.querySelector('form');
  const hint = () => { body.querySelector('#calCH').textContent = { busy: 'Die App plant hier nichts ein.', near: 'Zählt als gemeinsame freie Zeit, mit dem Hinweis, dass du in der Nähe bleibst.', free: 'Zählt als ganz normale freie Zeit.' }[mode]; };
  const setM = m => { mode = m; body.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); hint(); };
  hint();
  body.querySelectorAll('[data-m]').forEach(b => b.onclick = () => setM(b.dataset.m));
  body.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = KIND.find(x => x[0] === b.dataset.k), names = KIND.map(x => x[1]);
    if(!f.label.value.trim() || names.includes(f.label.value.trim())) f.label.value = k[0] === 'neutral' ? '' : k[1];
    kind = k[0]; body.querySelectorAll('[data-k]').forEach(c => c.setAttribute('aria-pressed', c === b)); setM(k[2]); });
  const store = async (c, v) => {
    const all = Object.assign({}, CA.state.calcodes || {}), mine = Object.assign({}, myCodes().map);
    if(v) mine[c] = v; else delete mine[c];
    all[CA.me.id] = { at: Date.now(), map: mine };
    const p = CA.save('calcodes', all); memo = null; openCodes(id); await p; await saveMine(); CA.rerender(); refreshMine(true);
  };
  f.onsubmit = e => { e.preventDefault(); const c = code || normCode(f.code.value); if(!c){ f.code.focus(); return; }
    CA.toast('Gespeichert'); store(c, { l: f.label.value.trim().slice(0, 30) || c, c: kind, m: mode }); };
  const d = body.querySelector('#calCDel'); if(d) d.onclick = () => store(code, null);
  const bk = body.querySelector('#calCBack'); if(bk) bk.onclick = () => openCodes(id);
}
function openSource(id){
  const L = loc(), s = L.src.find(x => x.id === id); if(!s) return;
  const p = CA.partner, pn = p ? nm(p) : 'die andere Person';
  const body = CA.openSheet(`<div class="cal-sheet">
    ${s.err ? `<div class="card card-soft" style="border-color:var(--danger)"><p class="small" style="color:var(--danger)">⚠️ ${esc(s.err)}</p></div>` : `<p class="muted small">Aktualisiert sich von selbst${s.fetchedAt ? ', zuletzt ' + esc(CA.fmt.rel(s.fetchedAt)) : ''}.</p>`}
    <label class="field"><span>Name</span><input class="input" id="calSLabel" maxlength="30" value="${esc(s.label)}"></label>
    <div style="margin-top:14px">
      <label class="cal-tog"><span class="grow"><b>Details teilen</b><small>${esc(pn)} sieht die Titel deiner Termine.</small></span><input type="checkbox" class="toggle" id="calSDet" ${s.details ? 'checked' : ''}></label>
      <label class="cal-tog"><span class="grow"><b>Ganztägige Termine zählen</b><small>als belegt bei der Suche nach freier Zeit</small></span><input type="checkbox" class="toggle" id="calSInc" ${s.inc !== false ? 'checked' : ''}></label>
    </div>
    <button class="btn btn-soft btn-block" id="calSCodes" style="margin-top:14px">Kürzel zuordnen${openCodesOf(id).length ? ` (${openCodesOf(id).length} offen)` : ''}</button>
    <div class="btn-row"><button class="btn btn-line" id="calSRef">Neu laden</button><button class="btn btn-primary" id="calSSave">Speichern</button></div>
    <button class="btn btn-ghost btn-block" id="calSDel" style="margin-top:8px;color:var(--danger)">${CA.icon('trash', 'sm')}Kalender trennen</button></div>`, { title: '🗓️ ' + s.label });
  body.querySelector('#calSCodes').onclick = () => openCodes(id);
  body.querySelector('#calSSave').onclick = async () => {
    const L2 = loc(), s2 = L2.src.find(x => x.id === id); if(!s2) return CA.closeSheet();
    s2.label = (body.querySelector('#calSLabel').value.trim() || s2.label).slice(0, 30);
    s2.details = body.querySelector('#calSDet').checked; s2.inc = body.querySelector('#calSInc').checked;
    setLoc(L2); CA.closeSheet(); await saveMine(); CA.toast('Gespeichert');
  };
  body.querySelector('#calSRef').onclick = async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Lädt …';
    try{ await loadIcal(); }catch(err){ CA.toast('Der Kalender-Baustein lädt gerade nicht.'); b.disabled = false; b.textContent = 'Neu laden'; return; }
    const L2 = loc(), s2 = L2.src.find(x => x.id === id); const ok = await refreshOne(s2, L2); setLoc(L2);
    CA.closeSheet();
    if(ok){ await saveMine(); CA.toast('Frisch geladen'); } else { CA.rerender(); CA.toast(s2.err, 6000); }
  };
  body.querySelector('#calSDel').onclick = async () => {
    if(!(await CA.confirm(`„${esc(s.label)}“ trennen? ${esc(pn)} sieht die Zeiten dann nicht mehr.`, { ok: 'Trennen', danger: true, title: 'Kalender trennen' }))) return;
    const L2 = loc(); L2.src = L2.src.filter(x => x.id !== id); delete L2.full[id]; if(!L2.removed.includes(id)) L2.removed.push(id); setLoc(L2);
    await saveMine(); CA.toast('Getrennt');
  };
}
async function removeOther(id){
  const me = CA.me; const c = ((CA.state.calcache || {})[me.id] || {})[id]; if(!c) return;
  if(!(await CA.confirm(`„${esc(c.label || 'Kalender')}“ wurde auf einem anderen Gerät verbunden und frischt sich nur dort auf. Hier entfernen?`, { ok: 'Entfernen', danger: true, title: 'Kalender entfernen' }))) return;
  const L = loc(); if(!L.removed.includes(id)) L.removed.push(id); setLoc(L); await saveMine(); CA.toast('Entfernt');
}

/* ---------- Eigene Einträge ---------- */
function openEntry(id, dayMs){
  const x = id ? allEntries().find(e => e.id === id) : null;
  if(id && !x) return;
  const me = CA.me, p = CA.partner;
  let type = x ? x.type : 'homeoffice';
  const base = x ? x.start : dayMs || dayAt(0).getTime();
  const d0 = isoDay(base), dEnd = x && x.allDay ? isoDay(x.end - 1) : d0;
  const def = ENT_DEF[type] || ENT_DEF.sonstiges;
  const ad = x ? !!x.allDay : def[0];
  const from = x && !x.allDay ? timeVal(x.start) : def[1] || '09:00', to = x && !x.allDay ? timeVal(x.end) : def[2] || '17:00';
  let who = x ? x.memberId : me.id;
  const whoOpts = [[me.id, 'Ich']].concat(p ? [[p.id, nm(p)], ['both', 'Wir beide']] : []);
  const types = ['homeoffice', 'urlaub', 'arbeit', 'ruf', 'termin', 'sonstiges'];
  const cats = { homeoffice: 'ho', urlaub: 'urlaub', arbeit: 'arbeit', ruf: 'ruf', termin: 'termin', sonstiges: 'neutral' };
  const body = CA.openSheet(`<form class="cal-sheet" id="calFEnt" autocomplete="off">
    <div class="cal-types" role="radiogroup" aria-label="Art">${types.map(k => `<button type="button" class="chip cal-c-${cats[k]}" role="radio" data-t="${k}" aria-pressed="${k === type}">${ENTRY[k][0]} ${ENTRY[k][1]}</button>`).join('')}</div>
    ${whoOpts.length > 1 ? `<div class="field"><span class="label">Für wen?</span><div class="seg" id="calWho">${whoOpts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${v === who}">${esc(l)}</button>`).join('')}</div></div>` : ''}
    <label class="field"><span>Titel</span><input class="input" name="title" maxlength="50" value="${esc(x ? x.title : ENTRY[type][1])}" placeholder="z. B. Zahnarzt"></label>
    <label class="cal-tog" style="margin-top:14px"><span class="grow"><b>Ganztägig</b></span><input type="checkbox" class="toggle" name="ad" ${ad ? 'checked' : ''}></label>
    <div class="cal-two"><label class="field"><span id="calDLbl">${ad ? 'Von' : 'Datum'}</span><input class="input" type="date" name="d" value="${d0}" required></label>
      <label class="field" id="calToW"><span>Bis</span><input class="input" type="date" name="d2" value="${dEnd}"></label></div>
    <div class="cal-two" id="calTimes"><label class="field"><span>Von</span><input class="input" type="time" name="f" value="${from}"></label><label class="field"><span>Bis</span><input class="input" type="time" name="t" value="${to}"></label></div>
    <div class="btn-row"><button class="btn btn-primary btn-block" type="submit">${x ? 'Speichern' : 'Eintragen'} 💗</button></div>
    ${x ? `<div class="btn-row" style="margin-top:10px"><button type="button" class="btn btn-line btn-sm" id="calEExp">${CA.icon('share', 'sm')}In meinen Kalender</button><button type="button" class="btn btn-danger btn-sm" id="calEDel">${CA.icon('trash', 'sm')}Löschen</button></div>` : ''}
  </form>`, { title: x ? 'Eintrag bearbeiten' : '✏️ Neuer Eintrag' });
  const f = body.querySelector('#calFEnt');
  const adUi = () => { const a = f.ad.checked; body.querySelector('#calTimes').hidden = a; body.querySelector('#calToW').hidden = !a; body.querySelector('#calDLbl').textContent = a ? 'Von' : 'Datum'; };
  adUi(); f.ad.onchange = adUi;
  body.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    const old = ENTRY[type][1], k = b.dataset.t;
    if(!f.title.value.trim() || f.title.value.trim() === old) f.title.value = k === 'sonstiges' ? '' : ENTRY[k][1];
    type = k; body.querySelectorAll('[data-t]').forEach(c => c.setAttribute('aria-pressed', c.dataset.t === k));
    if(!x){ const df = ENT_DEF[k]; f.ad.checked = df[0]; if(df[1]){ f.f.value = df[1]; f.t.value = df[2]; } adUi(); }
    if(k === 'sonstiges') f.title.focus();
  });
  body.querySelectorAll('#calWho button').forEach(b => b.onclick = () => { who = b.dataset.v; body.querySelectorAll('#calWho button').forEach(c => c.setAttribute('aria-pressed', c === b)); });
  f.onsubmit = async e => {
    e.preventDefault();
    let s, en; const a = f.ad.checked;
    if(a){ s = toMs(f.d.value, '0:0'); const e2 = CA.fmt.parse(f.d2.value || f.d.value); e2.setDate(e2.getDate() + 1); en = e2.getTime(); }
    else { s = toMs(f.d.value, f.f.value); en = toMs(f.d.value, f.t.value); if(en <= s) en += DAY; }
    if(!(s > 0) || !(en > s)){ CA.toast('Bitte Datum und Zeit prüfen'); return; }
    const rec = Object.assign({}, x || {}, { memberId: who, type, title: f.title.value.trim().slice(0, 50) || ENTRY[type][1], start: s, end: en, allDay: a, by: me.id });
    CA.closeSheet();
    await CA.upsert('calentries', rec);
    CA.toast(x ? 'Gespeichert' : 'Eingetragen 💗');
  };
  if(x){
    body.querySelector('#calEExp').onclick = () => exportIcs(x);
    body.querySelector('#calEDel').onclick = async () => { if(await CA.confirm('Diesen Eintrag löschen?', { ok: 'Löschen', danger: true })){ await CA.remove('calentries', x.id); CA.toast('Gelöscht'); } };
  }
}

/* ---------- Date planen ---------- */
function ideaList(){
  let raw = [];
  try{ raw = CA.items('ideas'); }catch(e){ raw = []; }
  return (Array.isArray(raw) ? raw : []).filter(i => i && !i.done && !i.archived).map(i => ({ id: i.id, t: String(i.title || i.text || i.name || '').trim(), place: i.place || i.where || '' })).filter(i => i.t).slice(0, 20);
}
function openDate(id, s, e){
  const x = id ? allEntries().find(v => v.id === id) : null;
  if(id && !x) return;
  const me = CA.me, p = CA.partner;
  if(!x && (!s || !e)){ // Vorschlag: nächster freier Abend oder heute 19 Uhr
    const o = overview(); if(o.free){ s = o.free[0]; e = Math.min(o.free[1], o.free[0] + 3 * H); } else { s = Math.max(ceilQ(Date.now() + H), dayAt(0, 19).getTime()); e = s + 3 * H; }
  }
  if(!x && e - s > 4 * H) e = s + 3 * H;
  const S = x ? x.start : s, E = x ? x.end : e;
  const ideas = ideaList();
  const body = CA.openSheet(`<form class="cal-sheet" id="calFDate" autocomplete="off">
    <div class="center" style="margin:-6px 0 6px">${p ? `<span style="display:inline-flex;gap:0">${av(me)}<span style="font-size:20px;align-self:center;margin:0 4px">💗</span>${av(p)}</span>` : ''}</div>
    ${ideas.length && !x ? `<div class="field"><span class="label">Aus euren Ideen</span><div class="cal-ideas">${ideas.map(i => `<button type="button" class="chip" data-idea="${esc(i.id)}">${esc(i.t)}</button>`).join('')}</div></div>` : ''}
    <label class="field"><span>Was habt ihr vor?</span><input class="input" name="title" maxlength="50" required value="${esc(x ? x.title : '')}" placeholder="z. B. Pizza & Film, Spaziergang am Rhein"></label>
    <label class="field"><span>Tag</span><input class="input" type="date" name="d" value="${isoDay(S)}" required></label>
    <div class="cal-two"><label class="field"><span>Von</span><input class="input" type="time" name="f" value="${hm(S)}"></label><label class="field"><span>Bis</span><input class="input" type="time" name="t" value="${hm(E)}"></label></div>
    <label class="field"><span>Wo? <span class="faint">(optional)</span></span><input class="input" name="place" maxlength="50" value="${esc(x && x.place || '')}" placeholder="z. B. bei mir, Lieblings-Italiener"></label>
    <label class="field"><span>Notiz <span class="faint">(optional)</span></span><textarea class="textarea" name="note" maxlength="200" rows="2" style="min-height:70px" placeholder="Was mitbringen? Tisch reserviert?">${esc(x && x.note || '')}</textarea></label>
    <input type="hidden" name="idea" value="${esc(x && x.idea || '')}">
    <div class="btn-row"><button class="btn btn-primary btn-block" type="submit">${x ? 'Speichern' : 'Date eintragen'}</button></div>
    ${x ? `<div class="btn-row" style="margin-top:10px"><button type="button" class="btn btn-line btn-sm" id="calDExp">${CA.icon('share', 'sm')}In meinen Kalender</button><button type="button" class="btn btn-danger btn-sm" id="calDDel">${CA.icon('trash', 'sm')}Absagen</button></div>` : ''}
  </form>`, { title: x ? 'Date' : 'Date planen' });
  const f = body.querySelector('#calFDate');
  body.querySelectorAll('[data-idea]').forEach(b => b.onclick = () => {
    const i = ideas.find(v => v.id === b.dataset.idea); if(!i) return;
    f.title.value = i.t.slice(0, 50); if(i.place && !f.place.value) f.place.value = String(i.place).slice(0, 50); f.idea.value = i.id;
    body.querySelectorAll('[data-idea]').forEach(c => c.classList.toggle('on', c === b));
  });
  f.onsubmit = async ev => {
    ev.preventDefault();
    const title = f.title.value.trim(); if(!title){ f.title.focus(); CA.toast('Was habt ihr vor?'); return; }
    let s2 = toMs(f.d.value, f.f.value), e2 = toMs(f.d.value, f.t.value); if(e2 <= s2) e2 += DAY;
    if(!(s2 > 0)){ CA.toast('Bitte Datum prüfen'); return; }
    const rec = Object.assign({}, x || {}, { memberId: 'both', type: 'date', title: title.slice(0, 50), start: s2, end: e2, allDay: false,
      place: f.place.value.trim().slice(0, 50), note: f.note.value.trim().slice(0, 200), by: me.id });
    if(f.idea.value) rec.idea = f.idea.value;
    const btn = f.querySelector('button[type=submit]');
    CA.hearts(btn, 12);
    CA.closeSheet();
    await CA.upsert('calentries', rec);
    if(!x){ CA.notify(nm(me) + ' hat ein Date geplant', 'Details stehen im Kalender.', 'cal-date'); }
    CA.toast(x ? 'Gespeichert' : 'Date ist eingetragen 💞', 3000);
  };
  if(x){
    body.querySelector('#calDExp').onclick = () => exportIcs(x);
    body.querySelector('#calDDel').onclick = async () => { if(await CA.confirm('Dieses Date absagen? 🥺', { ok: 'Absagen', danger: true })){ await CA.remove('calentries', x.id); CA.toast('Abgesagt'); } };
  }
}

/* ---------- Nacht-Planer ---------- */
function openNight(dayMs){
  const me = CA.me, p = CA.partner; if(!p){ CA.toast('Dafür braucht es euch beide'); return; }
  const x = nightOf(dayMs); let sel = x ? x.where : null;
  const opts = [[me.id, av(me), 'bei ' + nm(me)], [p.id, av(p), 'bei ' + nm(p)], ['apart', '<span class="e">✌️</span>', 'getrennt'], ['other', '<span class="e">🧳</span>', 'zusammen unterwegs']];
  const note = x ? (x.where === 'other' ? (x.title === 'unterwegs' ? '' : x.title) : (x.note || '')) : '';
  const body = CA.openSheet(`<div class="cal-sheet"><p class="muted" style="margin:-8px 0 14px">${esc(dayLong(dayMs))}</p>
    <div class="cal-nopts" role="radiogroup" aria-label="Wo">${opts.map(([v, ic, l]) => `<button type="button" role="radio" data-v="${esc(v)}" aria-pressed="${v === sel}">${ic}<span>${esc(l)}</span></button>`).join('')}</div>
    <label class="field"><span>Notiz <span class="faint">(optional)</span></span><input class="input" id="calNNote" maxlength="60" placeholder="z. B. Hotel in Köln" value="${esc(note)}"></label>
    <div class="btn-row">${x ? `<button class="btn btn-line" id="calNDel">Entfernen</button>` : ''}<button class="btn btn-primary" id="calNSave">Speichern 🌙</button></div></div>`, { title: '🌙 Wo schlaft ihr?' });
  body.querySelectorAll('.cal-nopts button').forEach(b => b.onclick = () => { sel = b.dataset.v; body.querySelectorAll('.cal-nopts button').forEach(c => c.setAttribute('aria-pressed', c === b)); if(sel === 'other') body.querySelector('#calNNote').focus(); });
  body.querySelector('#calNSave').onclick = async () => {
    if(!sel){ CA.toast('Tipp kurz an, wo ihr seid'); return; }
    const n = body.querySelector('#calNNote').value.trim().slice(0, 60);
    const m = CA.memberById(sel);
    const title = sel === 'apart' ? 'getrennt' : sel === 'other' ? (n || 'unterwegs') : 'bei ' + nm(m);
    const s = new Date(dayMs); s.setHours(18, 0, 0, 0); const e = new Date(dayMs); e.setDate(e.getDate() + 1); e.setHours(8, 0, 0, 0);
    const rec = { id: nightId(dayMs), memberId: '', type: 'nacht', title, where: sel, start: s.getTime(), end: e.getTime(), allDay: false, by: me.id };
    if(n && sel !== 'other') rec.note = n;
    CA.closeSheet();
    if(x && x.id !== rec.id) await CA.remove('calentries', x.id);
    await CA.upsert('calentries', rec);
    CA.toast('🌙 ' + nightLabel(rec));
  };
  const del = body.querySelector('#calNDel');
  if(del) del.onclick = async () => { CA.closeSheet(); await CA.remove('calentries', x.id); CA.toast('Entfernt'); };
}

/* =====================================================================
   Kachel auf „Wir“
   ===================================================================== */
function homeCard(){
  memo = null;
  if(!CA.me) return '';
  const o = overview(), p = CA.partner;
  const hasCal = calsOf(CA.me).length || (p && calsOf(p).length);
  let main = '', ico = '<div class="cal-cd soft">💞</div>';
  if(!o.duo){
    if(hasCal) return '';
    main = `<b>Verbindet eure Kalender</b><p class="muted">Dann seht ihr auf einen Blick, wann ihr Zeit füreinander habt.</p>`;
  } else if(o.soonDate){
    main = `<b>${esc(tagName(new Date(o.soonDate.start)) || wdShort(o.soonDate.start))} ${hm(o.soonDate.start)}: ${esc(o.soonDate.title || 'Date')}</b><p class="muted">Euer nächstes Date</p>`;
  } else if(unknown(o.ppl).length){
    const tx = missTxt(unknown(o.ppl)); main = `<b>${esc(tx[0])}</b><p class="muted">${esc(tx[1])}</p>`;
  } else if(o.free){
    const tn = o.freeI === 0 ? 'Heute' : o.freeI === 1 ? 'Morgen' : wdShort(o.free[0]);
    main = `<b>${tn} ab ${hm(o.free[0])} habt ihr beide Zeit</b><p class="muted">frei bis ${hm(o.free[1])} Uhr · ${o.cnt} ${o.cnt === 1 ? 'freier Abend' : 'freie Abende'} diese Woche${nearTxt(o.ppl, o.free[0], o.free[1]) ? '<br>' + esc(nearTxt(o.ppl, o.free[0], o.free[1])) : ''}</p>`;
  } else if(hasCal){
    main = `<b>Diese Woche kein gemeinsamer freier Abend</b><p class="muted">Im Kalender siehst du kürzere freie Zeiten.</p>`;
  } else {
    main = `<b>Wann seht ihr euch?</b><p class="muted">Verbindet eure Kalender – dann seht ihr eure gemeinsame Zeit.</p>`;
  }
  let dateRow = '';
  const nd = o.nextDate;
  if(nd && !(o.soonDate && o.soonDate.id === nd.id)){
    const days = CA.fmt.daysBetween(CA.fmt.today(), nd.start);
    dateRow = `<div class="cal-hc-date"><span aria-hidden="true">💌</span><span class="grow">Nächstes Date: <b>${esc(nd.title || 'Date')}</b> · ${whenTxt(nd.start)}</span><span class="badge">${esc(CA.fmt.inDays(days))}</span></div>`;
  }
  if(o.soonDate){ const days = CA.fmt.daysBetween(CA.fmt.today(), o.soonDate.start); ico = `<div class="cal-cd"><b>${days === 0 ? '💗' : days}</b><span>${days === 0 ? 'heute' : days === 1 ? 'Tag' : 'Tage'}</span></div>`; }
  return `<div class="card card-tap" data-goto="calendar"><div class="card-title">${CA.icon('cal')}Wann sehen wir uns?</div>
    <div class="cal-hc">${ico}<div class="grow">${main}</div>${CA.icon('r')}</div>${dateRow}</div>`;
}

CA.register({ id: 'calendar', title: 'Kalender', icon: 'cal', order: 10, render, homeCard });
})();
