/* Couple-App – Zyklusdaten aus anderen Apps lesen (läuft komplett auf dem Handy, nichts wird hochgeladen).
   window.CAImport.read(file, {today, password}) → {source, days:{iso: ''|leicht|mittel|stark}, ranges:[{s,e|null}], skipped, bad}
   window.CAImport.text(text, {today})          → dasselbe für eingefügte Daten
   window.CAImport.periods(result, {today, per}) → [{date, end|null, est}]
   Formate: Clue (measurements.json, .cluedata), Flo (operationalData.cycles), Apple Health (export.xml), CSV, Datumsliste.
   Fehler sind Error-Objekte mit .code: 'password' | 'badpassword' | 'unknown' | 'empty' */
(function(){
'use strict';
const DAY = 864e5;
const err = (code, msg) => Object.assign(new Error(msg || code), { code });
const toN = iso => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY);
const toIso = n => new Date(n * DAY).toISOString().slice(0, 10);
const p2 = n => String(n).padStart(2, '0');
function mk(y, m, d){
  y = +y; m = +m; d = +d; if(y < 100) y += 2000;
  const iso = y + '-' + p2(m) + '-' + p2(d);
  return y >= 1970 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && toIso(toN(iso)) === iso ? iso : null;
}
const isoOf = v => { const m = typeof v === 'string' && /^(\d{4})-(\d{2})-(\d{2})/.exec(v); return m ? mk(m[1], m[2], m[3]) : null; };

const RANK = { '': 0, leicht: 1, mittel: 2, stark: 3 };
function box(today, source){ return { today, source, days: {}, ranges: [], skipped: 0, bad: 0 }; }
function addDay(R, iso, flow){
  if(!iso || iso > R.today){ R.bad++; return; }
  if(!(iso in R.days) || RANK[flow] > RANK[R.days[iso]]) R.days[iso] = flow;
}
function word(o){   // Stärke aus Wörtern; null = keine Blutung bzw. nur Schmierblutung
  const t = String(o == null ? '' : o).toLowerCase();
  if(/none|^no$|^nein$|^0$|false|keine|spotting|schmier/.test(t)) return null;
  if(/heavy|stark|very/.test(t)) return 'stark';
  if(/medium|mittel|moderate|normal/.test(t)) return 'mittel';
  if(/light|leicht|schwach/.test(t)) return 'leicht';
  return '';
}

/* ---------- JSON ---------- */
function floCycles(v, depth){   // Liste mit period_start_date irgendwo in der Datei
  if(!v || typeof v !== 'object' || depth > 5) return null;
  if(Array.isArray(v)) return v.some(x => x && typeof x === 'object' && x.period_start_date) ? v : null;
  for(const k of Object.keys(v)){ const r = floCycles(v[k], depth + 1); if(r) return r; }
  return null;
}
function readJson(j, today){
  if(Array.isArray(j) && j.some(x => x && typeof x === 'object' && x.type && x.date)){
    const R = box(today, 'Clue');
    j.forEach(x => {
      if(!x || typeof x !== 'object') return;
      if(x.type !== 'period'){ R.skipped++; return; }
      const v = Array.isArray(x.value) ? x.value[0] : x.value, f = word(v && typeof v === 'object' ? v.option : v);
      if(f === null) R.skipped++; else addDay(R, isoOf(x.date), f);
    });
    return R;
  }
  if(j && Array.isArray(j.data) && j.data.some(x => x && x.day)){
    const R = box(today, 'Clue');
    j.data.forEach(x => { if(!x || typeof x.period !== 'string'){ R.skipped++; return; } const f = word(x.period); if(f === null) R.skipped++; else addDay(R, isoOf(x.day), f); });
    return R;
  }
  const cyc = floCycles(j, 0);
  if(cyc){
    const R = box(today, 'Flo');
    cyc.forEach(c => {
      const s = isoOf(c && c.period_start_date); if(!s || s > today){ R.bad++; return; }
      let e = isoOf(c.period_end_date); if(e && e < s) e = s;
      if(e && toN(e) - toN(s) > 14){ e = toIso(toN(s) + 14); R.bad++; }
      const open = !e || e >= today; if(e && e > today) e = today;
      R.ranges.push({ s, e: open && toN(today) - toN(s) < 10 ? null : e });
      let it = {}; try{ it = typeof c.period_intensity === 'string' ? JSON.parse(c.period_intensity) : c.period_intensity || {}; }catch(_){}
      Object.keys(it || {}).forEach(k => { const f = { 1: 'leicht', 2: 'mittel', 3: 'stark' }[it[k]], n = toN(s) + (+k); if(f && e && n <= toN(e)) R.days[toIso(n)] = f; });
    });
    return R;
  }
  throw err('unknown');
}

/* ---------- Apple Health (export.xml kann mehrere hundert MB groß sein → stückweise lesen) ---------- */
async function readHealth(stream, today){
  const R = box(today, 'Apple Health'), rd = stream.getReader(), dec = new TextDecoder();
  let buf = '';
  const scan = last => {
    const re = /<Record\b[^>]*?HKCategoryTypeIdentifierMenstrualFlow[^>]*>/g; let m;
    while((m = re.exec(buf))){
      const at = k => { const r = new RegExp('\\b' + k + '="([^"]*)"').exec(m[0]); return r ? r[1] : ''; };
      const f = word(at('value').replace(/^.*(MenstrualFlow|VaginalBleeding)/, ''));
      if(f === null){ R.skipped++; continue; }
      const s = isoOf(at('startDate')), e = isoOf(at('endDate')) || s;
      if(!s){ R.bad++; continue; }
      for(let n = toN(s), i = 0; n <= toN(e) && i < 15; n++, i++) addDay(R, toIso(n), f);
    }
    if(!last){ const c = buf.lastIndexOf('<'); buf = c >= 0 ? buf.slice(c) : ''; if(buf.length > 65536) buf = ''; }
  };
  for(;;){ const { done, value } = await rd.read(); if(done) break; buf += dec.decode(value, { stream: true }); if(buf.length > 262144) scan(false); }
  buf += dec.decode(); scan(true);
  return R;
}

/* ---------- CSV und Datumsliste ---------- */
const MON = { jan: 1, feb: 2, 'mär': 3, mae: 3, mar: 3, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
function datesIn(line){
  const out = [];
  const re = /(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})|(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})(?!\d)|(\d{1,2})\.?\s+(jan|feb|mär|mae|mar|apr|mai|may|jun|jul|aug|sep|okt|oct|nov|dez|dec)[a-zä]*\.?\s+(\d{4})/gi;
  let m; while((m = re.exec(line))){
    const iso = m[1] ? mk(m[1], m[2], m[3]) : m[4] ? mk(m[6], m[5], m[4]) : mk(m[9], MON[m[8].toLowerCase()], m[7]);
    if(iso) out.push(iso);
  }
  return out;
}
function cells(line, sep){
  const out = []; let c = '', q = false;
  for(let i = 0; i < line.length; i++){ const ch = line[i];
    if(q){ if(ch === '"'){ if(line[i + 1] === '"'){ c += '"'; i++; } else q = false; } else c += ch; }
    else if(ch === '"') q = true; else if(ch === sep){ out.push(c); c = ''; } else c += ch; }
  out.push(c); return out.map(x => x.trim());
}
function readText(text, today, strict){
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if(!lines.length) throw err('empty');
  const sep = [';', '\t', ','].find(s => lines[0].split(s).length > 1);
  if(sep && !datesIn(lines[0]).length){
    const h = cells(lines[0], sep).map(x => x.toLowerCase());
    const di = h.findIndex(x => /date|datum|^tag$|^day$/.test(x)), si = h.findIndex(x => /start|beginn/.test(x)), ei = h.findIndex(x => /end/.test(x));
    const drip = h.indexOf('bleeding.value'), fi = drip >= 0 ? drip : h.findIndex(x => /period|flow|bleed|blut|menstr/.test(x) && !/start|beginn|end|date|datum/.test(x));
    const at = v => datesIn(v || '')[0] || null;
    if(si >= 0 && (ei >= 0 || fi < 0)){
      const R = box(today, 'CSV');
      lines.slice(1).forEach(l => { const c = cells(l, sep), s = at(c[si]), e = ei >= 0 ? at(c[ei]) : null; if(!s || s > today){ R.bad++; return; }
        R.ranges.push({ s, e: e && e >= s && toN(e) - toN(s) <= 14 ? (e > today ? today : e) : null }); });
      return R;
    }
    if(di >= 0 && fi >= 0){
      const R = box(today, drip >= 0 ? 'drip' : 'CSV');
      lines.slice(1).forEach(l => { const c = cells(l, sep), v = c[fi];
        if(v == null || v === ''){ R.skipped++; return; }
        const f = drip >= 0 ? [null, 'leicht', 'mittel', 'stark'][+v] : word(v);
        if(f == null){ R.skipped++; return; }
        addDay(R, at(c[di]), f); });
      return R;
    }
  }
  const found = lines.map(datesIn), hit = found.filter(d => d.length).length;
  if(!hit) throw err('empty');
  if(strict && hit < lines.length * 0.6) throw err('unknown');   // Fließtext nicht raten
  const R = box(today, 'Liste');
  found.forEach(d => {
    if(!d.length) return;
    if(d.length === 2 && d[1] >= d[0] && toN(d[1]) - toN(d[0]) <= 14 && d[0] <= today) R.ranges.push({ s: d[0], e: d[1] > today ? today : d[1] });
    else d.forEach(x => addDay(R, x, ''));
  });
  return R;
}

