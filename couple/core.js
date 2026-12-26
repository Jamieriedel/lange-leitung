/* =====================================================================
   Couple-App – Kern (core.js)
   - Ende-zu-Ende-Verschlüsselung (AES-GCM 256, WebCrypto)
   - Sync-Schicht über den Friends-App-Worker (/group/<coupleId>)
   - Modul-System: window.CA (Doku: DEV.md)
   - Onboarding, Tab „Wir“, Tab „Mehr“, Push, PWA
   ===================================================================== */
(function(){
'use strict';

const WORKER_URL = 'https://lange-leitung-proxy.jamie-lee-riedel.workers.dev';
const VERSION = '1.1.0';
const POLL_MS = 8000;
const LS = 'ca.';
const RESERVED = ['meta','members','days','pings','settings'];
const COLORS = [['#ff8d8d','Rosé'],['#c98bbd','Mauve'],['#a7b8ff','Flieder'],['#ffb38a','Pfirsich'],['#86cfae','Mint'],['#b59cf0','Lavendel']];
const PING_EMOJIS = ['💗','😘','🤗','☕','🌙'];

/* ---------------- kleine Helfer ---------------- */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const ls = {
  get(k, d){ try{ const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(LS + k, JSON.stringify(v)); }catch(e){} },
  del(k){ try{ localStorage.removeItem(LS + k); }catch(e){} }
};
const icon = (n, cls) => `<svg class="i ${cls || ''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/* ---------------- Datum & Format (de-DE) ---------------- */
const pad = n => String(n).padStart(2, '0');
const fmt = {
  iso(d){ d = new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); },
  parse(s){ if(!s) return null; const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s); },
  today(){ const d = new Date(); d.setHours(0,0,0,0); return d; },
  daysBetween(a, b){ const A = new Date(a), B = new Date(b); A.setHours(12,0,0,0); B.setHours(12,0,0,0); return Math.round((B - A) / 864e5); },
  date(d, o){ return new Date(d).toLocaleDateString('de-DE', o || { day:'numeric', month:'long' }); },
  dateShort(d){ return new Date(d).toLocaleDateString('de-DE', { day:'2-digit', month:'2-digit' }); },
  dateLong(d){ return new Date(d).toLocaleDateString('de-DE', { weekday:'long', day:'numeric', month:'long' }); },
  weekday(d, long){ return new Date(d).toLocaleDateString('de-DE', { weekday: long ? 'long' : 'short' }); },
  time(d){ return new Date(d).toLocaleTimeString('de-DE', { hour:'2-digit', minute:'2-digit' }); },
  num(n){ return Number(n).toLocaleString('de-DE'); },
  rel(ts){
    const s = (Date.now() - ts) / 1000;
    if(s < 60) return 'gerade eben';
    if(s < 3600) return 'vor ' + Math.floor(s / 60) + ' Min.';
    if(s < 86400 && new Date(ts).getDate() === new Date().getDate()) return 'heute, ' + fmt.time(ts);
    const d = fmt.daysBetween(ts, Date.now());
    if(d === 1) return 'gestern, ' + fmt.time(ts);
    if(d < 7) return fmt.weekday(ts, true) + ', ' + fmt.time(ts);
    return fmt.date(ts);
  },
  inDays(n){ return n === 0 ? 'heute' : n === 1 ? 'morgen' : n === 2 ? 'übermorgen' : 'in ' + fmt.num(n) + ' Tagen'; }
};

/* ---------------- Base64 / Krypto ---------------- */
const te = new TextEncoder(), td = new TextDecoder();
function b64(u8){ let s = ''; for(let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(s){ return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
const b64u = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function unb64u(s){ s = s.replace(/-/g, '+').replace(/_/g, '/'); while(s.length % 4) s += '='; return unb64(s); }
const rand = n => crypto.getRandomValues(new Uint8Array(n));
async function sha256hex(str){ const h = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(str))); return Array.from(h, b => b.toString(16).padStart(2, '0')).join(''); }
async function deriveCode(keyB64u){ return (await sha256hex('couple:' + keyB64u)).slice(0, 32); }
async function importKey(keyB64u){ return crypto.subtle.importKey('raw', unb64u(keyB64u), { name:'AES-GCM' }, false, ['encrypt','decrypt']); }
// Envelope {v:1, iv, ct}. AAD bindet den Wert an Paar + Schlüsselnamen (kein Vertauschen von Keys möglich).
async function seal(cryptoKey, coupleId, name, value){
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name:'AES-GCM', iv, additionalData: te.encode(coupleId + '/' + name) }, cryptoKey, te.encode(JSON.stringify(value)));
  return { v:1, iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}
async function open(cryptoKey, coupleId, name, env){
  const pt = await crypto.subtle.decrypt({ name:'AES-GCM', iv: unb64(env.iv), additionalData: te.encode(coupleId + '/' + name) }, cryptoKey, unb64(env.ct));
  return JSON.parse(td.decode(pt));
}
const isEnvelope = x => x && typeof x === 'object' && x.v === 1 && typeof x.iv === 'string' && typeof x.ct === 'string';

/* ---------------- Sitzung & Speicher ---------------- */
const S = {
  id: null, key: null, code: null, ck: null, myId: null,
  state: {}, raw: {}, pending: {}, base: {}, wrote: {}, lock: {}, seq: 0, gone: false,
  sync: 'off', inFlight: null, lastOk: 0
};
function loadSession(){
  const c = ls.get('couple', null);
  if(!c || !c.id || !c.key) return false;
  S.id = c.id; S.key = c.key; S.code = c.code; S.myId = c.me || null;
  const cache = ls.get('cache', null);
  if(cache && cache.id === S.id){ S.state = cache.state || {}; S.raw = cache.raw || {}; }
  S.pending = ls.get('pending', {}) || {};
  const bases = ls.get('base', {}) || {};
  S.base = {}; Object.keys(S.state).forEach(k => { S.base[k] = S.pending[k] ? bases[k] : JSON.stringify(S.state[k]); });
  return true;
}
function persist(){
  ls.set('couple', { id: S.id, key: S.key, code: S.code, me: S.myId });
  ls.set('cache', { id: S.id, state: S.state, raw: S.raw });
  ls.set('pending', S.pending);
  const b = {}; Object.keys(S.pending).forEach(k => { if(S.base[k]) b[k] = S.base[k]; }); ls.set('base', b);
}
async function ensureKey(){ if(!S.ck) S.ck = await importKey(S.key); if(!S.code) S.code = await deriveCode(S.key); }

/* ---------------- Events ---------------- */
const listeners = {};
function on(ev, fn){ (listeners[ev] = listeners[ev] || []).push(fn); return () => off(ev, fn); }
function off(ev, fn){ listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); }
function emit(ev, data){ (listeners[ev] || []).slice().forEach(fn => { try{ fn(data); }catch(e){ console.error('[CA] listener', ev, e); } }); }

/* ---------------- Worker-API ---------------- */
function api(path, opts){
  opts = opts || {};
  const headers = Object.assign({ 'X-Group-Code': S.code || '' }, opts.headers || {});
  return fetch(WORKER_URL + path, Object.assign({}, opts, { headers }));
}
function setSync(s){ S.sync = s; const el = $('syncDot'); if(el){ el.dataset.s = s; el.setAttribute('aria-label', { ok:'Synchron', sync:'Synchronisiere …', off:'Offline', err:'Sync-Problem' }[s] || s); } }

/* ---------------- Merge-Helfer ---------------- */
const TOMB_TTL = 60 * 864e5;
// Arrays von {id, at, deleted?}: pro id gewinnt der neueste Stand (at). Tombstones > 60 Tage fliegen raus.
function mergeItems(a, b){
  const m = new Map();
  [].concat(a || [], b || []).forEach(x => {
    if(!x || x.id == null) return;
    const cur = m.get(x.id);
    if(!cur || (x.at || 0) >= (cur.at || 0)) m.set(x.id, x);
  });
  const now = Date.now();
  return Array.from(m.values()).filter(x => !(x.deleted && now - (x.at || 0) > TOMB_TTL));
}
// Beide Handys haben denselben Bereich geändert: Listen pro Eintrag mergen, Objekte pro Feld (nur was ich seit dem
// letzten Abgleich geändert habe, gewinnt), alles andere: lokaler Stand.
function resolve(server, local, baseJson){
  if(isItemArray(server) && isItemArray(local)) return mergeItems(server, local);
  const obj = x => x && typeof x === 'object' && !Array.isArray(x);
  if(!obj(server) || !obj(local)) return local;
  let base = {}; try{ base = JSON.parse(baseJson || '{}') || {}; }catch(e){}
  const out = Object.assign({}, server), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  new Set([...Object.keys(local), ...Object.keys(base)]).forEach(f => {
    if(same(local[f], base[f])) return;
    if(f in local) out[f] = local[f]; else delete out[f];
  });
  return out;
}
const isItemArray = v => Array.isArray(v) && v.every(x => x && typeof x === 'object' && 'id' in x);

/* ---------------- Sync ---------------- */
async function pull(){
  if(!S.id) return 'offline';
  if(S.inFlight) return S.inFlight;
  S.inFlight = (async () => {
    setSync('sync');
    try{
      await ensureKey();
      const sid = S.id, started = Date.now();
      const res = await api('/group/' + encodeURIComponent(S.id));
      if(res.status === 403){ setSync('err'); return 'locked'; }
      if(!res.ok){ setSync('off'); return 'offline'; }
      const data = await res.json();
      if(S.id !== sid) return 'offline'; // zwischendurch abgemeldet
      if(!data || !data.meta){ setSync('err'); if(S.myId) showGone(); return 'gone'; }
      S.gone = false;
      const changed = [];
      for(const k of Object.keys(data || {})){
        if(k === 'meta' || k[0] === '_') continue;
        const env = data[k];
        if(!isEnvelope(env) || S.raw[k] === env.ct || (S.wrote[k] || 0) >= started) continue; // eigene neuere Speicherung nicht zurückdrehen
        let val;
        try{ val = await open(S.ck, S.id, k, env); }catch(e){ console.warn('[CA] konnte', k, 'nicht entschlüsseln'); continue; }
        if((S.wrote[k] || 0) >= started) continue;
        S.state[k] = S.pending[k] ? resolve(val, S.state[k], S.base[k]) : val;
        S.raw[k] = env.ct; S.base[k] = JSON.stringify(val);
        changed.push(k);
      }
      S.lastOk = Date.now();
      persist();
      setSync('ok');
      if(changed.length) emit('change', changed);
      if(Object.keys(S.pending).length) await flush();
      return 'ok';
    }catch(e){ setSync('off'); return 'offline'; }
    finally{ S.inFlight = null; }
  })();
  return S.inFlight;
}
// Pro Bereich immer nur ein Schreibvorgang. X-Base sagt dem Server, auf welchem Stand die Änderung beruht:
// hat dein Schatz inzwischen gespeichert, kommt 409 zurück, wir mergen und versuchen es nochmal.
function pushKey(k){
  const run = (S.lock[k] || Promise.resolve()).then(() => doPush(k), () => doPush(k));
  S.lock[k] = run; return run;
}
async function doPush(k){
  if(!S.id || S.gone) return false;
  if(!S.pending[k]) return true; // schon mit einem früheren Schreibvorgang erledigt
  try{
    await ensureKey();
    for(let tries = 0; tries < 6; tries++){
      const sid = S.id, seq = S.pending[k], json = JSON.stringify(S.state[k]);
      const env = await seal(S.ck, S.id, k, S.state[k]);
      const res = await api('/group/' + encodeURIComponent(S.id) + '/' + k, {
        method: 'PUT', headers: { 'Content-Type':'application/json', 'X-Silent':'1', 'X-Base': (S.raw[k] || '').slice(0, 32) }, body: JSON.stringify(env)
      });
      if(S.id !== sid) return false;
      if(res.status === 409){
        const cur = (await res.json()).current;
        if(!isEnvelope(cur)){ S.raw[k] = ''; S.base[k] = undefined; continue; }
        const val = await open(S.ck, S.id, k, cur);
        S.state[k] = resolve(val, S.state[k], S.base[k]); S.raw[k] = cur.ct; S.base[k] = JSON.stringify(val);
        persist(); emit('change', [k]);
        continue;
      }
      if(res.status === 404){ showGone(); return false; }
      if(!res.ok){ setSync(res.status === 413 || res.status === 403 ? 'err' : 'off'); if(res.status === 413) toast('Euer Speicher ist voll. Räumt alte Einträge auf.'); return false; }
      S.raw[k] = env.ct; S.base[k] = json; S.wrote[k] = Date.now();
      if(S.pending[k] === seq) delete S.pending[k];
      persist();
      if(!Object.keys(S.pending).length) setSync('ok');
      if(!S.pending[k]) return true; // sonst: während des Speicherns kam noch etwas dazu
    }
    return false;
  }catch(e){ setSync('off'); return false; }
}
async function flush(){ let ok = true; for(const k of Object.keys(S.pending)) ok = (await pushKey(k)) && ok; return ok; }
function checkKey(k){ if(!/^[a-z]{1,32}$/.test(k)) throw new Error('[CA] Ungültiger Key "' + k + '" – nur a–z, max. 32 Zeichen'); if(k === 'meta') throw new Error('[CA] "meta" ist reserviert'); }
async function save(k, value){
  checkKey(k);
  S.state[k] = value; S.pending[k] = ++S.seq || 1; persist();
  emit('change', [k]);
  setSync('sync');
  return pushKey(k);
}
async function mergeSave(k, items){
  checkKey(k);
  await pull();
  return save(k, mergeItems(S.state[k] || [], items || []));
}
const items = k => (Array.isArray(S.state[k]) ? S.state[k] : []).filter(x => x && !x.deleted);
const upsert = (k, item) => { item = Object.assign({}, item); if(!item.id) item.id = uuid(); item.at = Date.now(); return mergeSave(k, [item]).then(() => item); };
const remove = (k, id) => mergeSave(k, [{ id, deleted: true, at: Date.now() }]);

/* ---------------- Mitglieder ---------------- */
const activeMembers = () => items('members');
const me = () => activeMembers().find(m => m.id === S.myId) || null;
const partner = () => activeMembers().find(m => m.id !== S.myId) || null;
const memberById = id => (S.state.members || []).find(m => m.id === id) || null;
const firstName = m => m ? String(m.name || '').trim() || '…' : '…';

/* ---------------- Maskottchen ---------------- */
const MASCOT_COLORS = { mo:'var(--mo)', pi:'var(--pi)', blu:'var(--blu)' };
// mascot('mo', {heart:true, color:'#ff8d8d', cls:'hop', size:80})
function mascot(w, o){
  o = o || {}; w = w || 'mo';
  const col = o.color || MASCOT_COLORS[w] || 'var(--mo)';
  const st = o.size ? ` style="width:${+o.size}px"` : '';
  const heart = o.heart ? `<g class="hold"><ellipse cx="31" cy="86" rx="7.5" ry="6" fill="${col}"/><ellipse cx="69" cy="86" rx="7.5" ry="6" fill="${col}"/>
    <ellipse cx="31" cy="86" rx="7.5" ry="6" fill="#3b1a2a" opacity=".1"/><ellipse cx="69" cy="86" rx="7.5" ry="6" fill="#3b1a2a" opacity=".1"/>
    <path class="heart" d="M50 101c-11-7.6-16.5-13.2-16.5-19.3 0-4.6 3.4-8 7.6-8 3.6 0 6.9 2.3 8.9 5.6 2-3.3 5.3-5.6 8.9-5.6 4.2 0 7.6 3.4 7.6 8 0 6.1-5.5 11.7-16.5 19.3z" fill="#e4416f" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M41 80.5a4 4 0 0 1 4-3" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".8"/></g>` : '';
  return `<span class="mascot ${o.cls || ''}" data-w="${esc(w)}" aria-hidden="true"${st}><svg viewBox="0 0 100 112"><path d="M4 124V50a46 46 0 0 1 92 0v74z" fill="${col}"/>
    <ellipse cx="20" cy="61" rx="7.5" ry="4.6" fill="#ff4f7e" opacity=".28"/><ellipse cx="80" cy="61" rx="7.5" ry="4.6" fill="#ff4f7e" opacity=".28"/>
    <g class="eyes"><circle cx="35" cy="44" r="12.5" fill="#fff"/><circle cx="65" cy="44" r="12.5" fill="#fff"/><circle cx="36" cy="45" r="7" fill="#2a1220"/><circle cx="64" cy="45" r="7" fill="#2a1220"/>
    <circle cx="38.6" cy="42" r="2.3" fill="#fff"/><circle cx="66.6" cy="42" r="2.3" fill="#fff"/></g>
    <path d="M44 61q6 5.2 12 0" stroke="#2a1220" stroke-width="3.4" fill="none" stroke-linecap="round"/>${heart}</svg></span>`;
}
const memberMascot = (m, o) => mascot(m && m.mascot || 'mo', Object.assign({ color: m && m.color }, o || {}));

/* ---------------- Toast, Sheet, Herzen ---------------- */
let toastT = null;
function toast(msg, ms){ const t = $('toast'); if(!t) return; t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms || 2600); }
let sheetClose = null;
function openSheet(html, o){
  o = o || {};
  const wrap = $('sheetWrap'), body = $('sheetBody');
  $('sheetTitle').textContent = o.title || '';
  body.innerHTML = html;
  wrap.classList.add('open'); wrap.setAttribute('aria-hidden', 'false');
  sheetClose = o.onClose || null;
  $('sheet').scrollTop = 0;
  return body;
}
function closeSheet(){
  const wrap = $('sheetWrap'); if(!wrap.classList.contains('open')) return;
  wrap.classList.remove('open'); wrap.setAttribute('aria-hidden', 'true');
  const f = sheetClose; sheetClose = null; if(f) try{ f(); }catch(e){}
}
const sheetOpen = () => $('sheetWrap').classList.contains('open');
function confirmSheet(text, o){
  o = o || {};
  return new Promise(res => {
    let done = false; const fin = v => { if(done) return; done = true; res(v); };
    const b = openSheet(`<p class="muted" style="font-size:17px">${text}</p><div class="btn-row" style="margin-top:22px">
      <button class="btn btn-line" data-no>${esc(o.cancel || 'Abbrechen')}</button><button class="btn ${o.danger ? 'btn-danger' : 'btn-primary'}" data-yes>${esc(o.ok || 'Okay')}</button></div>`,
      { title: o.title || 'Sicher?', onClose: () => fin(false) });
    b.querySelector('[data-yes]').onclick = () => { fin(true); closeSheet(); };
    b.querySelector('[data-no]').onclick = () => closeSheet();
  });
}
function hearts(at, n, list){
  let x = innerWidth / 2, y = innerHeight / 2;
  if(at && at.getBoundingClientRect){ const r = at.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
  else if(at && 'x' in at){ x = at.x; y = at.y; }
  const em = list || ['💗','💕','💖','❤️','💞'];
  for(let i = 0; i < (n || 9); i++){
    const h = document.createElement('span'); h.className = 'fly-heart'; h.textContent = em[i % em.length];
    h.style.left = x + 'px'; h.style.top = y + 'px';
    h.style.setProperty('--dx', (Math.random() * 180 - 90) + 'px'); h.style.setProperty('--dy', (110 + Math.random() * 160) + 'px'); h.style.setProperty('--rot', (Math.random() * 60 - 30) + 'deg');
    h.style.animationDelay = (i * 55) + 'ms'; h.style.fontSize = (18 + Math.random() * 16) + 'px';
    document.body.appendChild(h); setTimeout(() => h.remove(), 1800 + i * 55);
  }
  if(navigator.vibrate) try{ navigator.vibrate(18); }catch(e){}
}

/* ---------------- Push & Notify ---------------- */
async function notify(title, body, tag){
  if(!S.id || !partner()) return false;
  try{
    const r = await api('/group/' + encodeURIComponent(S.id) + '/notify', { method:'POST', headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ from: S.myId, title: String(title || '').slice(0, 60), body: String(body || '').slice(0, 140), tag: tag || 'ca' }) });
    return r.ok;
  }catch(e){ return false; }
}
const pushOn = () => !!S.id && ls.get('push.' + S.id, 0) === 1;
async function enablePush(){
  try{
    const perm = await Notification.requestPermission();
    if(perm !== 'granted'){ toast('Mitteilungen nicht erlaubt'); renderMore(); return; }
    const reg = await navigator.serviceWorker.ready;
    const key = (await (await fetch(WORKER_URL + '/push/key')).text()).trim();
    let sub = await reg.pushManager.getSubscription();
    if(!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
    const r = await api('/push/' + encodeURIComponent(S.id), { method:'PUT', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ member: S.myId, sub: sub.toJSON() }) });
    if(!r.ok) throw new Error(r.status);
    ls.set('push.' + S.id, 1); toast('Mitteilungen sind an 💌');
  }catch(e){ toast('Mitteilungen ließen sich nicht einschalten'); }
  renderMore();
}
async function disablePush(){
  try{ await api('/push/' + encodeURIComponent(S.id) + '/' + encodeURIComponent(S.myId), { method:'DELETE' }); }catch(e){}
  ls.del('push.' + S.id); toast('Mitteilungen aus'); renderMore();
}

