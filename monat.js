/* Friends-App: Monatsansicht im Kalender und Termine für Vorhaben finden.
   Ein Vorhaben ist ein Eintrag in `wannados`. Das Treffen dazu trägt `vh: <id>`; ob etwas geplant ist, ergibt sich nur daraus.
   Wird vor dem Skript in index.html geladen und enthält deshalb nur Funktionen und eigene Variablen. */
'use strict';
const MO_VOR = 1, MO_NACH = 12, MO_WANN = { abend: ['Abends', 17, 23, 2, 2], tag: ['Tagsüber', 9, 18, 3, 3], ganz: ['Ganzer Tag', 9, 20, 11, 11] };
let moK = 0, moSel = '', moSuch = '', moWann = 'abend', moMemo = new Map();
const moAn = () => { try { return localStorage.getItem('fs2.kal') === 'monat'; } catch (e) { return false; } };
const moSetz = v => { try { localStorage.setItem('fs2.kal', v ? 'monat' : 'woche'); } catch (e) {} };
const mo0 = d => { d = new Date(d); d.setHours(0, 0, 0, 0); return d; }, moPlus = (d, n) => { d = new Date(d); d.setDate(d.getDate() + n); return d; }, moTag = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const moErster = k => { const d = mo0(Date.now()); d.setDate(1); d.setMonth(d.getMonth() + k); return d; }, moName = k => moErster(k).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const moLeute = () => wkPeople().filter(m => !m.pseudo), moKal = m => !!((m.calendars || []).length || m.fest);

/* ---------- Vorhaben ---------- */
const vhTreffen = id => events.filter(e => e.vh === id).sort((a, b) => a.start - b.start)[0];
const vhOffen = () => wannados.filter(w => !w.done && !vhTreffen(w.id)).sort((a, b) => (b.likes || []).length - (a.likes || []).length || (a.at || 0) - (b.at || 0));

/* ---------- Rechnen ---------- */
// Bis wann ist bekannt, was jemand vorhat? Dienstpläne reichen nur bis zur letzten Schicht. Ohne Kalender gilt jemand als frei, das steht dann dabei.
function moBis(m) {
  const k = 'bis' + m.id; if (moMemo.has(k)) return moMemo.get(k); let r = Date.now() + 400 * DAY;
  if (!m.fest && (m.calendars || []).length) {
    const D = m.calendars.flatMap(c => (c.busy || []).filter(b => b[1] > Date.now() && ['frueh', 'spaet', 'nacht', 'arbeit', 'ruf'].includes(catOf(b[3]))).map(b => b[1]));
    r = D.length > 3 ? +mo0(Math.max(...D) - 1) + DAY : Date.now() + HORIZON * DAY;
  }
  moMemo.set(k, r); return r;
}
function moFenster(d, wann, leute) { // längstes Fenster, in dem alle aus `leute` frei sind
  const [, von, bis, min] = MO_WANN[wann], a = new Date(d).setHours(von, 0, 0, 0), b = new Date(d).setHours(bis, 0, 0, 0); if (b < Date.now()) return null;
  const t0 = Math.max(a, ceilQ(Date.now())), bs = leute.flatMap(moBelegt).concat(events.map(x => [x.start, x.end])).filter(([s, e]) => e > t0 && s < b).sort((x, y) => x[0] - y[0]);
  let c = t0, best = null; const nimm = (s, e) => { s = ceilQ(s); if (e - s >= min * 36e5 && (!best || e - s > best[1] - best[0])) best = [s, e]; };
  bs.forEach(([s, e]) => { nimm(c, Math.min(s, b)); c = Math.max(c, e); }); nimm(c, b); return best;
}
const moBelegt = m => { const k = 'b' + m.id; if (!moMemo.has(k)) moMemo.set(k, busyOf(m)); return moMemo.get(k); };
function moPasst(d, wann) { // → {f:[von, bis], n: wie viele können, ohne: [wer nicht]} oder null
  const k = wann + isoDay(+d); if (moMemo.has(k)) return moMemo.get(k);
  const alle = moLeute(), geht = alle.filter(m => moBis(m) > +d); let da = geht.filter(m => moFenster(d, wann, [m])), f = null;
  while (da.length && !(f = moFenster(d, wann, da))) { // gemeinsam klappt es nicht: wer am meisten belegt ist, fällt raus
    const [, von, bis] = MO_WANN[wann], a = new Date(d).setHours(von, 0, 0, 0), b = new Date(d).setHours(bis, 0, 0, 0), voll = m => moBelegt(m).reduce((s, [x, y]) => s + Math.max(0, Math.min(y, b) - Math.max(x, a)), 0);
    const raus = da.reduce((x, y) => voll(y) > voll(x) ? y : x); da = da.filter(m => m !== raus);
  }
  const r = f && da.length ? { f, n: da.length, alle: da.length === alle.length, ohne: alle.filter(m => !da.includes(m)) } : null; moMemo.set(k, r); return r;
}