/* ---------- Dateien ---------- */
let zipP = null;
function loadZip(){
  if(typeof zip !== 'undefined') return Promise.resolve();
  return zipP || (zipP = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/zip.min.js'; s.onload = ok; s.onerror = () => { zipP = null; s.remove(); no(err('offline')); }; document.head.appendChild(s); }));
}
async function readZip(file, o){
  await loadZip(); zip.configure({ useWebWorkers: false });
  const rd = new zip.ZipReader(new zip.BlobReader(file));
  try{
    let es; try{ es = await rd.getEntries(); }catch(e){ throw err('unknown'); }
    const by = re => es.filter(e => !e.directory && !/__MACOSX/.test(e.filename) && re.test(e.filename));
    const xml = by(/\.xml$/i).filter(e => !/cda/i.test(e.filename)).sort((a, b) => b.uncompressedSize - a.uncompressedSize)[0];
    const js = by(/\.(json|cluedata)$/i).sort((a, b) => /measure|period|cycle/i.test(b.filename) - /measure|period|cycle/i.test(a.filename));
    const list = js.concat(by(/\.csv$/i)), any = xml || list[0]; if(!any) throw err('unknown');
    if(any.encrypted && !o.password) throw err('password');
    const opt = o.password ? { password: o.password } : {};
    const guard = async f => { try{ return await f(); }catch(e){ if(e && e.code) throw e; throw err(any.encrypted ? 'badpassword' : 'unknown'); } };
    if(!list.length && xml) return await guard(async () => {
      const ts = new TransformStream(), res = readHealth(ts.readable, o.today);
      const [r] = await Promise.all([res, xml.getData(ts.writable, opt)]); return r;
    });
    let last = null;
    for(const e of list){
      const t = await guard(() => e.getData(new zip.TextWriter(), opt));
      try{ return parse(t, o.today, /\.csv$/i.test(e.filename)); }catch(x){ last = x; }
    }
    throw last && last.code ? last : err('unknown');
  } finally { try{ await rd.close(); }catch(e){} }
}
function parse(t, today, strict){
  const s = t.replace(/^\uFEFF/, '').trim();
  if(/^[\[{]/.test(s)){ let j; try{ j = JSON.parse(s); }catch(e){ throw err('unknown'); } return readJson(j, today); }
  return readText(s, today, strict);
}
async function read(file, o){
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  let R;
  if(head[0] === 0x50 && head[1] === 0x4b) R = await readZip(file, o);
  else {
    const h = new TextDecoder().decode(head);
    if(/<\?xml|<HealthData/i.test(h)) R = await readHealth(file.stream(), o.today);
    else { if(file.size > 60e6) throw err('unknown'); R = parse(await file.text(), o.today, true); }
  }
  return check(R);
}
function check(R){ if(!Object.keys(R.days).length && !R.ranges.length) throw err('empty'); return R; }

/* ---------- Tage → Perioden ---------- */
function periods(R, o){
  const out = R.ranges.map(r => ({ date: r.s, end: r.e, est: false }));
  const tn = toN(o.today), ds = Object.keys(R.days).filter(d => d <= o.today && !R.ranges.some(r => d >= r.s && d <= (r.e || r.s))).sort().map(toN);
  let g = [];
  const flush = () => {
    if(!g.length) return;
    const s = g[0], e = g[g.length - 1];
    // Einzelnes Datum in einer Liste = erster Tag; Ende wird geschätzt
    const only = g.length === 1 && (R.source === 'Liste');
    if(only){ const x = s + o.per - 1; out.push({ date: toIso(s), end: x >= tn ? null : toIso(x), est: true }); }
    else out.push({ date: toIso(s), end: e >= tn ? null : toIso(e), est: false });
    g = [];
  };
  ds.forEach(n => { if(g.length && n - g[g.length - 1] > 2) flush(); g.push(n); }); flush();
  // Range ohne Ende: läuft noch oder Ende schätzen
  out.forEach(p => { if(p.end === null && tn - toN(p.date) >= 10){ p.end = toIso(toN(p.date) + o.per - 1); p.est = true; } });
  out.sort((a, b) => a.date < b.date ? -1 : 1);
  return out.filter((p, i) => !i || p.date > (out[i - 1].end || out[i - 1].date));
}
window.CAImport = { read, text: (t, o) => check(parse(String(t), o.today, false)), periods };
})();