/* ---------------- Modul-Registry ---------------- */
const modules = [];
function register(m){
  if(!m || !m.id || (m.tab !== false && typeof m.render !== 'function')) throw new Error('[CA] register braucht {id, title, render}');
  if(modules.some(x => x.id === m.id)) return;
  modules.push(Object.assign({ order: 50, icon: 'sparkle' }, m));
  modules.sort((a, b) => a.order - b.order);
  if(appBuilt) buildApp();
}
const iconHtml = ic => /^\s*</.test(ic || '') ? ic : icon(ic || 'sparkle');

/* =====================================================================
   UI
   ===================================================================== */
const root = () => $('root');
let appBuilt = false, activeTab = 'home';

/* ---------- Onboarding ---------- */
const peek = (html, cls) => `<div class="peek ${cls || ''}">${html}</div>`;
function onbStage(){
  return `<div class="stage"><span class="float" style="left:14%;top:22%">💗</span><span class="float" style="right:16%;top:16%;animation-delay:-2s">✨</span><span class="float" style="left:46%;top:10%;animation-delay:-4s;font-size:15px">💕</span>
    ${mascot('mo', { heart: true, cls:'sway' })}${mascot('pi', { cls:'sway' })}</div>`;
}
const lockNote = `<div class="lock-note">${icon('lock')}<span>Ende-zu-Ende verschlüsselt. Nur ihr zwei könnt lesen, was ihr hier teilt – nicht mal der Server.</span></div>`;
function showOnb(html){ appBuilt = false; document.body.classList.add('no-tabs'); root().innerHTML = `<div class="onb">${html}</div>`; window.scrollTo(0, 0); }
const backBtn = to => `<button class="btn btn-ghost btn-sm back" data-onb="${to}">${icon('l', 'sm')}Zurück</button>`;

