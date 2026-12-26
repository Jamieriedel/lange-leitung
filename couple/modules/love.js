/* Couple-App – Modul „love“: Frage des Tages + Zettel. Kein eigener Tab, lebt auf der Startseite.
   Keys: answers [{id:'<tag>_<memberId>', day, by, q, text, at}] · qswap [{id:'<tag>', n, at}] · notes [{id, from, text, at}] */
(function(){
'use strict';
const Q = [
'Welcher kleine Moment mit mir ist dir diese Woche hängen geblieben?','Was hat dich heute zum Lächeln gebracht?','Was mache ich im Alltag, das dir wirklich hilft?','Was sollten wir unbedingt mal wieder machen?','Welches Lied passt gerade zu uns?',
'Was hast du beim ersten Treffen über mich gedacht?','Worauf freust du dich gerade am meisten?','Wie sieht dein perfekter Sonntag mit mir aus?','Was schätzt du an mir, sagst es aber zu selten?','Welche Reise mit mir würdest du sofort nochmal machen?',
'Wobei kann ich dir diese Woche etwas abnehmen?','Was ist deine Lieblingserinnerung an uns?','Welches Essen erinnert dich an uns?','Wann hast du dich zuletzt so richtig entspannt gefühlt?','Was möchtest du dieses Jahr mit mir ausprobieren?',
'Welche meiner Macken magst du heimlich?','Was gibt dir Kraft, wenn der Tag lang war?','Wie zeigst du am liebsten, dass du jemanden liebst?','Worüber streiten wir uns eigentlich völlig umsonst?','Was würdest du mit einem freien Tag und 50 Euro für uns machen?',
'Worüber haben wir zuletzt richtig gelacht?','Welchen Traum hast du mir noch nicht erzählt?','Was war heute schwer?','Welcher Ort erinnert dich an uns?','Welche Tradition sollten wir einführen?',
'Was habe ich zuletzt getan, das dir gutgetan hat?','Welchen Film sollten wir als Nächstes schauen?','Wie stellst du dir unser Zuhause in fünf Jahren vor?','Was hättest du gern schon mit 18 gewusst?','Welche Gewohnheit von uns magst du am liebsten?',
'Wofür bist du heute dankbar?','Worüber würdest du gerade gern mal reden?','Was wollten wir schon ewig machen?','Wenn wir morgen frei hätten: Wohin fahren wir?','Was hast du durch mich gelernt?',
'Welches Foto von uns ist dein liebstes, und warum?','Was macht für dich ein gutes Gespräch aus?','Welches Kompliment hörst du viel zu selten?','Was ist dein Lieblingsgeräusch bei uns zu Hause?','Welche meiner Geschichten hast du schon zu oft gehört?',
'Welches Gericht sollen wir zusammen lernen?','Was brauchst du, wenn du gestresst bist: Nähe, Ruhe oder Ablenkung?','Welche verrückte Idee würdest du nur mit mir machen?','Was war dein schönster Urlaubstag mit mir?','Woran merkst du, dass es mir nicht gut geht?',
'Was möchtest du mich schon länger fragen?','Wer von uns würde in einer Zombie-Apokalypse länger überleben?','Was war das beste Geschenk, das dir je jemand gemacht hat?','Worin sind wir ein richtig gutes Team?','Was können wir diese Woche weglassen, um mehr Zeit zu haben?',
'Was war dein erster Eindruck von meinen Freunden?','Wovor hast du gerade ein bisschen Angst?','Was wünschst du dir für den nächsten Monat?','Welche Serie ist unsere Serie?','Wann hast du gemerkt, dass du mich liebst?',
'Was sollten wir uns öfter gönnen?','Mit welchem Tier würdest du mich vergleichen?','Was war dein Highlight heute, was dein Tief?','Welche Eigenschaft hättest du gern von mir?','Wie können wir uns nach einem Streit am besten wieder annähern?',
'Welches Spiel sollten wir mal wieder rausholen?','Was bedeutet Zuhause für dich?','Wen aus unserem Freundeskreis sollten wir mal wieder einladen?','Welchen Moment würdest du gern noch einmal erleben?','Was steht ganz oben auf deiner Wunschliste, das nichts kostet?',
'Was findest du an unserem Alltag schön?','Was kann ich besser als du?','Welches Abenteuer trauen wir uns nächstes Jahr?','Was hilft dir, gut einzuschlafen?','Wie war dein Tag in genau fünf Wörtern?'
];
const C = () => window.CA, e = s => C().esc(s);
const today = () => C().fmt.iso(new Date());
const hash = s => { let h = 7; for(const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
function question(day){
  const done = answersOf(day)[0]; if(done && done.q) return done.q; // schon beantwortet: Frage bleibt stehen
  const n = Math.floor(C().fmt.parse(day).getTime() / 864e5 + .5), sw = C().items('qswap').find(x => x.id === day);
  return Q[(n + hash(C().coupleId) + (sw ? sw.n * 17 : 0)) % Q.length];
}
const answersOf = day => C().items('answers').filter(a => a.day === day);
const mine = day => answersOf(day).find(a => C().me && a.by === C().me.id);
const theirs = day => answersOf(day).find(a => C().partner && a.by === C().partner.id);
function streak(){ // Tage in Folge, an denen beide geantwortet haben (heute zählt erst, wenn beide da sind)
  const d = new Date(); let n = 0;
  if(!(mine(today()) && theirs(today()))) d.setDate(d.getDate() - 1);
  while(n < 999){ const k = C().fmt.iso(d); if(!(mine(k) && theirs(k))) break; n++; d.setDate(d.getDate() - 1); }
  return n;
}
const css = document.createElement('style');
css.textContent = `
.lv-q{font-family:var(--font-serif);font-size:21px;line-height:1.3;font-weight:700;margin:2px 0 14px;text-wrap:balance}
.lv-a{background:var(--card-2);border-radius:var(--r-md);padding:12px 14px;margin-top:10px}
.lv-a b{display:block;font-size:13px;color:var(--muted);margin-bottom:2px}
.lv-a p{white-space:pre-wrap;overflow-wrap:anywhere}
.lv-wait{display:flex;align-items:center;gap:10px;margin-top:12px}
.lv-note{background:linear-gradient(160deg,var(--accent-soft),var(--card));border-radius:var(--r-lg) var(--r-lg) var(--r-lg) 6px;padding:16px 18px;font-family:var(--font-serif);font-size:18px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}
.lv-meta{font-size:13px;color:var(--faint);margin:8px 4px 0}
.lv-old{padding:16px 0;border-top:1px solid var(--line)}.lv-old:first-child{border-top:0;padding-top:0}
.lv-count{text-align:right;font-size:12.5px;color:var(--faint);margin-top:4px}`;
document.head.appendChild(css);

function qCard(){
  const day = today(), m = mine(day), t = theirs(day), p = C().partner, pn = p ? e(C().firstName(p)) : 'die andere Person', s = streak();
  const ans = (who, a) => `<div class="lv-a"><b>${who}</b><p>${e(a.text)}</p></div>`;
  let body;
  if(m && t) body = ans('Du', m) + ans(pn, t);
  else if(m) body = ans('Du', m) + `<div class="lv-wait">${p ? C().memberMascot(p, { size: 34 }) : C().mascot('pi', { size: 34 })}<span class="small muted">${pn} hat noch nicht geantwortet.</span></div>`;
  else body = `<button class="btn btn-primary btn-block" data-lv="answer">Antworten</button>${t ? `<p class="small muted center" style="margin-top:10px">${pn} hat schon geantwortet. Du siehst die Antwort, sobald du selbst geantwortet hast.</p>` : ''}`;
  return `<div class="card" style="margin-top:14px"><div class="card-title">${C().icon('sparkle')}Frage des Tages${s > 1 ? `<span class="end badge">${s} Tage in Folge</span>` : ''}</div>
    <p class="lv-q">${e(question(day))}</p>${body}
    <div class="between" style="margin-top:12px">${m ? `<button class="btn btn-ghost btn-sm" data-lv="answer">Ändern</button>` : !t ? `<button class="btn btn-ghost btn-sm" data-lv="swap">Andere Frage</button>` : '<span></span>'}
      ${C().items('answers').some(a => a.day !== day) ? `<button class="btn btn-ghost btn-sm" data-lv="old">Eure Antworten</button>` : ''}</div></div>`;
}
function nCard(){
  const all = C().items('notes').sort((a, b) => b.at - a.at), last = all[0], p = C().partner;
  if(!p) return '';
  const own = last && C().me && last.from === C().me.id;
  return `<div class="card" style="margin-top:14px"><div class="card-title">${C().icon('pen')}Zettel</div>
    ${last ? `<div class="lv-note">${e(last.text)}</div><p class="lv-meta">${own ? 'Von dir' : 'Von ' + e(C().firstName(C().memberById(last.from)))}, ${e(C().fmt.rel(last.at))}</p>` : `<p class="small muted">Eine kurze Nachricht, die hier stehen bleibt, bis die nächste kommt.</p>`}
    <div class="btn-row" style="margin-top:14px">${all.length > 1 ? `<button class="btn btn-ghost btn-sm" data-lv="notes">Alle ${all.length}</button>` : ''}<button class="btn btn-soft btn-sm" data-lv="note">Zettel schreiben</button></div></div>`;
}
function writeSheet(o){
  const b = C().openSheet(`<form id="lvF">${o.lead ? `<p class="lv-q">${e(o.lead)}</p>` : ''}<textarea class="textarea" name="t" rows="5" maxlength="${o.max}" required placeholder="${e(o.ph)}" aria-label="${e(o.title)}">${e(o.val || '')}</textarea><p class="lv-count"></p>
    ${o.hint ? `<p class="hint">${o.hint}</p>` : ''}<button class="btn btn-primary btn-block" type="submit" style="margin-top:16px">${e(o.ok)}</button></form>`, { title: o.title });
  const f = b.querySelector('#lvF'), cnt = b.querySelector('.lv-count'), upd = () => { cnt.textContent = f.t.value.length + ' / ' + o.max; };
  f.t.oninput = upd; upd(); setTimeout(() => f.t.focus(), 250);
  f.onsubmit = async ev => { ev.preventDefault(); const v = f.t.value.trim(); if(!v) return; f.querySelector('[type=submit]').disabled = true; C().closeSheet(); await o.save(v); };
}
function answer(){
  const day = today(), m = mine(day), q = question(day), p = C().partner;
  writeSheet({ title: 'Frage des Tages', lead: q, ph: 'Deine Antwort', max: 600, ok: 'Abschicken', val: m && m.text,
    hint: p ? 'Ihr seht die Antworten, sobald ihr beide geantwortet habt.' : '',
    save: async text => {
      await C().upsert('answers', { id: day + '_' + C().me.id, day, by: C().me.id, q, text });
      const both = !!theirs(day);
      if(both){ C().hearts(null, 12); C().toast('Ihr habt beide geantwortet'); } else C().toast('Gespeichert');
      if(!m) C().notify(C().firstName(C().me) + ' hat die Frage des Tages beantwortet', both ? 'Jetzt könnt ihr eure Antworten lesen.' : 'Du bist dran.', 'frage');
    } });
}
function note(){
  writeSheet({ title: 'Zettel schreiben', ph: 'z. B. Essen steht im Kühlschrank', max: 280, ok: 'Speichern',
    save: async text => {
      await C().upsert('notes', { from: C().me.id, text });
      const old = C().items('notes').sort((a, b) => b.at - a.at).slice(200); if(old.length) await C().mergeSave('notes', old.map(x => ({ id: x.id, deleted: true, at: Date.now() })));
      C().hearts(null, 8); C().toast('Gespeichert');
      C().notify('Neuer Zettel von ' + C().firstName(C().me), 'Tippen, um ihn zu lesen.', 'zettel');
    } });
}
function history(){
  const days = [...new Set(C().items('answers').map(a => a.day))].filter(d => d !== today()).sort().reverse().slice(0, 120);
  C().openSheet(days.map(d => { const m = mine(d), t = theirs(d); const any = m || t;
    return `<div class="lv-old"><p class="tiny faint">${e(C().fmt.dateLong(C().fmt.parse(d)))}</p><p class="lv-q" style="font-size:18px;margin-bottom:4px">${e(any.q)}</p>
      ${m ? `<div class="lv-a"><b>Du</b><p>${e(m.text)}</p></div>` : ''}${t ? `<div class="lv-a"><b>${e(C().firstName(C().partner))}</b><p>${e(t.text)}</p></div>` : ''}</div>`; }).join(''), { title: 'Eure Antworten' });
}
function notes(){
  const all = C().items('notes').sort((a, b) => b.at - a.at);
  const b = C().openSheet(all.map(n => `<div class="lv-old"><div class="lv-note">${e(n.text)}</div><div class="between"><p class="lv-meta">${n.from === C().me.id ? 'Von dir' : 'Von ' + e(C().firstName(C().memberById(n.from)))}, ${e(C().fmt.rel(n.at))}</p>
    ${n.from === C().me.id ? `<button class="btn btn-ghost btn-sm" data-del="${e(n.id)}" aria-label="Zettel löschen">${C().icon('trash', 'sm')}</button>` : ''}</div></div>`).join(''), { title: 'Alle Zettel' });
  b.querySelectorAll('[data-del]').forEach(x => x.onclick = async () => { if(await C().confirm('Diesen Zettel löschen?', { ok: 'Löschen', danger: true })){ await C().remove('notes', x.dataset.del); C().toast('Gelöscht'); } });
}
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-lv]'); if(!t || !C().me) return;
  const a = t.dataset.lv;
  if(a === 'answer') answer(); else if(a === 'note') note(); else if(a === 'old') history(); else if(a === 'notes') notes();
  else if(a === 'swap'){ const d = today(), sw = C().items('qswap').find(x => x.id === d); C().upsert('qswap', { id: d, n: (sw ? sw.n : 0) + 1 }); }
});
C().register({ id: 'love', title: 'Liebe', tab: false, order: 5, homeCard: () => qCard() + nCard() });
})();
