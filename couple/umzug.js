// Die Couple-App liegt jetzt auf einer eigenen Adresse. Diese Seite nimmt mit, was nur auf diesem Handy gespeichert ist
// (Zugang, private Kalender-Links, privater Zyklus-Schlüssel, noch nicht hochgeladene Änderungen). Sie sendet selbst nichts:
// Alles steht hinter dem # im Link und erreicht damit keinen Server.
(function(){
  'use strict';
  const NEU = 'https://couple-app.jamie-lee-riedel.workers.dev/';
  const get = k => { try{ return JSON.parse(localStorage.getItem('ca.' + k)); }catch(e){ return null; } };
  if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if(/^#c=/.test(location.hash)) return location.replace(NEU + location.hash); // alte Einladungslinks
  const c = get('couple');
  if(!c || !c.id || !c.key || !c.me) return location.replace(NEU);
  const x = {}; ['cal.' + c.id, 'cycle.pk.' + c.id].forEach(k => { const v = localStorage.getItem('ca.' + k); if(v) x[k] = v; });
  const pack = { m: c.me, x }, pend = Object.keys(get('pending') || {});
  if(pend.length){ const st = (get('cache') || {}).state || {}, b = get('base') || {}; pack.p = {}; pack.b = {}; pend.forEach(k => { if(k in st){ pack.p[k] = st[k]; if(b[k]) pack.b[k] = b[k]; } }); }
  let bin = ''; new TextEncoder().encode(JSON.stringify(pack)).forEach(n => { bin += String.fromCharCode(n); });
  const link = NEU + '#c=' + c.id + '~' + c.key + '~' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const home = navigator.standalone === true && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  document.getElementById('m').innerHTML = '<img src="icons/icon-192.png?v=4" alt=""><h1>Die Couple-App ist umgezogen</h1>' + (home
    ? '<p>Eure Daten kommen mit. Auf dem iPhone geht das in vier Schritten:</p><ol><li>Unten deinen Link kopieren.</li><li>Safari öffnen, den Link oben einfügen und laden.</li><li>Teilen, „Zum Home-Bildschirm“.</li><li>Die neue App öffnen, „Meinen Link einfügen“ wählen und denselben Link einfügen.</li></ol><button id="go">Meinen Link kopieren</button><small>Der Link ist nur für dich. Schick ihn niemandem. Die alte App kannst du danach löschen.</small>'
    : '<p>Sie hat jetzt eine eigene, besser geschützte Adresse. Eure Daten kommen mit, du bleibst angemeldet.</p><a class="b" id="to">Jetzt umziehen</a><small>Macht das beide einmal auf eurem Handy. Mitteilungen schaltest du danach unter „Mehr“ neu ein.</small>');
  const go = document.getElementById('go'), to = document.getElementById('to');
  if(to) to.href = link;
  if(go) go.onclick = async () => { try{ await navigator.clipboard.writeText(link); go.textContent = 'Kopiert. Jetzt Safari öffnen'; }catch(e){ prompt('Kopier diesen Link:', link); } };
})();