function onbWelcome(){
  if(isIOS && isStandalone){ // Home-Bildschirm-App hat einen eigenen Speicher und startet leer
    showOnb(`${onbStage()}
      <h1>Fast <em>da</em>.</h1>
      <p class="lead">Hast du die Couple-App schon in Safari eingerichtet? Dann kopier dort auf der Startseite deinen Link und füg ihn hier einmal ein.</p>
      <div class="actions">
        <button class="btn btn-primary btn-block" data-onb="paste">${icon('link', 'sm')}Meinen Link einfügen</button>
        <button class="btn btn-line btn-block" data-onb="create">Neues Paar starten</button>
      </div>${lockNote}`);
    return;
  }
  showOnb(`${onbStage()}
    <h1>Nur ihr <em>zwei</em>.</h1>
    <p class="lead">Euer kleiner gemeinsamer Ort: Liebes-Pings, wichtige Tage, Kalender, Listen und Zyklus – alles an einem Platz.</p>
    ${lockNote}
    <div class="actions">
      <button class="btn btn-primary btn-block" data-onb="create">${icon('heart', 'sm')}Neues Paar starten</button>
      <button class="btn btn-line btn-block" data-onb="paste">Ich hab eine Einladung</button>
    </div>`);
}
function onbCreate(){
  showOnb(`${backBtn('welcome')}
    <div class="hstack" style="margin-bottom:14px">${peek(mascot('mo'), 'sm')}<h1 style="margin:0;font-size:32px">Hallo, ihr zwei</h1></div>
    <p class="lead" style="margin-bottom:22px">Erzähl kurz, wer ihr seid. Alles lässt sich später ändern.</p>
    <form id="fCreate" autocomplete="off">
      <label class="field"><span>Dein Name</span><input class="input" name="me" required maxlength="40" placeholder="z. B. Jamie" autocomplete="given-name"></label>
      <label class="field"><span>Name deines Schatzes <span class="faint">(optional)</span></span><input class="input" name="partner" maxlength="40" placeholder="z. B. Vivi"></label>
      <label class="field"><span>Zusammen seit <span class="faint">(optional)</span></span><input class="input" type="date" name="since" max="${fmt.iso(new Date())}"></label>
      <div class="actions"><button class="btn btn-primary btn-block" type="submit">Los geht's ${'💞'}</button></div>
    </form>`);
  const f = $('fCreate');
  f.onsubmit = async e => {
    e.preventDefault();
    const name = f.me.value.trim(); if(!name){ toast('Wie heißt du?'); return; }
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Einen Moment …';
    const ok = await createCouple(name, f.partner.value.trim(), f.since.value);
    if(!ok){ btn.disabled = false; btn.textContent = "Los geht's 💞"; toast('Keine Verbindung. Versuch es gleich nochmal.'); return; }
    onbInvite(true);
  };
}
function onbPaste(){
  showOnb(`${backBtn('welcome')}
    <div class="hstack" style="margin-bottom:14px">${peek(mascot('pi'), 'sm')}<h1 style="margin:0;font-size:32px">Einladung öffnen</h1></div>
    <p class="lead" style="margin-bottom:22px">Öffne am besten direkt den Link, den du bekommen hast. Oder füg ihn hier ein.</p>
    <form id="fPaste"><label class="field"><span>Einladungslink</span><input class="input" name="link" inputmode="url" placeholder="https://…#c=…"></label>
    ${navigator.clipboard && navigator.clipboard.readText ? `<button class="btn btn-soft btn-block" type="button" id="btnClip">${icon('link', 'sm')}Aus der Zwischenablage</button>` : ''}
    <div class="actions"><button class="btn btn-primary btn-block" type="submit">Weiter</button></div></form>`);
  const f = $('fPaste');
  if($('btnClip')) $('btnClip').onclick = async () => { try{ f.link.value = await navigator.clipboard.readText(); f.requestSubmit(); }catch(e){ toast('Bitte halte das Feld gedrückt und tipp auf „Einsetzen“'); f.link.focus(); } };
  f.onsubmit = e => { e.preventDefault(); const p = parseInvite(f.link.value); if(!p){ toast('Das sieht nicht nach einer Einladung aus'); return; } handleInvite(p.id, p.key, p.pack); };
}
function inviteLink(){ return location.origin + location.pathname + '#c=' + S.id + '~' + S.key; }
function inviteBlock(){
  return `<div class="invite-box"><div class="qrbox" id="qrBox"><div style="aspect-ratio:1;display:grid;place-items:center" class="faint tiny">QR-Code lädt …</div></div>
    <div class="linkbox"><code>${esc(inviteLink())}</code><button class="btn btn-soft btn-sm" data-ca="copy">${icon('link', 'sm')}Kopieren</button></div>
    ${navigator.share ? `<button class="btn btn-primary btn-block" style="margin-top:12px" data-ca="share">${icon('share', 'sm')}Einladung senden</button>` : ''}</div>`;
}
async function drawQR(el){
  if(!el) return;
  try{
    if(typeof qrcode === 'undefined') await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/qrcode.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    const q = qrcode(0, 'M'); q.addData(inviteLink()); q.make();
    el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }catch(e){ el.innerHTML = '<p class="tiny muted" style="padding:20px">QR-Code lädt gerade nicht. Nimm den Link.</p>'; }
}
function onbInvite(fresh){
  const p = S.state.settings && S.state.settings.partnerName;
  showOnb(`${peek(mascot('mo', { heart: true, cls: 'hop' }))}
    <h1 class="center" style="font-size:32px">${fresh ? 'Fast geschafft!' : 'Einladen'}</h1>
    <p class="lead center" style="margin-bottom:20px">Schick ${p ? esc(p) : 'deinem Schatz'} diesen Link oder lass den QR-Code scannen. Darin steckt euer geheimer Schlüssel – teil ihn nur mit ${p ? esc(p) : 'ihr oder ihm'}.</p>
    ${inviteBlock()}
    <div class="actions"><button class="btn btn-line btn-block" data-onb="app">Weiter zur App</button></div>`);
  drawQR($('qrBox'));
}
function onbError(title, text){
  showOnb(`${peek(mascot('blu'))}<h1 class="center" style="font-size:30px">${esc(title)}</h1><p class="lead center">${esc(text)}</p>
    <div class="actions"><button class="btn btn-primary btn-block" data-onb="welcome">Zum Start</button></div>`);
}
async function onbJoin(){
  const ms = activeMembers();
  if(ms.length >= 2){
    showOnb(`${onbStage()}<h1 style="font-size:32px">Hier sind schon zwei 💞</h1>
      <p class="lead">In diesem Paar sind schon ${esc(ms[0].name)} und ${esc(ms[1].name)}. Bist du eine*r davon und auf einem neuen Gerät?</p>
      <div class="actions">${ms.map(m => `<button class="btn btn-line btn-block" data-ca-claim="${esc(m.id)}">Ich bin ${esc(m.name)}</button>`).join('')}
      <button class="btn btn-ghost btn-block" data-onb="cancel">Abbrechen</button></div>`);
    return;
  }
  const creator = ms[0];
  const hint = (S.state.settings && S.state.settings.partnerName) || '';
  showOnb(`${onbStage()}
    <h1 style="font-size:34px">${creator ? esc(creator.name) + ' hat dich eingeladen' : 'Du bist eingeladen'} 💌</h1>
    <p class="lead" style="margin-bottom:20px">Wie dürfen wir dich nennen?</p>
    <form id="fJoin" autocomplete="off"><label class="field"><span>Dein Name</span><input class="input" name="me" required maxlength="40" value="${esc(hint)}" placeholder="Dein Vorname"></label>
    ${lockNote}
    <div class="actions"><button class="btn btn-primary btn-block" type="submit">Zusammen loslegen 💞</button><button type="button" class="btn btn-ghost btn-block" data-onb="cancel">Abbrechen</button></div></form>`);
  const f = $('fJoin');
  f.onsubmit = async e => {
    e.preventDefault(); const name = f.me.value.trim(); if(!name){ toast('Wie heißt du?'); return; }
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    await pull();
    if(activeMembers().length >= 2){ btn.disabled = false; onbJoin(); return; }
    const others = activeMembers(), used = others.map(m => m.color);
    const color = (COLORS.find(c => !used.includes(c[0])) || COLORS[1])[0];
    S.myId = uuid();
    const ok = await mergeSave('members', [{ id: S.myId, name, color, mascot: others.some(m => m.mascot === 'mo') ? 'pi' : 'mo', joined: Date.now(), at: Date.now() }]);
    if(!ok){ btn.disabled = false; toast('Keine Verbindung. Versuch es gleich nochmal.'); return; }
    persist();
    notify('💞 ' + name + ' ist jetzt dabei', 'Ihr seid verbunden. Schön, dass ihr da seid!', 'join');
    buildApp(); setTimeout(() => hearts(null, 14), 350);
    toast('Willkommen, ' + name + ' 💗');
  };
}