const moLohnt = p => p.n > 1 && p.n * 2 >= p.n + p.ohne.length; // mindestens die Hälfte kann

/* ---------- Monatsblatt ---------- */
function moBlatt(k) {
  const m = moErster(k), leer = (m.getDay() + 6) % 7, h = isoDay(Date.now()), alle = moLeute(); let g = '';
  for (let i = 0; i < 42; i++) {
    const d = moPlus(m, i - leer), iso = isoDay(+d), a = +d, b = +moPlus(d, 1), fremd = d.getMonth() !== m.getMonth(), spaet = (s, e) => s < a && e <= a + 6 * 36e5;
    const evs = events.filter(x => x.end > a && x.start < b && !spaet(x.start, x.end)).sort((x, y) => x.start - y.start), voll = [], url = [];
    alle.forEach(p => { const its = dayItems(p, a, b).filter(q => !q.rest && !spaet(q.s, q.e)); if (its.some(q => q.cat === 'urlaub')) url.push(p); else if (its.some(q => q.ad || q.e - q.s >= 3 * 36e5 || ['frueh', 'spaet', 'nacht', 'arbeit'].includes(q.cat))) voll.push(p); });
    const p = +d >= +mo0(Date.now()) && alle.length > 1 ? moPasst(d, moSuch ? moWann : 'abend') : null, ab = new Date(d).setHours(17, 0, 0, 0), frei = !moSuch && p && p.alle && alle.some(moKal) && !events.some(x => x.end > ab && x.start < ab + 6 * 36e5);
    const c = [fremd ? 'a' : '', iso < h ? 'v' : '', iso === h ? 'h' : '', frei && !fremd ? 'fr' : '', moSuch && p && !fremd ? (p.alle ? 'ok' : moLohnt(p) ? 'tw' : '') : '', iso === moSel && !fremd ? 'sel' : ''].filter(Boolean).join(' ');
    const txt = [fmtDayLong(d), ...evs.map(x => x.title), ...(url.length ? [url.map(x => x.name).join(', ') + ': Urlaub'] : []), ...(voll.length ? [voll.map(x => x.name).join(', ') + ' belegt'] : []), ...(moSuch ? [p ? `${p.n} von ${alle.length} können` : 'passt nicht'] : frei ? ['abends alle frei'] : [])];
    g += `<button type="button" class="mo-d ${c}" data-mo-d="${iso}"${fremd ? ' tabindex="-1" aria-hidden="true"' : ` aria-label="${esc(txt.join(', '))}"`}><span class="mo-n"><b>${d.getDate()}</b></span>${evs.slice(0, moSuch ? 1 : 2).map((x, n) => `<span class="mo-l">${esc(x.title)}${n === (moSuch ? 0 : 1) && evs.length > n + 1 ? ' +' + (evs.length - n - 1) : ''}</span>`).join('')}${moSuch && p && !p.alle && !fremd && moLohnt(p) ? `<span class="mo-z">${p.n}/${alle.length}</span>` : ''}<span class="mo-pt">${url.map(x => `<i class="u" style="--c:${farbe(x)}"></i>`).concat(voll.map(x => `<i style="--c:${farbe(x)}"></i>`)).slice(0, 6).join('')}</span></button>`;
  }
  return g;
}
function moLeg() {
  const l = moLeute(), ohne = l.filter(m => !moKal(m)), e = +moErster(moK + 1), kurz = l.filter(m => moKal(m) && moBis(m) < e);
  return `${l.slice(0, 8).map(m => `<span><i style="--c:${farbe(m)}"></i>${esc(m.name)}</span>`).join('')}${l.length > 1 && l.some(moKal) ? `<span><i class="q"></i>${moSuch ? 'alle können' : 'Abend, alle frei'}</span>` : ''}<p>Punkt heißt: arbeitet oder ist belegt.${ohne.length && l.some(moKal) ? ` Ohne Kalender: ${esc(ohne.map(m => m.name).join(', '))}.` : ''}${kurz.length ? ' ' + kurz.map(m => `Von ${esc(m.name)} ist der Plan bis ${new Date(moBis(m) - 1).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })} bekannt.`).join(' ') : ''}</p>`;
}
function moKopf() {
  const l = vhOffen(), s = moSuch && l.find(w => w.id === moSuch); if (moSuch && !s) moSuch = '';
  if (s) {
    const v = [], tw = []; for (let i = 0; i < 120 && v.length < 4; i++) { const d = moPlus(mo0(Date.now()), i), p = moPasst(d, moWann); if (p && (p.alle || moLohnt(p))) (p.alle ? v : tw).push([isoDay(+d), p]); }
    const zeig = (v.length ? v : tw.sort((a, b) => b[1].n - a[1].n).slice(0, 4)), n = moLeute().length;
    return `<div class="mo-such"><div class="mo-st"><small>${l.length > 1 ? 'Noch ' + l.length + ' zu planen' : 'Termin finden'}</small>${l.length > 1 ? '<button type="button" class="btn btn-text btn-sm" data-mo-next>Überspringen</button>' : ''}<button type="button" class="x" data-mo-zu aria-label="Suche beenden">${ico('x')}</button></div><h3>${esc(s.text)}</h3>
      <div class="presets" role="group" aria-label="Wann passt es?">${Object.keys(MO_WANN).map(k => `<button type="button" data-mo-wann="${k}" class="${k === moWann ? 'on' : ''}" aria-pressed="${k === moWann}">${MO_WANN[k][0]}</button>`).join('')}</div>
      <p class="mo-t">${n < 2 ? 'Sobald mehrere dabei sind, siehst du hier gemeinsame Tage. Du kannst trotzdem auf einen Tag tippen.' : v.length ? 'Da können alle' : zeig.length ? 'Kein Tag mit allen. Am besten passt:' : 'So finde ich gerade nichts. Probiert eine andere Tageszeit oder tippt auf einen Tag.'}</p>
      ${n > 1 && zeig.length ? `<div class="mo-tl">${zeig.map(([d, p]) => `<button type="button" data-mo-d="${d}"><b>${esc(fmtDay(moTag(d)))}</b><span>${p.alle ? fmtT(p.f[0]) + '–' + fmtT(p.f[1]) : p.n + ' von ' + n + ', ohne ' + esc(p.ohne.map(m => m.name).join(', '))}</span></button>`).join('')}</div>` : ''}</div>`;
  }
  return l.length ? `<div class="mo-v"><p><b>Noch zu planen</b> <span>antippen und Termin finden</span></p><div class="mo-vl">${l.map(w => `<button type="button" data-mo-such="${w.id}"><span>${esc(w.text)}</span>${(w.likes || []).length ? `<em>${ico('heart')}${w.likes.length}</em>` : ''}</button>`).join('')}</div></div>`
    : `<button type="button" class="mo-neu" data-mo-neu>${ico('plus')}<span>Was wollt ihr noch planen?</span></button>`;
}
function renderMonat() {
  const box = $('moBox'); if (!box) return; const an = moAn(); box.style.display = an ? '' : 'none'; $('wkWoche').style.display = an ? 'none' : '';
  document.querySelectorAll('#wkSeg button').forEach(b => { const on = an ? b.dataset.n === 'm' : +b.dataset.n === wkN; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('wkFab').style.display = an ? 'none' : ''; if (!an) return;
  moMemo = new Map(); if (!moSel) moSel = isoDay(Date.now()); const kopf = moKopf(); let p = '';
  for (let k = -MO_VOR; k <= MO_NACH; k++) p += `<div class="mo-p" data-p="${k}"${k === moK ? '' : ' aria-hidden="true" inert'}>${Math.abs(k - moK) < 2 ? moBlatt(k) : ''}</div>`;
  box.innerHTML = `${kopf}<div class="mo-k${moSuch ? ' mo-s' : ''}"><div class="mo-h"><button type="button" class="wk-arrow" data-mo-m="-1" aria-label="Monat zurück">${ico('l')}</button><h2 aria-live="polite"></h2><button type="button" class="btn btn-soft mo-heute" data-mo-heute>Heute</button><button type="button" class="wk-arrow" data-mo-m="1" aria-label="Monat vor">${ico('r')}</button></div>
    <div class="mo-wt" aria-hidden="true">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(x => `<span>${x}</span>`).join('')}</div><div class="mo-tr">${p}</div><div class="mo-leg"></div></div><div id="moTag"></div>`;
  moStand(); moTagZeigen(); moRichten(); box.querySelector('.mo-tr').onscroll = e => { const t = e.currentTarget; if (!t.clientWidth) return; const k = Math.max(-MO_VOR, Math.min(MO_NACH, Math.round(t.scrollLeft / t.clientWidth) - MO_VOR)); if (k !== moK) moZeige(k); };
}
const moRichten = () => { const t = document.querySelector('#moBox .mo-tr'); if (t && t.clientWidth) t.scrollLeft = (moK + MO_VOR) * t.clientWidth; }; // auch nach dem Wechsel des Bereichs, vorher ist die Breite 0
function moStand() { const b = $('moBox'); b.querySelector('.mo-h h2').textContent = moName(moK); b.querySelector('[data-mo-heute]').style.display = moK ? '' : 'none'; b.querySelector('[data-mo-m="-1"]').disabled = moK <= -MO_VOR; b.querySelector('[data-mo-m="1"]').disabled = moK >= MO_NACH; b.querySelector('.mo-leg').innerHTML = moLeg(); }
function moZeige(k) { // ohne Neuaufbau, damit das Wischen nicht stockt
  moK = k; $('moBox').querySelectorAll('.mo-p').forEach(p => { const n = +p.dataset.p; p.inert = n !== k; n === k ? p.removeAttribute('aria-hidden') : p.setAttribute('aria-hidden', 'true'); if (Math.abs(n - k) < 2 && !p.firstChild) p.innerHTML = moBlatt(n); }); moStand();
  if (!moSuch && moSel.slice(0, 7) !== isoDay(+moErster(k)).slice(0, 7)) moWaehle(k ? isoDay(+moErster(k)) : isoDay(Date.now()));
}
function moTagZeigen() { const t = $('moTag'), d = moTag(moSel); if (t) t.innerHTML = moSuch ? '' : wkTag(d, wkPeople(), null, moLeute().every(m => moBis(m) > +d)); }
function moWaehle(iso) { moSel = iso; $('moBox').querySelectorAll('.mo-d.sel').forEach(b => b.classList.remove('sel')); $('moBox').querySelectorAll(`.mo-d[data-mo-d="${iso}"]:not(.a)`).forEach(b => b.classList.add('sel')); moTagZeigen(); }
const moZu = k => { const t = document.querySelector('#moBox .mo-tr'); if (t) t.scrollTo({ left: (k + MO_VOR) * t.clientWidth, behavior: ruhig() ? 'auto' : 'smooth' }); };

/* ---------- Termin festlegen ---------- */
function moFest(iso) {
  const w = vhOffen().find(x => x.id === moSuch), d = moTag(iso); if (!w) return; if (iso < isoDay(Date.now())) { toast('Der Tag ist schon vorbei'); return; }
  const p = moPasst(d, moWann), [, von, , , len] = MO_WANN[moWann], a = p ? p.f[0] : new Date(d).setHours(moWann === 'abend' ? 19 : moWann === 'tag' ? 11 : von, 0, 0, 0), e = p ? p.f[1] : a + len * 36e5;
  plannedTitle = w.text; plannedId = w.id; openSlot(a, e); $('slotTo').value = hm(Math.min(e, a + len * 36e5));
  if (!p || !p.alle) { const nicht = p ? p.ohne : moLeute(); $('slotWhen').textContent = nicht.length ? 'Nicht frei: ' + nicht.map(m => { const i = dayItems(m, +d, +moPlus(d, 1)).filter(q => !q.rest)[0]; return m.name + (moBis(m) <= +d ? ' (Plan noch nicht bekannt)' : i && !i.ad ? ` (${i.title || 'belegt'} ${fmtT(i.s)}–${fmtT(i.e)})` : i ? ` (${i.title || 'belegt'})` : ''); }).join(', ') : ''; }
}
function moGeplant(ev) { // nach dem Festlegen: gleich das nächste Vorhaben
  const l = vhOffen(); moSuch = moSuch && l.length ? l[0].id : ''; moSel = isoDay(ev.start); const x = new Date(ev.start), h = new Date(); moK = Math.max(-MO_VOR, Math.min(MO_NACH, (x.getFullYear() - h.getFullYear()) * 12 + x.getMonth() - h.getMonth())); renderMonat();
}
function moSuche(id) { if (!vhOffen().some(w => w.id === id)) return; moSuch = id; moSetz(true); switchMain('week'); }

document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('[data-mo-such],[data-mo-zu],[data-mo-next],[data-mo-wann],[data-mo-d],[data-mo-m],[data-mo-heute],[data-mo-neu]'); if (!t) return; const d = t.dataset;
  if (d.moSuch) moSuche(d.moSuch); else if ('moZu' in d) { moSuch = ''; renderMonat(); }
  else if ('moNext' in d) { const l = vhOffen(), i = l.findIndex(w => w.id === moSuch); moSuch = l[(i + 1) % l.length].id; renderMonat(); }
  else if (d.moWann) { moWann = d.moWann; renderMonat(); } else if (d.moD) moSuch ? moFest(d.moD) : moWaehle(d.moD);
  else if (d.moM) moZu(moK + +d.moM); else if ('moHeute' in d) { moZu(0); moWaehle(isoDay(Date.now())); } else if ('moNeu' in d) { switchMain('wanna'); $('wannaInput').focus(); }
});
window.addEventListener('resize', () => { clearTimeout(moRichten.t); moRichten.t = setTimeout(moRichten, 120); });