/* ---------- Paar anlegen / beitreten ---------- */
async function createCouple(name, partnerName, since){
  try{
    S.id = 'c-' + b64u(rand(12));
    S.key = b64u(rand(32));
    S.code = await deriveCode(S.key); S.ck = await importKey(S.key);
    S.state = {}; S.raw = {}; S.pending = {}; S.base = {}; S.wrote = {}; S.lock = {}; S.gone = false;
    const r = await api('/group/' + encodeURIComponent(S.id) + '/meta', { method:'PUT', headers:{ 'Content-Type':'application/json', 'X-Silent':'1' }, body: JSON.stringify({ name:'couple', code: S.code }) });
    if(!r.ok) throw new Error(r.status);
    S.myId = uuid();
    S.state.members = [{ id: S.myId, name, color: COLORS[0][0], mascot: 'mo', joined: Date.now(), at: Date.now() }];
    S.state.settings = { since: since || '', partnerName: partnerName || '', created: Date.now() };
    S.pending = { members: 1, settings: 1 };
    persist();
    const ok = await flush();
    return ok;
  }catch(e){ S.id = S.key = S.code = S.ck = S.myId = null; return false; }
}
// Einladung: #c=<id>~<schlüssel>   Umzug (nur eigene Geräte): #c=<id>~<schlüssel>~<paket>
function parseInvite(str){
  const m = String(str || '').match(/#?c=(c-[A-Za-z0-9_-]{4,62})~([A-Za-z0-9_-]{43})(?:~([A-Za-z0-9_-]+))?/);
  if(!m) return null;
  let pack = null;
  if(m[3]) try{ pack = JSON.parse(td.decode(unb64u(m[3]))); }catch(e){}
  return { id: m[1], key: m[2], pack: pack && typeof pack === 'object' && pack.m ? pack : null };
}
// Was nur auf diesem Handy liegt (private Kalender-Links, privater Zyklus-Schlüssel), muss beim Umzug mit.
const MOVE_KEYS = () => ['cal.' + S.id, 'cycle.pk.' + S.id];
function moveLink(){
  const x = {}; MOVE_KEYS().forEach(k => { try{ const v = localStorage.getItem(LS + k); if(v) x[k] = v; }catch(e){} });
  return inviteLink() + '~' + b64u(te.encode(JSON.stringify({ m: S.myId, x })));
}
function importPack(pack){
  MOVE_KEYS().forEach(k => { const v = pack.x && pack.x[k]; if(typeof v === 'string') try{ localStorage.setItem(LS + k, v); }catch(e){} });
}
async function handleInvite(id, key, pack){
  history.replaceState(null, '', location.pathname + location.search);
  if(S.id === id && S.myId && me()){ if(pack && pack.m === S.myId){ importPack(pack); location.reload(); return; } toast('Ihr seid schon verbunden 💗'); buildApp(); return; }
  if(S.id && S.id !== id && S.myId){
    showOnb(`${peek(mascot('blu'))}<h1 class="center" style="font-size:30px">Anderes Paar öffnen?</h1>
      <p class="lead center">Dieses Gerät ist schon mit einem Paar verbunden. Wenn du weitermachst, wird die Verbindung hier gelöscht (eure Daten bleiben für deinen Schatz erhalten).</p>
      <div class="actions"><button class="btn btn-primary btn-block" id="swYes">Ja, wechseln</button><button class="btn btn-line btn-block" data-onb="app">Lieber nicht</button></div>`);
    $('swYes').onclick = () => { wipeLocal(); handleInvite(id, key, pack); };
    return;
  }
  S.id = id; S.key = key; S.ck = null; S.code = null; S.state = {}; S.raw = {}; S.pending = {}; S.base = {}; S.wrote = {}; S.lock = {}; S.gone = false; S.myId = null;
  showOnb(`<div style="margin:auto;text-align:center">${peek(mascot('pi', { heart: true, cls: 'hop' }))}<p class="muted" style="margin-top:16px">Einladung wird geöffnet …</p></div>`);
  const st = await pull();
  if(st === 'locked'){ wipeLocal(); onbError('Der Link passt nicht', 'Bitte deinen Schatz, dir die Einladung nochmal zu schicken.'); return; }
  if(st === 'offline'){ wipeLocal(); onbError('Keine Verbindung', 'Prüf dein Internet und öffne den Link nochmal.'); return; }
  if(st === 'gone' || !S.state.members){ wipeLocal(); onbError('Paar nicht gefunden', 'Diese Einladung ist leer oder abgelaufen. Lass dir einen neuen Link schicken.'); return; }
  if(pack && activeMembers().some(m => m.id === pack.m)){ S.myId = pack.m; importPack(pack); persist(); ls.set('welcomeBack', 1); location.reload(); return; }
  onbJoin();
}
function showGone(){
  if(S.gone) return; S.gone = true; closeSheet();
  showOnb(`${peek(mascot('blu'))}<h1 class="center" style="font-size:30px">Euer Bereich ist weg</h1>
    <p class="lead center">Auf dem Server gibt es dieses Paar nicht mehr. Wahrscheinlich hat es eine*r von euch endgültig gelöscht.</p>
    <div class="actions"><button class="btn btn-line btn-block" id="gRetry">Nochmal prüfen</button><button class="btn btn-danger btn-block" id="gWipe">Auch von diesem Handy löschen</button></div>`);
  $('gRetry').onclick = () => location.reload();
  $('gWipe').onclick = () => { wipeLocal(); onbWelcome(); };
}
function resetMem(){ S.id = S.key = S.code = S.ck = S.myId = null; S.state = {}; S.raw = {}; S.pending = {}; S.base = {}; S.wrote = {}; S.lock = {}; S.gone = false; S.inFlight = null; }
function wipeLocal(){
  try{ Object.keys(localStorage).filter(k => k.startsWith(LS)).forEach(k => localStorage.removeItem(k)); }catch(e){}
  resetMem();
}

/* ---------- App-Gerüst ---------- */
function tabs(){ return [{ id:'home', title:'Wir', icon:'heart' }]  .concat(modules.filter(m => m.tab !== false).map(m => ({ id: m.id, title: m.title, icon: m.icon }))).concat([{ id:'more', title:'Mehr', icon:'more' }]); }
function buildApp(){
  document.body.classList.remove('no-tabs');
  const t = tabs();
  if(!t.some(x => x.id === activeTab)) activeTab = 'home';
  root().innerHTML = `<header class="app-head"><h1 id="headTitle"></h1><button class="sync" id="syncDot" data-s="${S.sync}" aria-label="Sync">${'<i></i>'}</button></header>
    <main class="panes">${t.map(x => `<section class="pane" id="pane-${esc(x.id)}" data-tab="${esc(x.id)}"></section>`).join('')}</main>
    <nav class="tabbar" aria-label="Bereiche"><div class="tabbar-in">${t.map(x => `<button class="tab" data-goto="${esc(x.id)}" aria-label="${esc(x.title)}"><span class="ti">${iconHtml(x.icon)}</span><span>${esc(x.title)}</span></button>`).join('')}</div></nav>`;
  appBuilt = true;
  go(activeTab, true);
}
function go(id, force){
  if(!appBuilt) return;
  if(!$('pane-' + id)) id = 'home';
  const changed = activeTab !== id; activeTab = id; ls.set('tab', id);
  document.querySelectorAll('.tab').forEach(b => { const on = b.dataset.goto === id; b.classList.toggle('active', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('active', p.dataset.tab === id));
  const t = tabs().find(x => x.id === id);
  $('headTitle').textContent = t.title;
  if(changed || force) { renderPane(id); window.scrollTo(0, 0); }
  emit('tab', id);
}
function renderPane(id){
  const el = $('pane-' + id); if(!el) return;
  if(id === 'home') return renderHome();
  if(id === 'more') return renderMore();
  const m = modules.find(x => x.id === id); if(!m) return;
  try{ m.render(el, CA); }catch(e){ console.error('[CA] Modul', id, e); el.innerHTML = `<div class="card empty">${mascot('blu')}<h3>Hoppla</h3><p>Dieser Bereich hatte gerade einen Schluckauf.</p></div>`; }
}
function typingIn(el){ const a = document.activeElement; return !!(el && a && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); }

/* ---------- Tab „Wir“ ---------- */
function greeting(){ const h = new Date().getHours(); return h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 17 ? 'Hallo' : h < 22 ? 'Guten Abend' : 'Gute Nacht'; }
function upcomingDays(){
  const today = fmt.today(), out = [];
  items('days').forEach(d => {
    const base = fmt.parse(d.date); if(!base || isNaN(base)) return;
    let next = new Date(base);
    if(d.yearly){ next = new Date(today.getFullYear(), base.getMonth(), base.getDate()); if(next < today) next.setFullYear(next.getFullYear() + 1); }
    else if(next < today) return;
    const years = d.yearly ? next.getFullYear() - base.getFullYear() : 0;
    out.push({ id: d.id, name: d.name, emoji: d.emoji || (d.yearly ? '🎂' : '📌'), date: next, days: fmt.daysBetween(today, next), years, src: d });
  });
  const since = S.state.settings && fmt.parse(S.state.settings.since);
  if(since && !isNaN(since)){
    let next = new Date(today.getFullYear(), since.getMonth(), since.getDate()); if(next < today) next.setFullYear(next.getFullYear() + 1);
    const yrs = next.getFullYear() - since.getFullYear();
    if(yrs > 0) out.push({ id:'_anniv', name: yrs + '. Jahrestag', emoji:'💍', date: next, days: fmt.daysBetween(today, next), virtual: true });
    const together = fmt.daysBetween(since, today), nextHundred = (Math.floor(together / 100) + 1) * 100;
    const nd = new Date(since); nd.setDate(nd.getDate() + nextHundred);
    if(nextHundred % 365 !== 0) out.push({ id:'_h', name: fmt.num(nextHundred) + ' Tage zusammen', emoji:'✨', date: nd, days: nextHundred - together, virtual: true });
  }
  return out.sort((a, b) => a.days - b.days);
}
function renderHome(){
  const el = $('pane-home'); if(!el) return;
  if(typingIn(el)) return;
  const m = me(), p = partner(), set = S.state.settings || {};
  const since = fmt.parse(set.since), together = since && !isNaN(since) ? fmt.daysBetween(since, fmt.today()) : null;
  const pings = items('pings');
  const lastIn = pings.filter(x => x.from !== S.myId).sort((a, b) => b.at - a.at)[0];
  const lastOut = pings.filter(x => x.from === S.myId).sort((a, b) => b.at - a.at)[0];
  const ups = upcomingDays(), next = ups[0];
  const emo = ls.get('pingEmoji', '💗');
  const pName = p ? firstName(p) : (set.partnerName || 'dein Schatz');

  const slots = modules.filter(x => typeof x.homeCard === 'function').map(x => {
    let h = ''; try{ h = x.homeCard(CA) || ''; }catch(e){ console.error('[CA] homeCard', x.id, e); }
    return `<section class="home-slot" data-mod="${esc(x.id)}">${h}</section>`;
  }).join('');

  el.innerHTML = `
    <div class="card card-hero hero">
      <p class="hi">${greeting()}, ${esc(firstName(m))} ✨</p>
      <h2>${esc(firstName(m))}<span class="amp"> & </span>${esc(p ? firstName(p) : (set.partnerName || '…'))}</h2>
      ${together != null && together >= 0 ? `<p class="since">Zusammen seit <b>${fmt.num(together)}</b> ${together === 1 ? 'Tag' : 'Tagen'} 💞</p>` : `<p class="since"><button class="btn btn-soft btn-sm" data-ca="since">${icon('heart', 'sm')}Seit wann seid ihr zusammen?</button></p>`}
      <div class="duo"><button data-ca="boop" aria-label="${esc(firstName(m))}">${memberMascot(m || { mascot:'mo', color: COLORS[0][0] }, { heart: true })}</button><span class="mid" aria-hidden="true">💗</span>
        <button data-ca="boop" aria-label="${esc(pName)}">${p ? memberMascot(p) : mascot('pi', { color: 'color-mix(in srgb,var(--pi) 45%,transparent)' })}</button></div>
    </div>

    ${isIOS && !isStandalone && !ls.get('iosHintOff', 0) ? `<div class="card card-soft" style="margin-top:14px"><div class="install-hint">${mascot('blu', { size: 46 })}<div class="grow"><b>So wird's eine richtige App</b></div>
      <button class="sheet-x" data-ca="iosoff" aria-label="Hinweis ausblenden">${icon('x', 'sm')}</button></div>
      <ol class="small muted" style="margin:10px 0 14px;padding-left:20px;display:grid;gap:6px"><li>Unten deinen Link kopieren.</li><li>In Safari auf <b>Teilen</b> ${icon('share', 'sm')} und „<b>Zum Home-Bildschirm</b>“ tippen.</li><li>Die neue App öffnen und den Link einfügen.</li></ol>
      <button class="btn btn-primary btn-block" data-ca="movecopy">${icon('link', 'sm')}Meinen Link kopieren</button>
      <p class="tiny faint" style="margin-top:10px">Dieser Link ist nur für dich. Danach bekommst du auch Liebes-Pings als Mitteilung.</p></div>` : ''}

    ${!p ? `<div class="card card-tap invite-cta" data-ca="invite" style="margin-top:14px">${mascot('blu', { heart: true })}<div class="grow"><b>Lade ${esc(pName)} ein</b><p class="small muted">Erst zu zweit wird's richtig schön. Link oder QR-Code teilen.</p></div>${icon('r')}</div>` : ''}

    <div class="card" style="margin-top:14px">
      <div class="card-title">${icon('heart')}Liebes-Ping</div>
      <div class="ping-card">
        <button class="ping-btn" data-ca="ping" aria-label="Liebes-Ping an ${esc(pName)} senden">${esc(emo)}</button>
        <div class="grow">
          <b>${p ? 'Schick ' + esc(pName) + ' ein kleines Herz' : 'Sobald ' + esc(pName) + ' dabei ist, kannst du hier pingen'}</b>
          <p class="small muted" style="margin-top:2px">${lastIn ? `${esc(firstName(memberById(lastIn.from)))} hat ${esc(fmt.rel(lastIn.at))} an dich gedacht ${esc(lastIn.emoji || '💗')}` : lastOut ? `Dein letzter Ping: ${esc(fmt.rel(lastOut.at))}` : 'Ein Tipp – und auf dem anderen Handy kommt ein Herz an.'}</p>
        </div>
      </div>
      <div class="ping-emojis" role="group" aria-label="Ping-Emoji wählen">${PING_EMOJIS.map(e => `<button data-ca-emoji="${e}" aria-pressed="${e === emo}" aria-label="${e}">${e}</button>`).join('')}</div>
    </div>

    <div class="card card-tap" data-ca="days" style="margin-top:14px">
      <div class="card-title">${icon('gift')}Wichtige Tage<span class="end">${icon('plus', 'sm')}</span></div>
      ${next ? `<div class="countdown"><div class="cd-num">${next.days === 0 ? '<b>🎉</b><span>heute</span>' : `<b>${fmt.num(next.days)}</b><span>${next.days === 1 ? 'Tag' : 'Tage'}</span>`}</div>
        <div class="grow"><b style="font-size:17px">${esc(next.emoji)} ${esc(next.name)}${next.years > 0 ? ` <span class="badge">${next.years}.</span>` : ''}</b><p class="small muted">${esc(fmt.dateLong(next.date))} · ${esc(fmt.inDays(next.days))}</p></div></div>
        ${ups.slice(1, 3).map(d => `<div class="between small" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)"><span>${esc(d.emoji)} ${esc(d.name)}</span><span class="muted">${esc(fmt.inDays(d.days))}</span></div>`).join('')}`
      : `<div class="hstack">${mascot('pi', { size: 46 })}<p class="small muted grow">Jahrestag, Geburtstage, euer erstes Date – trag sie ein und ich zähle für euch runter.</p></div>`}
    </div>

    ${slots}

    ${!(isIOS && !isStandalone && !ls.get('iosHintOff', 0)) && p && !ls.get('linkSaved', 0) ? `<div class="card card-soft" style="margin-top:14px"><div class="card-title">${icon('lock')}Einmal sichern</div>
      <p class="small muted">Nur euer Link öffnet eure Daten. Verliert ihr beide die Handys, kann sie sonst niemand wiederherstellen. Leg ihn z. B. in deine Notizen oder deinen Passwort-Manager.</p>
      <div class="btn-row" style="margin-top:14px"><button class="btn btn-ghost btn-sm" data-ca="savedlater">Schon gemacht</button><button class="btn btn-primary btn-sm" data-ca="savelink">Link kopieren</button></div></div>` : ''}
    <p class="center tiny faint" style="margin-top:22px">${icon('lock', 'sm')} Ende-zu-Ende verschlüsselt</p>`;
}
async function sendPing(btn){
  const p = partner();
  if(!p){ openInvite(); return; }
  const now = Date.now();
  if(now - (sendPing.last || 0) < 2500){ hearts(btn, 4); return; }
  sendPing.last = now;
  const emoji = ls.get('pingEmoji', '💗');
  hearts(btn, 10, [emoji, '💕', '💖', emoji]);
  btn.classList.remove('hop'); void btn.offsetWidth;
  const ping = { id: uuid(), from: S.myId, at: now, emoji };
  await pull();
  await save('pings', mergeItems(S.state.pings || [], [ping]).filter(x => !x.deleted).sort((a, b) => b.at - a.at).slice(0, 30));
  const ok = await notify(emoji + ' ' + firstName(me()) + ' denkt an dich', 'Tipp, um zurückzupingen.', 'ping');
  toast(ok ? 'Ping an ' + firstName(p) + ' ist unterwegs ' + emoji : 'Ping gespeichert ' + emoji);
}
function checkIncomingPings(){
  const seen = ls.get('seenPing', 0);
  const inc = items('pings').filter(x => x.from !== S.myId && x.at > seen).sort((a, b) => b.at - a.at)[0];
  if(!inc) return;
  ls.set('seenPing', inc.at);
  if(!seen) return; // beim ersten Laden nicht feiern
  if(Date.now() - inc.at < 10 * 60e3){ hearts(null, 12, [inc.emoji || '💗', '💕', '💖']); toast((inc.emoji || '💗') + ' ' + firstName(memberById(inc.from)) + ' denkt an dich', 3600); }
}

/* ---------- Wichtige Tage (Editor) ---------- */
function openDays(){
  const list = items('days').slice().sort((a, b) => String(a.date).slice(5).localeCompare(String(b.date).slice(5)));
  const b = openSheet(`
    ${list.length ? `<ul class="list">${list.map(d => `<li><button class="row" data-day="${esc(d.id)}"><span class="row-ico">${esc(d.emoji || (d.yearly ? '🎂' : '📌'))}</span>
      <span class="row-main"><b>${esc(d.name)}</b><span class="row-sub">${esc(fmt.date(fmt.parse(d.date), { day:'numeric', month:'long', year:'numeric' }))}${d.yearly ? ' · jedes Jahr' : ''}</span></span><span class="row-end">${icon('pen', 'sm')}</span></button></li>`).join('')}</ul>`
    : `<div class="empty" style="padding-top:8px">${mascot('mo', { heart: true })}<h3>Noch keine Tage</h3><p>Jahrestag, Geburtstage, Urlaub – ich zähle runter.</p></div>`}
    <button class="btn btn-primary btn-block" style="margin-top:16px" data-new-day>${icon('plus', 'sm')}Tag hinzufügen</button>`, { title: 'Wichtige Tage' });
  b.querySelector('[data-new-day]').onclick = () => editDay(null);
  b.querySelectorAll('[data-day]').forEach(x => x.onclick = () => editDay(list.find(d => d.id === x.dataset.day)));
}
function editDay(d){
  const EM = ['🎂','💍','💐','✈️','🏠','🎄','🥂','📌'];
  d = d || { name:'', date:'', yearly: true, emoji: '🎂' };
  const b = openSheet(`<form id="fDay" autocomplete="off">
    <label class="field"><span>Was ist das für ein Tag?</span><input class="input" name="name" maxlength="50" required value="${esc(d.name)}" placeholder="z. B. Vivis Geburtstag"></label>
    <label class="field"><span>Datum</span><input class="input" type="date" name="date" required value="${esc(d.date)}"></label>
    <div class="field"><span>Symbol</span><div class="chips" id="dayEm">${EM.map(e => `<button type="button" class="chip" aria-pressed="${e === d.emoji}" data-e="${e}">${e}</button>`).join('')}</div></div>
    <label class="field between" style="margin-top:18px"><span style="margin:0">Jedes Jahr wiederholen</span><input type="checkbox" class="toggle" name="yearly" ${d.yearly ? 'checked' : ''}></label>
    <div class="btn-row" style="margin-top:24px">${d.id ? `<button type="button" class="btn btn-danger" data-del>${icon('trash', 'sm')}Löschen</button>` : ''}<button class="btn btn-primary" type="submit">Speichern</button></div></form>`,
    { title: d.id ? 'Tag bearbeiten' : 'Neuer Tag' });
  let emoji = d.emoji || '🎂';
  b.querySelectorAll('#dayEm .chip').forEach(c => c.onclick = () => { emoji = c.dataset.e; b.querySelectorAll('#dayEm .chip').forEach(x => x.setAttribute('aria-pressed', x === c)); });
  const f = b.querySelector('#fDay');
  f.onsubmit = async e => { e.preventDefault(); if(!f.name.value.trim() || !f.date.value) return;
    await upsert('days', { id: d.id, name: f.name.value.trim(), date: f.date.value, yearly: f.yearly.checked, emoji }); toast('Gespeichert 💗'); openDays(); };
  const del = b.querySelector('[data-del]');
  if(del) del.onclick = async () => { await remove('days', d.id); toast('Gelöscht'); openDays(); };
}

/* ---------- Einladung & Profil ---------- */
function openInvite(){
  const b = openSheet(`<p class="muted" style="margin-bottom:16px">Der Link enthält euren geheimen Schlüssel. Teil ihn nur mit deinem Schatz.</p>${inviteBlock()}`, { title: 'Einladen 💌' });
  drawQR(b.querySelector('#qrBox'));
}
async function copyText(t, msg){
  try{ await navigator.clipboard.writeText(t); toast(msg, 4000); }
  catch(e){ const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try{ document.execCommand('copy'); toast(msg, 4000); }catch(_){ toast('Kopieren ging nicht'); } ta.remove(); }
}
const copyInvite = () => copyText(inviteLink(), 'Link kopiert 💌');
function openMove(){
  const b = openSheet(`<p class="muted">Mit diesem Link bist du auf einem anderen Gerät sofort wieder du, mit deinen Kalendern und deinem privaten Zyklus-Schlüssel.</p>
    <div class="card card-soft" style="margin:16px 0"><b>Nur für dich</b><p class="small muted">Schick ihn niemandem, auch nicht deinem Schatz. Für deinen Schatz gibt es den Einladungslink.</p></div>
    <button class="btn btn-primary btn-block" data-ca="movecopy2">${icon('link', 'sm')}Meinen Link kopieren</button>
    <p class="hint">Schick ihn dir z. B. per AirDrop oder leg ihn kurz in deine Notizen. Auf dem neuen Gerät öffnen oder einfügen.</p>`, { title: 'Auf ein anderes Gerät' });
  b.querySelector('[data-ca=movecopy2]').onclick = e => { e.stopPropagation(); copyText(moveLink(), 'Dein Link ist kopiert 🔐'); };
}
async function eraseAll(){
  if(!await confirmSheet('Alles wird <b>für euch beide</b> vom Server gelöscht: Kalender, Zyklus, Listen, Rezepte, Nachrichten. Das lässt sich nicht rückgängig machen.', { title: 'Alles endgültig löschen?', ok: 'Weiter', danger: true })) return;
  if(!await confirmSheet('Wirklich alles löschen? Auch ' + esc(partner() ? firstName(partner()) : 'dein Schatz') + ' verliert dann alle Daten.', { title: 'Letzte Frage', ok: 'Endgültig löschen', danger: true })) return;
  let ok = false; try{ ok = (await api('/group/' + encodeURIComponent(S.id), { method: 'DELETE' })).ok; }catch(e){}
  if(!ok){ toast('Das hat nicht geklappt. Bist du online?', 4000); return; }
  wipeLocal(); onbWelcome(); toast('Alles gelöscht.');
}
async function shareInvite(){
  try{ await navigator.share({ title: 'Couple-App', text: '💌 ' + firstName(me()) + ' lädt dich in eure Couple-App ein:', url: inviteLink() }); }catch(e){}
}
function editSince(){
  const set = S.state.settings || {};
  const b = openSheet(`<form id="fSince"><label class="field"><span>Zusammen seit</span><input class="input" type="date" name="since" max="${fmt.iso(new Date())}" value="${esc(set.since || '')}"></label>
    <p class="hint">Daraus zähle ich eure Tage und erinnere an den Jahrestag.</p><button class="btn btn-primary btn-block" style="margin-top:20px">Speichern</button></form>`, { title: 'Euer Tag 💞' });
  const f = b.querySelector('#fSince');
  f.onsubmit = async e => { e.preventDefault(); await save('settings', Object.assign({}, S.state.settings || {}, { since: f.since.value })); closeSheet(); toast('Gespeichert 💗'); };
}
function editName(){
  const m = me(); if(!m) return;
  const b = openSheet(`<form id="fName"><label class="field"><span>Dein Name</span><input class="input" name="n" maxlength="40" required value="${esc(m.name)}"></label>
    <button class="btn btn-primary btn-block" style="margin-top:20px">Speichern</button></form>`, { title: 'Wie heißt du?' });
  const f = b.querySelector('#fName');
  f.onsubmit = async e => { e.preventDefault(); const n = f.n.value.trim(); if(!n) return; await upsert('members', Object.assign({}, m, { name: n })); closeSheet(); toast('Gespeichert'); };
}

/* ---------- Tab „Mehr“ ---------- */
function renderMore(){
  const el = $('pane-more'); if(!el || !appBuilt) return;
  if(typingIn(el)) return;
  const m = me(), p = partner(), set = S.state.settings || {};
  let pushRow;
  if(isIOS && !isStandalone) pushRow = `<p class="small muted">Leg die App erst auf den Home-Bildschirm (Safari → Teilen → „Zum Home-Bildschirm“). Danach kannst du hier Mitteilungen einschalten.</p>`;
  else if(!pushSupported()) pushRow = `<p class="small muted">Mitteilungen gehen in diesem Browser leider nicht.</p>`;
  else if(Notification.permission === 'denied') pushRow = `<p class="small muted">Mitteilungen sind blockiert. Erlaube sie in den Geräte-Einstellungen für diese App.</p>`;
  else pushRow = `<label class="between"><span><b>Liebes-Pings & Neuigkeiten</b><span class="row-sub">Nur allgemeine Texte – nie Inhalte.</span></span><input type="checkbox" class="toggle" data-ca="push" ${pushOn() ? 'checked' : ''} aria-label="Mitteilungen"></label>`;

  el.innerHTML = `
    <div class="card profile">${memberMascot(m, { heart: true })}<div class="grow"><p class="tiny muted">Das bist du</p><b style="font-size:20px" class="serif">${esc(firstName(m))}</b></div>
      <button class="btn btn-soft btn-sm" data-ca="name">${icon('pen', 'sm')}Ändern</button></div>
    <div class="card" style="margin-top:14px"><div class="card-title">Deine Farbe</div>
      <div class="swatches">${COLORS.map(c => `<button class="swatch" style="background:${c[0]}" data-ca-color="${c[0]}" aria-label="${c[1]}" aria-pressed="${!!m && m.color === c[0]}"></button>`).join('')}</div></div>

    <h3 class="section-title">Ihr zwei</h3>
    <ul class="list">
      <li>${p ? `<div class="row"><span class="row-ico" style="background:transparent">${memberMascot(p, { size: 34 })}</span><span class="row-main"><b>${esc(p.name)}</b><span class="row-sub">dabei seit ${esc(fmt.date(p.joined || p.at, { day:'numeric', month:'long', year:'numeric' }))}</span></span><span class="row-end">💗</span></div>`
        : `<button class="row" data-ca="invite"><span class="row-ico">💌</span><span class="row-main"><b>${esc(set.partnerName || 'Dein Schatz')} fehlt noch</b><span class="row-sub">Einladung senden</span></span><span class="row-end">${icon('r', 'sm')}</span></button>`}</li>
      <li><button class="row" data-ca="since"><span class="row-ico">💞</span><span class="row-main"><b>Zusammen seit</b><span class="row-sub">${set.since ? esc(fmt.date(fmt.parse(set.since), { day:'numeric', month:'long', year:'numeric' })) : 'Noch nicht eingetragen'}</span></span><span class="row-end">${icon('r', 'sm')}</span></button></li>
      <li><button class="row" data-ca="days"><span class="row-ico">${icon('gift', 'sm')}</span><span class="row-main"><b>Wichtige Tage</b><span class="row-sub">${items('days').length} eingetragen</span></span><span class="row-end">${icon('r', 'sm')}</span></button></li>
      <li><button class="row" data-ca="invite"><span class="row-ico">${icon('qr', 'sm')}</span><span class="row-main"><b>Einladungslink & QR-Code</b><span class="row-sub">Für deinen Schatz</span></span><span class="row-end">${icon('r', 'sm')}</span></button></li>
      <li><button class="row" data-ca="move"><span class="row-ico">📲</span><span class="row-main"><b>Auf ein anderes Gerät</b><span class="row-sub">Dein persönlicher Umzugslink</span></span><span class="row-end">${icon('r', 'sm')}</span></button></li>
    </ul>

    <h3 class="section-title">Mitteilungen</h3>
    <div class="card">${pushRow}</div>

    <h3 class="section-title">Privatsphäre</h3>
    <div class="card card-soft"><div class="hstack" style="align-items:flex-start">${icon('lock')}<p class="small muted grow">Alles, was ihr hier eintragt, wird auf euren Handys verschlüsselt (AES-256). Der Server speichert nur Datensalat. Der Schlüssel steckt nur im Einladungslink – ohne ihn kann niemand mitlesen, auch wir nicht.</p></div></div>

    <a class="card family card-tap" href="../" style="margin-top:14px;display:flex">${mascot('mo', { size: 40 })}<div class="grow"><b>Teil der Friends-App-Familie</b><p class="small muted">Gemeinsame Zeit mit der ganzen Clique finden</p></div>${icon('r')}</a>

    <button class="btn btn-danger btn-block" style="margin-top:26px" data-ca="logout">${icon('logout', 'sm')}Abmelden & Daten auf diesem Gerät löschen</button>
    <button class="btn btn-ghost btn-block" style="margin-top:8px;color:var(--danger)" data-ca="erase">Alles endgültig vom Server löschen</button>
    <p class="center tiny faint" style="margin-top:16px">Couple-App ${VERSION} · mit 💗 gemacht</p>`;
}
async function logout(){
  const ok = await confirmSheet('Die Verbindung und alle Daten werden <b>nur auf diesem Gerät</b> gelöscht. Dein Schatz behält alles.<br><br><b>Vorher sichern:</b> Unter „Auf ein anderes Gerät“ findest du deinen persönlichen Link. Nur mit ihm kommen auch deine Kalender-Links und deine privaten Zyklus-Notizen zurück.', { title: 'Abmelden?', ok: 'Abmelden', danger: true });
  if(!ok) return;
  if(pushOn()) try{ await api('/push/' + encodeURIComponent(S.id) + '/' + encodeURIComponent(S.myId), { method:'DELETE' }); }catch(e){}
  wipeLocal(); onbWelcome(); toast('Abgemeldet. Bis bald 💗');
}

/* ---------- Klick-Delegation (Kern) ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-onb],[data-goto],[data-ca],[data-ca-emoji],[data-ca-color],[data-ca-claim],[data-close-sheet]');
  if(!t) { if(e.target.id === 'sheetWrap') closeSheet(); return; }
  if(t.dataset.closeSheet !== undefined) return closeSheet();
  if(t.dataset.onb){
    const v = t.dataset.onb;
    if(v === 'welcome') return onbWelcome();
    if(v === 'create') return onbCreate();
    if(v === 'paste') return onbPaste();
    if(v === 'app') return S.id && S.myId ? buildApp() : onbWelcome();
    if(v === 'cancel'){ wipeLocal(); return onbWelcome(); }
  }
  if(t.dataset.goto){ e.preventDefault(); return go(t.dataset.goto); }
  if(t.dataset.caClaim){ S.myId = t.dataset.caClaim; persist(); buildApp(); toast('Willkommen zurück, ' + firstName(me()) + ' 💗'); return; }
  if(t.dataset.caEmoji){ ls.set('pingEmoji', t.dataset.caEmoji); renderHome(); return; }
  if(t.dataset.caColor){ const m = me(); if(m) upsert('members', Object.assign({}, m, { color: t.dataset.caColor })).then(() => {}); return; }
  const a = t.dataset.ca;
  if(a === 'ping') return sendPing(t);
  if(a === 'days') return openDays();
  if(a === 'invite') return openInvite();
  if(a === 'copy') return copyInvite();
  if(a === 'share') return shareInvite();
  if(a === 'since') return editSince();
  if(a === 'name') return editName();
  if(a === 'logout') return logout();
  if(a === 'movecopy') return copyText(moveLink(), 'Dein Link ist kopiert. Jetzt „Zum Home-Bildschirm“ 📲');
  if(a === 'move') return openMove();
  if(a === 'savelink'){ copyText(inviteLink(), 'Kopiert. Jetzt sicher ablegen 🔐'); ls.set('linkSaved', 1); setTimeout(renderHome, 400); return; }
  if(a === 'savedlater'){ ls.set('linkSaved', 1); renderHome(); return; }
  if(a === 'erase') return eraseAll();
  if(a === 'iosoff'){ ls.set('iosHintOff', 1); renderHome(); return; }
  if(a === 'boop'){ const m = t.querySelector('.mascot'); if(m){ m.classList.remove('hop'); void m.offsetWidth; m.classList.add('hop'); } hearts(t, 3); return; }
});
document.addEventListener('change', e => {
  if(e.target.dataset && e.target.dataset.ca === 'push'){ e.target.checked ? enablePush() : disablePush(); }
});
document.addEventListener('keydown', e => { if(e.key === 'Escape' && sheetOpen()) closeSheet(); });
document.addEventListener('click', e => { if(e.target.closest && e.target.closest('#syncDot')){ pull().then(s => toast(s === 'ok' ? 'Alles synchron 💗' : s === 'locked' ? 'Zugriff verweigert' : 'Gerade offline – ich versuch\'s weiter')); } });

/* ---------- Re-Render bei Änderungen ---------- */
on('change', keys => {
  if(!appBuilt) return;
  if(!me() && S.myId && keys.includes('members') && activeMembers().length){ /* wurde entfernt? */ }
  if(keys.includes('pings')) checkIncomingPings();
  if(activeTab === 'home') renderHome();
  else if(activeTab === 'more') { if(keys.some(k => ['members','settings','days'].includes(k))) renderMore(); }
  else { const el = $('pane-' + activeTab); if(!typingIn(el) && !sheetOpen()) renderPane(activeTab); }
});

/* ---------- Polling ---------- */
setInterval(() => { if(S.id && S.myId && !S.gone && document.visibilityState === 'visible') pull(); }, POLL_MS);
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible' && S.id && S.myId) pull(); });
window.addEventListener('focus', () => { if(S.id && S.myId) pull(); });
window.addEventListener('online', () => { if(S.id && S.myId) pull(); });

/* ---------- Start ---------- */
async function boot(){
  if('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
  const had = loadSession();
  activeTab = ls.get('tab', 'home');
  const inv = parseInvite(location.hash);
  if(/^#g=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); // Push-Links vom Worker
  if(inv){ if(had) { try{ await ensureKey(); }catch(e){} } return handleInvite(inv.id, inv.key, inv.pack); }
  if(!had){ return onbWelcome(); }
  if(!S.myId){ await pull(); return onbJoin(); }
  try{ await ensureKey(); }catch(e){}
  buildApp();
  if(ls.get('welcomeBack', 0)){ ls.del('welcomeBack'); toast('Willkommen zurück, ' + firstName(me()) + ' 💗'); }
  const st = await pull();
  if(st === 'locked') toast('Zugriff verweigert – stimmt der Einladungslink noch?', 5000);
  checkIncomingPings();
}

/* =====================================================================
   Öffentliche API: window.CA (siehe DEV.md)
   ===================================================================== */
const CA = window.CA = {
  version: VERSION,
  get state(){ return S.state; },
  get me(){ return me(); },
  get partner(){ return partner(); },
  get members(){ return activeMembers(); },
  get coupleId(){ return S.id; },
  get activeTab(){ return activeTab; },
  memberById, firstName,
  save, mergeSave, mergeItems, items, upsert, remove, pull, refresh: pull,
  on, off,
  toast, openSheet, closeSheet, confirm: confirmSheet, hearts,
  esc, uuid, fmt, icon, mascot, memberMascot,
  notify,
  go, register,
  rerender(){ if(appBuilt) renderPane(activeTab); },
  proxyUrl(url){ return WORKER_URL + '/?url=' + encodeURIComponent(url); },
  WORKER_URL, COLORS: COLORS.map(c => c[0]), RESERVED_KEYS: RESERVED.slice()
};
// Module laden mit defer NACH dem Kern: erst starten, wenn alle registriert sind (sonst geht der zuletzt offene Tab verloren)
if(document.readyState !== 'complete') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);
})();
