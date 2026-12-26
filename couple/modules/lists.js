/* =====================================================================
   Couple-App – Modul „Zuhause“ (Listen)
   Einkaufslisten · To-dos · Rezepte · Date- & Bucket-Ideen
   Storage-Keys (alle verschlüsselt, Item-Arrays mit {id, at}):
     lists      [{id, name, kind:'shop'|'todo', created, at}]   (Standardlisten 'einkauf'/'todos' sind virtuell)
     listitems  [{id, listId, text, qty, cat, done, doneAt, by, at, rec?, due?, who?}]
     recipes    [{id, title, portions, time, ingredients[], steps[], tags[], fav, url, img, notes, cooked, by, at}]
     ideas      [{id, title, cat, note, done, doneDate, rating, pin, by, at}]
     listprefs  [{id:<memberId>, notify:bool, at}]  – will ich Push, wenn mein Schatz die Einkaufsliste ergänzt?
   Lokal (Präfix ca., wird beim Abmelden gelöscht): ca.lssub, ca.lslist, ca.lshist, ca.lsnotat, ca.lsdone
   ===================================================================== */
(function(){
'use strict';

/* ---------------- CSS ---------------- */
const css = document.createElement('style');
css.textContent = `
.ls-seg{margin:2px 0 14px}
.ls-seg button{font-size:14px;padding:0 4px}
.ls-scroll{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;margin:0 -16px;padding:2px 16px 4px;min-width:0}
.ls-scroll::-webkit-scrollbar{display:none}
.ls-scroll .chip{flex:none;white-space:nowrap}
.ls-chip-n{font-size:12px;font-weight:700;opacity:.75}
.ls-lists{margin-bottom:12px}
.ls-add{display:flex;gap:8px;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:var(--r-pill);padding:5px 5px 5px 6px;box-shadow:var(--shadow-1)}
.ls-add .input{border:0;background:none;min-height:44px;padding:8px 10px;box-shadow:none!important;flex:1;min-width:0}
.ls-add .btn-icon{flex:none}
.ls-add-ico{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);flex:none;font-size:17px}
.ls-sugg{margin-top:10px}
.ls-sugg .chip{min-height:32px;font-size:13.5px;padding:0 12px;background:var(--card-2)}
.ls-sugg .chip .i{width:14px;height:14px;color:var(--accent)}
.ls-opts{margin-top:10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.ls-opts .chip{min-height:32px;font-size:13.5px;padding:0 11px}
.ls-opts .sep{width:1px;height:20px;background:var(--line-2);margin:0 2px}
.ls-datechip{position:relative;overflow:hidden}
.ls-datechip input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer}
.ls-group{margin-top:18px}
.ls-gh{display:flex;align-items:center;gap:8px;margin:0 6px 8px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.ls-gh .e{font-size:16px;text-transform:none}
.ls-gh .n{margin-left:auto;font-weight:600;letter-spacing:0;text-transform:none;color:var(--faint)}
.ls-gh .btn{min-height:30px;padding:0 12px;font-size:13px;letter-spacing:0;text-transform:none;margin-left:auto}
.ls-gh button.ls-fold{border:0;background:none;padding:0;display:flex;align-items:center;gap:8px;font:inherit;color:inherit;text-transform:inherit;letter-spacing:inherit}
.ls-gh button.ls-fold .i{width:15px;height:15px;transition:transform .2s}
.ls-gh button.ls-fold[aria-expanded=true] .i{transform:rotate(90deg)}
.ls-ul{list-style:none;margin:0;padding:0;background:var(--card);border:1px solid var(--line);border-radius:var(--r-lg);box-shadow:var(--shadow-1);overflow:hidden}
.ls-it{position:relative;background:var(--danger-soft);touch-action:pan-y}
.ls-it+.ls-it{border-top:1px solid var(--line)}
.ls-it::before{content:"";position:absolute;right:20px;top:50%;width:22px;height:22px;margin-top:-11px;opacity:.9;
  background:var(--danger);-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4.5 7h15M10 7V4.5h4V7M6.5 7l1 13h9l1-13'/%3E%3C/svg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4.5 7h15M10 7V4.5h4V7M6.5 7l1 13h9l1-13'/%3E%3C/svg%3E") center/contain no-repeat}
.ls-row{position:relative;display:flex;align-items:center;gap:12px;padding:11px 14px;min-height:56px;background:var(--card);cursor:pointer;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;transition:background .15s}
.ls-row:active{background:var(--card-2)}
.ls-it.sw .ls-row{transition:none}
.ls-it.back .ls-row{transition:transform .25s cubic-bezier(.2,.8,.2,1)}
.ls-it.gone{transition:height .25s ease,opacity .25s;overflow:hidden}
.ls-it.gone .ls-row{transform:translateX(-110%)!important;transition:transform .22s ease-in}
.ls-ck{width:27px;height:27px;border-radius:50%;border:2px solid var(--line-2);flex:none;display:grid;place-items:center;color:transparent;background:var(--card-2);transition:all .2s;padding:0}
.ls-ck .i{width:16px;height:16px;stroke-width:3}
button.ls-ck{cursor:pointer}
.ls-done .ls-ck,.ls-checking .ls-ck{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.ls-checking .ls-ck{animation:lsPop .4s cubic-bezier(.3,.7,.3,1.4)}
@keyframes lsPop{40%{transform:scale(1.25)}}
.ls-tx{flex:1;min-width:0}
.ls-tx b{font-weight:600;display:inline;background:linear-gradient(currentColor,currentColor) no-repeat 0 58%/0 1.6px;transition:background-size .3s ease,color .3s;overflow-wrap:anywhere}
.ls-done .ls-tx b,.ls-checking .ls-tx b{background-size:100% 1.6px;color:var(--faint)}
.ls-sub{display:block;font-size:13px;color:var(--muted);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ls-sub.over{color:var(--danger);font-weight:650}
.ls-sub.today{color:var(--accent-ink);font-weight:650}
.ls-qty{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:var(--r-pill);background:var(--soft);color:var(--accent-ink);font-size:12.5px;font-weight:700;vertical-align:1px;white-space:nowrap}
.ls-done .ls-qty{opacity:.55}
.ls-av{width:22px;height:22px;border-radius:50%;flex:none;display:inline-grid;place-items:center;font-size:11px;font-weight:800;color:#3b1a2a;background:var(--c,var(--mo));box-shadow:0 0 0 2px var(--card)}
.ls-avs{display:flex;flex:none}
.ls-avs .ls-av+.ls-av{margin-left:-7px}
.ls-row.over{box-shadow:inset 4px 0 0 var(--danger)}
.ls-edit{border:0;background:none;color:var(--faint);width:34px;height:34px;border-radius:50%;display:grid;place-items:center;flex:none;margin-right:-6px}
.ls-edit:active{background:var(--soft)}
.ls-hint{text-align:center;font-size:12.5px;color:var(--faint);margin:16px 0 0}
.ls-empty .mascot{width:88px}
.ls-empty{padding:26px 18px 24px}
.ls-hero{display:flex;align-items:center;gap:14px;cursor:pointer;border:0;width:100%;text-align:left;font:inherit;color:var(--on-accent)}
.ls-hero .mascot{width:52px;flex:none;margin:-4px 0 -18px}
.ls-hero b{font-family:var(--font-serif);font-size:19px;font-weight:600;display:block}
.ls-hero small{opacity:.85;font-size:13.5px}
.ls-search{position:relative;margin-bottom:10px}
.ls-search .input{padding-left:42px;border-radius:var(--r-pill);background:var(--card)}
.ls-search .i{position:absolute;left:15px;top:50%;margin-top:-9px;color:var(--faint)}
.ls-rec{display:flex;align-items:center;gap:12px;padding:10px 14px 10px 10px;min-height:68px;background:var(--card);cursor:pointer;width:100%;border:0;text-align:left;font:inherit;color:inherit}
.ls-rec+.ls-rec{border-top:1px solid var(--line)}
.ls-rec:active{background:var(--card-2)}
.ls-thumb{width:50px;height:50px;border-radius:15px;flex:none;display:grid;place-items:center;font-size:25px;background:var(--grad-hero);background-size:cover;background-position:center;overflow:hidden}
.ls-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.ls-rec .ls-tx b{background:none}
.ls-fav{color:var(--accent);font-size:16px;flex:none}
.ls-r-img{width:100%;max-height:220px;object-fit:cover;border-radius:var(--r-lg);display:block;margin-bottom:14px;background:var(--soft)}
.ls-badges{display:flex;flex-wrap:wrap;gap:6px}
.ls-scale{display:flex;align-items:center;gap:6px;background:var(--soft);border-radius:var(--r-pill);padding:3px}
.ls-scale button{width:34px;height:34px;border-radius:50%;border:0;background:var(--card);color:var(--accent);font-size:19px;font-weight:700;display:grid;place-items:center;box-shadow:var(--shadow-1)}
.ls-scale b{min-width:74px;text-align:center;font-size:14.5px}
.ls-ing{list-style:none;margin:0;padding:0}
.ls-ing li{display:flex;gap:12px;align-items:center;padding:9px 2px;border-top:1px solid var(--line)}
.ls-ing li:first-child{border-top:0}
.ls-ing li.h{font-weight:700;color:var(--muted);font-size:14px;padding-top:14px}
.ls-ing input{width:22px;height:22px;accent-color:var(--accent);flex:none;margin:0}
.ls-ing .amt{font-weight:700;color:var(--accent-ink);white-space:nowrap}
.ls-ing label{display:flex;gap:12px;align-items:center;width:100%;cursor:pointer}
.ls-steps{margin:0;padding:0;list-style:none;counter-reset:st}
.ls-steps li{counter-increment:st;position:relative;padding:0 0 14px 40px;line-height:1.5}
.ls-steps li::before{content:counter(st);position:absolute;left:0;top:-1px;width:27px;height:27px;border-radius:50%;background:var(--accent-soft);color:var(--accent-ink);font-weight:800;font-size:13.5px;display:grid;place-items:center}
.ls-h4{font-family:var(--font-serif);font-size:19px;font-weight:600;margin:22px 0 10px;display:flex;align-items:center;gap:10px}
.ls-h4 .end{margin-left:auto}
.ls-sticky{position:sticky;bottom:calc(-24px - var(--safe-b));margin:16px -20px calc(-24px - var(--safe-b));padding:12px 20px calc(var(--safe-b) + 14px);background:linear-gradient(transparent,var(--bg) 26%)}
.ls-tagpick .chip{min-height:34px;font-size:14px}
.ls-slot{height:150px;border-radius:var(--r-xl);background:var(--grad-hero);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:16px;overflow:hidden;position:relative}
.ls-slot .em{font-size:44px;line-height:1}
.ls-slot .t{font-family:var(--font-serif);font-size:22px;font-weight:600;margin-top:8px;color:var(--ink);overflow-wrap:anywhere}
.ls-slot.spin .em,.ls-slot.spin .t{animation:lsBlur .09s linear}
@keyframes lsBlur{from{transform:translateY(-40%);opacity:.2;filter:blur(2px)}}
.ls-slot.win{animation:lsWin .55s cubic-bezier(.3,.7,.3,1.4)}
@keyframes lsWin{40%{transform:scale(1.05) rotate(-1deg)}}
.ls-picker{display:flex;justify-content:center;margin:-6px 0 -22px;position:relative;z-index:1}
.ls-picker .mascot{width:70px}
.ls-hearts{display:flex;gap:4px}
.ls-hearts button{border:0;background:none;font-size:28px;padding:2px;line-height:1;filter:grayscale(1);opacity:.45;transition:transform .15s}
.ls-hearts button.on{filter:none;opacity:1}
.ls-hearts button:active{transform:scale(1.2)}
.ls-rate{letter-spacing:1px;font-size:12px}
.ls-pin{font-size:11.5px;font-weight:800;color:var(--accent-ink);background:var(--accent-soft);border-radius:var(--r-pill);padding:1px 8px;margin-left:6px;vertical-align:1px;white-space:nowrap}
.ls-ico{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:var(--accent-soft);flex:none;font-size:19px}
.ls-done-btn{border:1.5px solid var(--line-2);background:var(--card-2);color:var(--accent);border-radius:var(--r-pill);min-height:34px;padding:0 11px;font-size:13px;font-weight:700;flex:none;display:flex;align-items:center;gap:4px}
.ls-mlist .row{gap:10px}
.ls-mlist .input{min-height:44px}
.ls-home .ls-hl{display:flex;flex-wrap:wrap;gap:8px 16px}
.ls-home .ls-hl span{display:inline-flex;align-items:center;gap:6px;font-size:15px}
.ls-home .ls-hl b{font-family:var(--font-serif);font-size:20px;color:var(--accent-ink)}
.ls-home .ls-next{margin-top:10px;padding-top:10px;border-top:1px solid var(--line);font-size:14.5px;color:var(--muted)}
.ls-foot{display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:16px}
@media (max-width:360px){
  .ls-seg button{font-size:13px;padding:0 2px}
  .ls-row{gap:10px;padding:10px 12px}
  .ls-hero b{font-size:17px}
}
`;
document.head.appendChild(css);

/* ---------------- Konstanten ---------------- */
const HOUSE = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 11L12 4l8.5 7"/><path d="M5.5 9.5V19a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9.5"/><path d="M12 17.6s-3-1.8-3-3.8c0-1 .8-1.8 1.7-1.8.6 0 1 .3 1.3.8.3-.5.7-.8 1.3-.8.9 0 1.7.8 1.7 1.8 0 2-3 3.8-3 3.8z"/></svg>';
const SEARCH = '<svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>';
const KEYS = ['lists', 'listitems', 'recipes', 'ideas', 'listprefs'];
const DEF = { shop: { id: 'einkauf', name: 'Einkauf', kind: 'shop' }, todo: { id: 'todos', name: 'To-dos', kind: 'todo' } };
const SUBS = [['shop', 'Einkauf'], ['todo', 'To-dos'], ['recipes', 'Rezepte'], ['ideas', 'Ideen']];

const CATS = [
  ['obst', 'Obst & Gemüse', '🥦'], ['brot', 'Brot & Backwaren', '🥐'], ['kuehl', 'Kühlregal', '🧀'], ['fleisch', 'Fleisch & Fisch', '🐟'],
  ['vorrat', 'Vorrat', '🥫'], ['getraenke', 'Getränke', '🧃'], ['drogerie', 'Drogerie', '🧴'], ['haushalt', 'Haushalt', '🧽'], ['sonst', 'Sonstiges', '🛍️']
];
const CAT = Object.fromEntries(CATS.map(c => [c[0], { name: c[1], e: c[2] }]));
// Stichwörter. Deutsche Komposita: das letzte Wortteil zählt („Orangensaft“ → saft), deshalb Suffix-Suche.
const KW = {
  drogerie: 'shampoo duschgel seife zahnpasta zahncreme zahnbürste zahnbürsten zahnseide deo deodorant creme lotion bodylotion handcreme sonnencreme rasierer rasierklingen klopapier toilettenpapier taschentücher tampons binden slipeinlagen wattepads wattestäbchen pflaster spülung haarspülung kondome mascara nagellack abschminktücher tabletten vitamine ibuprofen paracetamol medikamente mundspülung haargel parfum lippenpflege windeln feuchttücher make-up',
  haushalt: 'spülmittel waschmittel weichspüler müllbeutel mülltüten küchenrolle küchenpapier alufolie frischhaltefolie backpapier schwamm schwämme putzmittel reiniger tabs batterien glühbirne kerzen teelichter servietten gefrierbeutel entkalker lappen spültücher allzweckreiniger klarspüler blumen erde',
  getraenke: 'wasser sprudel mineralwasser saft schorle cola limo limonade bier wein rotwein weißwein sekt prosecco gin vodka wodka rum whisky tee kaffee espresso kaffeebohnen smoothie eistee mate energy aperol',
  fleisch: 'fleisch hack hackfleisch hähnchen hühnchen huhn pute rind steak schnitzel wurst würstchen salami schinken speck bacon lachs thunfisch fisch garnelen shrimps filet aufschnitt chorizo gyros frikadellen leberwurst mett hähnchenbrust',
  kuehl: 'milch butter joghurt jogurt quark sahne schmand käse mozzarella feta parmesan gouda burrata eier ei margarine skyr kefir buttermilch tofu hummus pudding pizza eis pommes gnocchi maultaschen ricotta mascarpone halloumi fraiche frischkäse tortellini blätterteig hefeteig pizzateig rahm tiefkühl spinat',
  brot: 'brot brötchen toast toastbrot baguette croissant croissants brezel brezeln laugenstangen semmel semmeln ciabatta bagel bagels wraps tortillas kuchen zwieback knäckebrot fladenbrot muffins donuts',
  obst: 'obst gemüse apfel äpfel birne birnen banane bananen orange orangen mandarine mandarinen clementinen zitrone zitronen limette limetten traube trauben beere beeren kiwi mango ananas melone pfirsich nektarine pflaumen kirschen avocado avocados tomate tomaten gurke gurken paprika zucchini aubergine karotte karotten möhre möhren kartoffel kartoffeln zwiebel zwiebeln knoblauch salat rucola brokkoli blumenkohl kohl lauch porree sellerie champignons pilze ingwer kürbis mais radieschen spargel bohnen erbsen petersilie basilikum schnittlauch koriander minze dill kräuter chili fenchel rhabarber feigen granatapfel lauchzwiebeln rote-bete bete süßkartoffel feldsalat',
  vorrat: 'nudeln pasta spaghetti penne fusilli lasagne reis mehl zucker salz pfeffer öl olivenöl essig honig marmelade nutella müsli haferflocken cornflakes linsen kichererbsen dose dosen konserve tomatenmark passata brühe gewürz gewürze senf ketchup mayo mayonnaise soße sauce pesto backpulver hefe vanillezucker schokolade chips kekse nüsse mandeln rosinen snacks gummibärchen kakao couscous quinoa bulgur sojasauce oliven erdnussbutter datteln cracker popcorn stärke speisestärke'
};
const OVERRIDE = [['kokosmilch', 'vorrat'], ['erdnussbutter', 'vorrat'], ['passierte tomaten', 'vorrat'], ['gehackte tomaten', 'vorrat'], ['dosentomaten', 'vorrat'],
  ['kidneybohnen', 'vorrat'], ['tk-', 'kuehl'], ['tiefkühl', 'kuehl'], ['hafermilch', 'kuehl'], ['sojamilch', 'kuehl'], ['mandelmilch', 'kuehl'], ['eistee', 'getraenke'], ['zahnpasta', 'drogerie'], ['spülmaschinen', 'haushalt']];
const KWMAP = {};
Object.keys(KW).forEach(c => KW[c].split(/\s+/).forEach(k => { if(k && !KWMAP[k]) KWMAP[k] = c; }));
const KWLIST = Object.keys(KWMAP).sort((a, b) => b.length - a.length);

const RTAGS = ['vegetarisch', 'vegan', 'schnell', 'gesund', 'Pasta', 'Backen', 'Dessert', 'Frühstück', 'Meal-Prep', 'Date-Night'];
const ICATS = [['home', 'Zuhause', '🏡'], ['out', 'Draußen', '🌿'], ['food', 'Essen gehen', '🍝'], ['trip', 'Reise', '✈️'], ['adv', 'Abenteuer', '🎢']];
const ICAT = Object.fromEntries(ICATS.map(c => [c[0], { name: c[1], e: c[2] }]));
const STARTER = [
  ['home', 'Kochabend: ein Gericht aus einem Land, in dem wir noch nie waren'], ['home', 'Filmabend mit Kissenburg und selbstgemachtem Popcorn'],
  ['home', 'Spa-Abend zu Hause mit Gesichtsmasken & Massage'], ['home', 'Brettspiel- oder Puzzle-Abend mit Kerzen'],
  ['out', 'Sonnenaufgang anschauen – mit Kaffee aus der Thermoskanne'], ['out', 'Picknick im Park mit Lieblingssnacks'],
  ['out', 'Fotospaziergang: jeder fotografiert den anderen'], ['out', 'Sterne gucken mit Decke und Tee'],
  ['food', 'Ein Restaurant ausprobieren, das keiner von uns kennt'], ['food', 'Ausgiebig frühstücken gehen'],
  ['trip', 'Wochenendtrip in eine Stadt, in der wir noch nie waren'], ['adv', 'Zusammen bouldern oder klettern gehen'],
  ['adv', 'Töpfer- oder Kochkurs zu zweit']
];
const UNITS = 'g kg mg ml l cl dl el tl prise prisen msp stk stück pck päckchen packung packungen dose dosen bund zehe zehen becher tasse tassen scheibe scheiben handvoll glas gläser flasche flaschen würfel zweig zweige blatt blätter beutel liter tüte tüten netz kiste'.split(' ');
const STAPLES = /^(salz|pfeffer|wasser|öl|olivenöl|zucker|mehl|salz und pfeffer|salz & pfeffer)$/i;
const FR = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': .125 };

/* ---------------- lokaler Zustand ---------------- */
const lsx = {
  get(k, d){ try{ const v = localStorage.getItem('ca.' + k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem('ca.' + k, JSON.stringify(v)); }catch(e){} }
};
let R = null;                                    // Pane-Root
let sub = lsx.get('lssub', 'shop');
if(!SUBS.some(s => s[0] === sub)) sub = 'shop';
const draft = { shop: '', todo: '', ideas: '' };
let q = '', recTag = '', ideaCat = '', todoFilter = 'all';
let addDue = '', addWho = 'both';
let suppress = 0;                                // Klick nach Wisch/Langdruck unterdrücken
let cleaned = false;

/* ---------------- Helfer ---------------- */
const C = () => window.CA;
const E = s => C().esc(s);
const icon = (n, c) => C().icon(n, c);
const meId = () => (C().me || {}).id || '';
const pName = () => C().partner ? C().firstName(C().partner) : ((C().state.settings || {}).partnerName || 'Schatz');
const todayIso = () => C().fmt.iso(new Date());
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return C().fmt.iso(d); };
const items = k => C().items(k);
function sheet(html, o){ const b = C().openSheet(html, o); b.onclick = b.onchange = b.onsubmit = b.oninput = null; return b; }
const sheetIsOpen = () => { const w = document.getElementById('sheetWrap'); return !!(w && w.classList.contains('open')); };
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const okUrl = u => /^https?:\/\/[^\s"'<>]+$/i.test(String(u || '').trim());
const colorOf = m => (m && /^#[0-9a-f]{3,8}$/i.test(m.color || '')) ? m.color : 'var(--mo)';
function av(id){
  const m = C().memberById(id);
  if(!m) return '';
  return `<span class="ls-av" style="--c:${colorOf(m)}" title="${E(C().firstName(m))}">${E(C().firstName(m).charAt(0).toUpperCase())}</span>`;
}
function whoAv(who){
  if(who === 'both' || !who){ const ms = C().members; return `<span class="ls-avs">${ms.map(m => av(m.id)).join('')}</span>`; }
  return av(who);
}
function fmtNum(x){
  if(!isFinite(x)) return '';
  const r = x >= 20 ? Math.round(x) : x >= 3 ? Math.round(x * 2) / 2 : Math.round(x * 4) / 4;
  if(r === 0) return x.toLocaleString('de-DE', { maximumFractionDigits: 2 });
  const whole = Math.floor(r), f = r - whole, sym = { .25: '¼', .5: '½', .75: '¾' }[f];
  if(sym && r < 10) return (whole ? whole : '') + sym;
  return r.toLocaleString('de-DE', { maximumFractionDigits: 2 });
}
/* Schreib-Journal: Schreiben beide Handys fast gleichzeitig denselben Key, kann der spätere PUT den früheren
   überschreiben (der Server merged nicht). Deshalb merken wir uns eigene Änderungen 2 Minuten lang und spielen sie
   erneut ein, falls sie nach einem Pull fehlen oder älter sind. */
const journal = {}, repairT = {};
function jot(key, list){ const j = journal[key] = journal[key] || new Map(), now = Date.now(); list.forEach(x => j.set(x.id, { x, t: now })); }
function save(key, arr){ jot(key, arr); return C().mergeSave(key, arr); }
async function batch(key, arr){ if(arr.length){ const now = Date.now(); await save(key, arr.map(x => Object.assign({}, x, { at: now }))); } }
async function up(key, item){ item = Object.assign({}, item); if(!item.id) item.id = C().uuid(); item.at = Date.now(); await save(key, [item]); return item; }
function rm(key, id){ return save(key, [{ id, deleted: true, at: Date.now() }]); }
function checkJournal(keys){
  keys.forEach(key => {
    const j = journal[key]; if(!j || !j.size) return;
    const st = Array.isArray(C().state[key]) ? C().state[key] : [], now = Date.now(), fix = [];
    j.forEach((e, id) => {
      if(now - e.t > 120e3){ j.delete(id); return; }
      const cur = st.find(x => x && x.id === id);
      if(!cur || (cur.at || 0) < e.x.at) fix.push(e.x);
    });
    if(fix.length && !repairT[key]) repairT[key] = setTimeout(() => { repairT[key] = 0; C().mergeSave(key, fix); }, 300);
  });
}

/* ---------------- Listen ---------------- */
function getLists(kind){
  const stored = items('lists').filter(l => l.kind === kind);
  const def = Object.assign({}, DEF[kind], stored.find(l => l.id === DEF[kind].id) || {});
  return [def].concat(stored.filter(l => l.id !== DEF[kind].id).sort((a, b) => (a.created || 0) - (b.created || 0)));
}
function curList(kind){
  const sel = lsx.get('lslist', {})[kind];
  const ls = getLists(kind);
  return ls.find(l => l.id === sel) || ls[0];
}
function setCurList(kind, id){ const o = lsx.get('lslist', {}); o[kind] = id; lsx.set('lslist', o); }
const listItems = id => items('listitems').filter(i => i.listId === id);
const shopListIds = () => getLists('shop').map(l => l.id);

/* ---------------- Kategorie & Verlauf ---------------- */
function histGet(){ return lsx.get('lshist', {}); }
function histAdd(text, cat){
  const h = histGet(), k = norm(text); if(!k) return;
  const e = h[k] || { t: text, n: 0 };
  e.t = text; e.n = (e.n || 0) + 1; e.u = Date.now(); if(cat) e.c = cat;
  h[k] = e;
  const keys = Object.keys(h);
  if(keys.length > 80) keys.sort((a, b) => (h[a].u || 0) - (h[b].u || 0)).slice(0, keys.length - 80).forEach(x => delete h[x]);
  lsx.set('lshist', h);
}
// Verlauf auch mit Einträgen vom Partner füttern (nur neue, ohne Zähler hochzutreiben)
function histSeed(list){
  const h = histGet(); let ch = false;
  list.forEach(i => { const k = norm(i.text); if(k && !h[k]){ h[k] = { t: i.text, n: 1, u: i.created || i.at || 0 }; ch = true; } });
  if(ch) lsx.set('lshist', h);
}
function guessCat(text){
  const t = norm(text);
  if(!t) return 'sonst';
  const learned = histGet()[t]; if(learned && learned.c && CAT[learned.c]) return learned.c;
  for(const [k, c] of OVERRIDE) if(t.includes(k)) return c;
  const words = t.replace(/[^a-zäöüß\- ]/g, ' ').split(/[\s]+/).filter(Boolean).reverse();
  for(const w0 of words){
    const vars = [w0, w0.replace(/n$/, ''), w0.replace(/en$/, ''), w0.replace(/s$/, ''), w0.replace(/e$/, ''), w0.replace(/^bio-?/, '')];
    for(const w of vars){
      if(KWMAP[w]) return KWMAP[w];
      if(w === 'öl' || w.endsWith('öl')) return 'vorrat';
      const k = KWLIST.find(k => k.length >= 3 && w.endsWith(k));
      if(k) return KWMAP[k];
    }
  }
  const k = KWLIST.find(k => k.length >= 5 && t.includes(k));
  return k ? KWMAP[k] : 'sonst';
}
function parseShop(piece){
  let s = String(piece || '').replace(/^[\s•\-*▢☐]+/, '').trim(), qty = '', m;
  if(!s) return null;
  const U = '(?:g|kg|ml|l|liter|stk\\.?|stück|pck\\.?|packungen?|päckchen|dosen?|flaschen?|bund|becher|gläser|glas|beutel|netz|kisten?|tüten?)';
  if((m = s.match(/^(\d+(?:[.,]\d+)?)\s*[x×]\s*(.+)$/i))) { qty = m[1] + '×'; s = m[2]; }
  else if((m = s.match(new RegExp('^(\\d+(?:[.,]\\d+)?\\s*' + U + ')\\.?\\s+(.+)$', 'i')))) { qty = m[1]; s = m[2]; }
  else if((m = s.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/))) { qty = m[1]; s = m[2]; }
  else if((m = s.match(/^(.+?)\s+(?:[x×]\s*)?(\d+(?:[.,]\d+)?)\s*[x×]?$/i))) { s = m[1]; qty = m[2] + '×'; }
  s = cap(s.trim()).slice(0, 80);
  return s ? { text: s, qty: qty.slice(0, 16) } : null;
}

/* =====================================================================
   Render
   ===================================================================== */
function render(root){
  R = root;
  if(!cleaned){ cleaned = true; setTimeout(cleanup, 1500); }
  root.innerHTML = `<div class="seg ls-seg" role="tablist" aria-label="Bereich">${SUBS.map(s => `<button role="tab" data-ls="sub" data-v="${s[0]}" aria-pressed="${sub === s[0]}" aria-selected="${sub === s[0]}">${s[1]}</button>`).join('')}</div>
    <div class="ls-view" data-v="${sub}">${topHtml()}<div class="ls-body">${bodyHtml()}</div></div>`;
  bindRoot(root);
}
function refreshBody(){
  if(!R) return;
  const b = R.querySelector('.ls-body'); if(b) b.innerHTML = bodyHtml();
  const s = R.querySelector('.ls-sugg-wrap'); if(s) s.innerHTML = suggHtml();
  const l = R.querySelector('.ls-lists-wrap'); if(l) l.innerHTML = listChips(sub);
  const tg = R.querySelector('.ls-tags-wrap'); if(tg) tg.innerHTML = recTagsHtml();
}
function topHtml(){
  if(sub === 'shop') return `<div class="ls-lists-wrap">${listChips('shop')}</div>
    <form class="ls-add" data-ls-form="shop" autocomplete="off"><span class="ls-add-ico" aria-hidden="true">🛒</span>
      <input class="input" name="t" enterkeyhint="done" placeholder="z. B. 2x Milch, Brot, Äpfel" aria-label="Auf die Einkaufsliste" value="${E(draft.shop)}" maxlength="300">
      <button class="btn btn-primary btn-icon" data-keep aria-label="Hinzufügen">${icon('plus')}</button></form>
    <div class="ls-sugg-wrap">${suggHtml()}</div>`;
  if(sub === 'todo') return `<div class="ls-lists-wrap">${listChips('todo')}</div>
    <form class="ls-add" data-ls-form="todo" autocomplete="off"><span class="ls-add-ico" aria-hidden="true">✅</span>
      <input class="input" name="t" enterkeyhint="done" placeholder="Was steht an?" aria-label="Neue Aufgabe" value="${E(draft.todo)}" maxlength="140">
      <button class="btn btn-primary btn-icon" data-keep aria-label="Aufgabe hinzufügen">${icon('plus')}</button></form>
    <div class="ls-opts-wrap">${todoOpts()}</div>`;
  if(sub === 'recipes') return `<button class="card card-accent ls-hero" data-ls="cook">${C().mascot('mo', { heart: true, color: 'var(--peach)' })}<span class="grow"><b>Was kochen wir heute?</b><small>Ich such euch was aus eurem Kochbuch aus</small></span>${icon('sparkle')}</button>
    <div class="ls-search" style="margin-top:14px">${SEARCH}<input class="input" type="search" data-ls-q placeholder="Rezept suchen …" aria-label="Rezepte durchsuchen" value="${E(q)}"></div>
    <div class="ls-tags-wrap">${recTagsHtml()}</div>`;
  return `<button class="card card-accent ls-hero" data-ls="surprise">${C().mascot('pi', { heart: true, color: 'var(--lilac)' })}<span class="grow"><b>Überrasch uns ✨</b><small>Eine zufällige Idee für euer nächstes Date</small></span>${icon('sparkle')}</button>
    <div class="ls-scroll" style="margin-top:14px" role="group" aria-label="Kategorie">${[['', 'Alle', '💞']].concat(ICATS).map(c => `<button class="chip" data-ls="icat" data-v="${c[0]}" aria-pressed="${ideaCat === c[0]}">${c[2]} ${c[1]}</button>`).join('')}</div>
    <form class="ls-add" style="margin-top:12px" data-ls-form="ideas" autocomplete="off"><span class="ls-add-ico" aria-hidden="true">${ideaCat ? ICAT[ideaCat].e : '💡'}</span>
      <input class="input" name="t" enterkeyhint="done" placeholder="Neue Idee${ideaCat ? ' für „' + ICAT[ideaCat].name + '“' : ''} …" aria-label="Neue Idee" value="${E(draft.ideas)}" maxlength="140">
      <button class="btn btn-primary btn-icon" data-keep aria-label="Idee hinzufügen">${icon('plus')}</button></form>`;
}
function bodyHtml(){
  if(sub === 'shop') return shopBody();
  if(sub === 'todo') return todoBody();
  if(sub === 'recipes') return recBody();
  return ideasBody();
}
function listChips(kind){
  const cur = curList(kind), ls = getLists(kind);
  return `<div class="ls-scroll ls-lists" role="group" aria-label="Listen">${ls.map(l => {
    const n = listItems(l.id).filter(i => !i.done).length;
    return `<button class="chip" data-ls="list" data-v="${E(l.id)}" aria-pressed="${l.id === cur.id}">${E(l.name)}${n ? ` <span class="ls-chip-n">${n}</span>` : ''}</button>`;
  }).join('')}<button class="chip" data-ls="lists" aria-label="Listen verwalten">${icon('plus', 'sm')}${ls.length > 1 ? 'Listen' : 'Liste'}</button></div>`;
}

/* ---------------- Einkauf ---------------- */
function suggHtml(){
  if(sub !== 'shop') return '';
  const cur = curList('shop');
  const open = new Set(listItems(cur.id).filter(i => !i.done).map(i => norm(i.text)));
  const h = histGet();
  const list = Object.keys(h).filter(k => !open.has(k)).sort((a, b) => (h[b].n - h[a].n) || (h[b].u - h[a].u)).slice(0, 10);
  if(!list.length) return '';
  return `<div class="ls-scroll ls-sugg" role="group" aria-label="Zuletzt gekauft">${list.map(k => `<button class="chip" data-ls="sugg" data-v="${E(h[k].t)}">${icon('plus')}${E(h[k].t)}</button>`).join('')}</div>`;
}
function shopRow(i){
  const r = i.rec ? items('recipes').find(x => x.id === i.rec) : null;
  const subt = r ? 'für ' + r.title : '';
  return `<li class="ls-it${i.done ? ' ls-done' : ''}" data-swipe data-id="${E(i.id)}"><div class="ls-row" role="button" tabindex="0" data-ls="tog" data-id="${E(i.id)}" aria-pressed="${!!i.done}">
    <span class="ls-ck">${icon('check')}</span>
    <span class="ls-tx"><b>${E(i.text)}</b>${i.qty ? `<span class="ls-qty">${E(i.qty)}</span>` : ''}${subt ? `<span class="ls-sub">${E(subt)}</span>` : ''}</span>
    ${av(i.by)}<button class="ls-edit" data-ls="edit" data-id="${E(i.id)}" aria-label="${E(i.text)} bearbeiten">${icon('pen', 'sm')}</button></div></li>`;
}
function shopBody(){
  const cur = curList('shop'), all = listItems(cur.id);
  const open = all.filter(i => !i.done), done = all.filter(i => i.done).sort((a, b) => (b.doneAt || b.at) - (a.doneAt || a.at));
  const showDone = lsx.get('lsdone', 0) === 1;
  histSeed(all);
  let html = '';
  if(!open.length){
    html += done.length
      ? `<div class="card ls-empty empty" style="margin-top:16px">${C().mascot('blu', { heart: true, cls: 'sway' })}<h3>Alles eingekauft!</h3><p>Ihr seid ein super Team 💞</p></div>`
      : `<div class="card ls-empty empty" style="margin-top:16px">${C().mascot('blu', { cls: 'sway' })}<h3>Die Liste ist leer</h3><p>Schreib oben rein, was fehlt – ${E(pName())} sieht es sofort. Mehrere Sachen mit Komma trennen.</p></div>`;
  } else {
    CATS.forEach(([id, name, e]) => {
      const g = open.filter(i => (CAT[i.cat] ? i.cat : 'sonst') === id).sort((a, b) => a.text.localeCompare(b.text, 'de'));
      if(!g.length) return;
      html += `<div class="ls-group"><div class="ls-gh"><span class="e">${e}</span>${E(name)}<span class="n">${g.length}</span></div><ul class="ls-ul">${g.map(shopRow).join('')}</ul></div>`;
    });
  }
  if(done.length){
    html += `<div class="ls-group"><div class="ls-gh"><button class="ls-fold" data-ls="fold" aria-expanded="${showDone}">${icon('r')}Erledigt · ${done.length}</button>
      <button class="btn btn-soft btn-sm" data-ls="clear">Erledigte leeren</button></div>
      ${showDone ? `<ul class="ls-ul">${done.slice(0, 60).map(shopRow).join('')}</ul>` : ''}</div>`;
  }
  if(open.length) html += `<p class="ls-hint">Tippen = abhaken · nach links wischen = löschen</p>`;
  return html;
}
async function addShop(text, listId){
  const pieces = String(text || '').split(/[,;\n]+/).map(parseShop).filter(Boolean);
  if(!pieces.length) return 0;
  listId = listId || curList('shop').id;
  const exist = listItems(listId), out = [];
  let dupe = 0;
  pieces.forEach(p => {
    const k = norm(p.text), ex = exist.find(i => norm(i.text) === k) || out.find(i => norm(i.text) === k);
    if(ex && !ex.done && !out.includes(ex)){ dupe++; if(p.qty && p.qty !== ex.qty) out.push(Object.assign({}, ex, { qty: p.qty })); return; }
    if(ex && out.includes(ex)) return;
    const cat = guessCat(p.text);
    out.push(ex ? Object.assign({}, ex, { done: false, doneAt: 0, qty: p.qty || ex.qty || '', by: meId() })
      : { id: C().uuid(), listId, text: p.text, qty: p.qty, cat, done: false, by: meId(), created: Date.now() });
    histAdd(p.text, null);
  });
  if(out.length) await batch('listitems', out);
  if(dupe && !out.length) C().toast('Steht schon auf der Liste 💗');
  else if(out.length) maybeNotify();
  return out.length;
}
function maybeNotify(){
  const p = C().partner; if(!p) return;
  const pref = items('listprefs').find(x => x.id === p.id);
  if(!pref || !pref.notify) return;
  const last = lsx.get('lsnotat', 0);
  if(Date.now() - last < 15 * 60e3) return;
  lsx.set('lsnotat', Date.now());
  C().notify('🛒 ' + C().firstName(C().me) + ' hat die Einkaufsliste ergänzt', 'Schau mal rein, bevor du einkaufen gehst.', 'lists');
}
function toggleItem(id, el){
  const it = items('listitems').find(x => x.id === id); if(!it) return;
  const nowDone = !it.done;
  const row = el && el.closest('.ls-it');
  if(nowDone && row){ row.classList.add('ls-checking'); if(navigator.vibrate) try{ navigator.vibrate(10); }catch(e){} }
  else if(row){ row.classList.remove('ls-done'); }
  const go = () => up('listitems', Object.assign({}, it, { done: nowDone, doneAt: nowDone ? Date.now() : 0, doneBy: nowDone ? meId() : '' }));
  if(nowDone && it.text) histAdd(it.text, it.cat);
  setTimeout(go, nowDone ? 420 : 120);
}
function openItemEdit(id){
  const it = items('listitems').find(x => x.id === id); if(!it) return;
  const isShop = getLists('shop').some(l => l.id === it.listId);
  if(!isShop) return openTodoEdit(it);
  let cat = CAT[it.cat] ? it.cat : 'sonst';
  const body = sheet(`<form id="lsItemForm" autocomplete="off" class="stack">
    <label class="field"><span>Was?</span><input class="input" name="text" value="${E(it.text)}" maxlength="80" required></label>
    <label class="field"><span>Menge</span><input class="input" name="qty" value="${E(it.qty || '')}" placeholder="z. B. 2×, 500 g" maxlength="16"></label>
    <div><span class="label">Kategorie</span><div class="chips">${CATS.map(c => `<button type="button" class="chip" data-cat="${c[0]}" aria-pressed="${c[0] === cat}">${c[2]} ${c[1]}</button>`).join('')}</div></div>
    <p class="tiny faint">${it.by ? 'Hinzugefügt von ' + E(C().firstName(C().memberById(it.by))) + ' · ' : ''}${E(C().fmt.rel(it.created || it.at))}</p>
    <div class="btn-row" style="margin-top:20px"><button type="button" class="btn btn-danger" data-del>${icon('trash', 'sm')}Löschen</button><button class="btn btn-primary">Speichern</button></div></form>`,
    { title: 'Eintrag', onClose: () => C().rerender() });
  body.onclick = e => {
    const c = e.target.closest('[data-cat]');
    if(c){ cat = c.dataset.cat; body.querySelectorAll('[data-cat]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === cat)); return; }
    if(e.target.closest('[data-del]')){ rm('listitems', it.id); C().closeSheet(); C().toast('Gelöscht'); }
  };
  body.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const f = e.target, text = cap(f.text.value.trim()); if(!text) return;
    if(cat !== it.cat) histAdd(text, cat);
    up('listitems', Object.assign({}, it, { text, qty: f.qty.value.trim(), cat }));
    C().closeSheet();
  };
}

/* ---------------- To-dos ---------------- */
function weekendIso(){ const d = new Date(), wd = d.getDay(); const add = wd === 6 || wd === 0 ? 0 : 6 - wd; d.setDate(d.getDate() + add); return C().fmt.iso(d); }
function todoOpts(){
  const ms = C().members, p = C().partner;
  const custom = addDue && ![todayIso(), addDays(1), weekendIso()].includes(addDue);
  return `<div class="ls-opts" role="group" aria-label="Optionen für die neue Aufgabe">
    <button type="button" class="chip" data-ls="due" data-v="${todayIso()}" aria-pressed="${addDue === todayIso()}">Heute</button>
    <button type="button" class="chip" data-ls="due" data-v="${addDays(1)}" aria-pressed="${addDue === addDays(1)}">Morgen</button>
    ${weekendIso() !== todayIso() ? `<button type="button" class="chip" data-ls="due" data-v="${weekendIso()}" aria-pressed="${addDue === weekendIso()}">Wochenende</button>` : ''}
    <label class="chip ls-datechip" aria-pressed="${custom}">📅 ${custom ? E(C().fmt.dateShort(C().fmt.parse(addDue))) : 'Datum'}<input type="date" data-ls-date aria-label="Datum wählen" value="${custom ? E(addDue) : ''}"></label>
    ${p ? `<span class="sep"></span>
    <button type="button" class="chip" data-ls="who" data-v="${E(meId())}" aria-pressed="${addWho === meId()}">Ich</button>
    <button type="button" class="chip" data-ls="who" data-v="${E(p.id)}" aria-pressed="${addWho === p.id}">${E(C().firstName(p))}</button>
    <button type="button" class="chip" data-ls="who" data-v="both" aria-pressed="${addWho === 'both' || !ms.some(m => m.id === addWho)}">Beide</button>` : ''}
  </div>`;
}
function dueInfo(due){
  if(!due) return { txt: '', cls: '' };
  const d = C().fmt.daysBetween(C().fmt.today(), C().fmt.parse(due));
  if(d < 0) return { txt: d === -1 ? 'seit gestern fällig' : 'überfällig seit ' + C().fmt.dateShort(C().fmt.parse(due)), cls: 'over' };
  if(d === 0) return { txt: 'heute', cls: 'today' };
  if(d === 1) return { txt: 'morgen', cls: '' };
  if(d < 7) return { txt: C().fmt.weekday(C().fmt.parse(due), true), cls: '' };
  return { txt: C().fmt.date(C().fmt.parse(due), { weekday: 'short', day: 'numeric', month: 'short' }), cls: '' };
}
function todoRow(i){
  const di = dueInfo(i.done ? '' : i.due);
  const whoTxt = i.who && i.who !== 'both' ? (i.who === meId() ? 'für dich' : 'für ' + C().firstName(C().memberById(i.who))) : '';
  const subt = [di.txt, whoTxt, i.done && i.doneBy ? 'erledigt von ' + C().firstName(C().memberById(i.doneBy)) : ''].filter(Boolean).join(' · ');
  return `<li class="ls-it${i.done ? ' ls-done' : ''}" data-swipe data-id="${E(i.id)}"><div class="ls-row${di.cls === 'over' ? ' over' : ''}" data-ls="edit" data-id="${E(i.id)}" role="button" tabindex="0">
    <button class="ls-ck" data-ls="tog" data-id="${E(i.id)}" aria-label="${i.done ? 'Wieder öffnen' : 'Erledigt'}: ${E(i.text)}" aria-pressed="${!!i.done}">${icon('check')}</button>
    <span class="ls-tx"><b>${E(i.text)}</b>${subt ? `<span class="ls-sub ${di.cls}">${E(subt)}</span>` : ''}</span>
    ${C().partner ? whoAv(i.who) : ''}</div></li>`;
}
function todoBody(){
  const cur = curList('todo'), me = meId(), p = C().partner;
  let all = listItems(cur.id);
  if(todoFilter !== 'all') all = all.filter(i => !i.who || i.who === 'both' || i.who === todoFilter);
  const t = todayIso();
  const open = all.filter(i => !i.done);
  const today = open.filter(i => i.due && i.due <= t).sort((a, b) => a.due.localeCompare(b.due));
  const later = open.filter(i => !i.due || i.due > t).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.created || a.at) - (b.created || b.at));
  const done = all.filter(i => i.done).sort((a, b) => (b.doneAt || b.at) - (a.doneAt || a.at));
  const showDone = lsx.get('lsdone', 0) === 1;
  let html = p ? `<div class="ls-scroll" style="margin-top:14px" role="group" aria-label="Filter">
    <button class="chip" data-ls="tf" data-v="all" aria-pressed="${todoFilter === 'all'}">Alle</button>
    <button class="chip" data-ls="tf" data-v="${E(me)}" aria-pressed="${todoFilter === me}">Für mich</button>
    <button class="chip" data-ls="tf" data-v="${E(p.id)}" aria-pressed="${todoFilter === p.id}">Für ${E(C().firstName(p))}</button></div>` : '';
  if(!open.length){
    html += `<div class="card ls-empty empty" style="margin-top:16px">${C().mascot('pi', { heart: !!done.length, cls: 'sway' })}<h3>${done.length ? 'Alles erledigt!' : 'Nichts zu tun'}</h3><p>${done.length ? 'Zeit für euch zwei 💞' : 'Müll rausbringen, Geschenk besorgen, Arzt anrufen – hier landet alles, was ihr nicht vergessen wollt.'}</p></div>`;
  }
  if(today.length) html += `<div class="ls-group"><div class="ls-gh"><span class="e">☀️</span>Heute<span class="n">${today.length}</span></div><ul class="ls-ul">${today.map(todoRow).join('')}</ul></div>`;
  if(later.length) html += `<div class="ls-group"><div class="ls-gh"><span class="e">🗓️</span>Demnächst<span class="n">${later.length}</span></div><ul class="ls-ul">${later.map(todoRow).join('')}</ul></div>`;
  if(done.length) html += `<div class="ls-group"><div class="ls-gh"><button class="ls-fold" data-ls="fold" aria-expanded="${showDone}">${icon('r')}Erledigt · ${done.length}</button>
    <button class="btn btn-soft btn-sm" data-ls="clear">Leeren</button></div>${showDone ? `<ul class="ls-ul">${done.slice(0, 40).map(todoRow).join('')}</ul>` : ''}</div>`;
  if(open.length) html += `<p class="ls-hint">Kreis = erledigt · antippen = bearbeiten · wischen = löschen</p>`;
  return html;
}
async function addTodo(text){
  text = cap(String(text || '').trim()).slice(0, 140); if(!text) return;
  let due = addDue;
  const m = text.match(/^(.*?)\s+(heute|morgen|übermorgen)$/i);
  if(m && !due){ text = m[1]; due = { heute: todayIso(), morgen: addDays(1), 'übermorgen': addDays(2) }[m[2].toLowerCase()]; }
  const who = addWho === 'both' || C().members.some(x => x.id === addWho) ? addWho : 'both';
  await up('listitems', { listId: curList('todo').id, text, due: due || '', who, done: false, by: meId(), created: Date.now() });
  addDue = '';
  const o = R && R.querySelector('.ls-opts-wrap'); if(o) o.innerHTML = todoOpts();
}
function openTodoEdit(it){
  const isNew = !it;
  it = it || { listId: curList('todo').id, text: '', due: '', who: 'both' };
  let who = it.who || 'both';
  const p = C().partner;
  const body = sheet(`<form id="lsTodoForm" autocomplete="off" class="stack">
    <label class="field"><span>Aufgabe</span><input class="input" name="text" value="${E(it.text)}" maxlength="140" required></label>
    <label class="field"><span>Fällig am (optional)</span><input class="input" type="date" name="due" value="${E(it.due || '')}"></label>
    ${p ? `<div><span class="label">Wer kümmert sich?</span><div class="chips">
      <button type="button" class="chip" data-who="${E(meId())}" aria-pressed="${who === meId()}">Ich</button>
      <button type="button" class="chip" data-who="${E(p.id)}" aria-pressed="${who === p.id}">${E(C().firstName(p))}</button>
      <button type="button" class="chip" data-who="both" aria-pressed="${who === 'both'}">Beide</button></div></div>` : ''}
    ${!isNew && it.by ? `<p class="tiny faint">Angelegt von ${E(C().firstName(C().memberById(it.by)))} · ${E(C().fmt.rel(it.created || it.at))}</p>` : ''}
    <div class="btn-row" style="margin-top:20px">${isNew ? '' : `<button type="button" class="btn btn-danger" data-del>${icon('trash', 'sm')}Löschen</button>`}<button class="btn btn-primary">Speichern</button></div></form>`,
    { title: isNew ? 'Neue Aufgabe' : 'Aufgabe', onClose: () => C().rerender() });
  body.onclick = e => {
    const w = e.target.closest('[data-who]');
    if(w){ who = w.dataset.who; body.querySelectorAll('[data-who]').forEach(b => b.setAttribute('aria-pressed', b.dataset.who === who)); return; }
    if(e.target.closest('[data-del]')){ rm('listitems', it.id); C().closeSheet(); C().toast('Gelöscht'); }
  };
  body.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const f = e.target, text = cap(f.text.value.trim()); if(!text) return;
    up('listitems', Object.assign({}, it, { text, due: f.due.value || '', who, by: it.by || meId(), created: it.created || Date.now(), done: !!it.done }));
    C().closeSheet();
  };
}

/* ---------------- Listen verwalten ---------------- */
function openLists(kind){
  const draw = () => {
    const ls = getLists(kind), p = C().partner;
    const pref = items('listprefs').find(x => x.id === meId());
    return `<p class="small muted" style="margin-bottom:12px">${kind === 'shop' ? 'Zum Beispiel „Supermarkt“, „Drogerie“ oder „Wochenmarkt“.' : 'Zum Beispiel „Wohnung“, „Urlaub“ oder „Hochzeit“.'}</p>
      <ul class="list ls-mlist">${ls.map(l => `<li class="row"><input class="input" data-name="${E(l.id)}" value="${E(l.name)}" maxlength="30" aria-label="Name der Liste">
        ${l.id === DEF[kind].id ? `<span class="tiny faint" style="width:44px;text-align:center">Start</span>` : `<button type="button" class="btn btn-danger btn-icon btn-sm" data-dellist="${E(l.id)}" aria-label="Liste ${E(l.name)} löschen">${icon('trash', 'sm')}</button>`}</li>`).join('')}</ul>
      <form class="ls-add" style="margin-top:14px" data-newlist autocomplete="off"><span class="ls-add-ico">${icon('plus', 'sm')}</span><input class="input" name="n" placeholder="Neue Liste" maxlength="30" aria-label="Name der neuen Liste"><button class="btn btn-primary btn-sm">Anlegen</button></form>
      ${kind === 'shop' ? `<div class="card card-soft" style="margin-top:18px"><label class="between"><span class="grow"><b>Mitteilung an mich</b><span class="row-sub">Wenn ${E(pName())} etwas auf die Einkaufsliste schreibt. Höchstens alle 15 Minuten, ohne Inhalte.</span></span>
        <input type="checkbox" class="toggle" data-notify ${pref && pref.notify ? 'checked' : ''} ${p ? '' : 'disabled'}></label>
        <p class="hint" style="margin-left:0">Funktioniert, wenn unter „Mehr“ die Mitteilungen an sind.</p></div>` : ''}`;
  };
  const body = sheet(draw(), { title: kind === 'shop' ? 'Einkaufslisten' : 'To-do-Listen', onClose: () => C().rerender() });
  const redraw = () => { body.innerHTML = draw(); };
  body.onchange = e => {
    const n = e.target.dataset && e.target.dataset.name;
    if(n !== undefined && e.target.value.trim()){
      const l = getLists(kind).find(x => x.id === n);
      if(l) up('lists', { id: l.id, name: e.target.value.trim().slice(0, 30), kind, created: l.created || Date.now() });
    }
    if(e.target.matches('[data-notify]')){
      up('listprefs', { id: meId(), notify: e.target.checked });
      C().toast(e.target.checked ? 'Ich sag dir Bescheid 💌' : 'Keine Mitteilungen mehr');
    }
  };
  body.onsubmit = async e => {
    e.preventDefault();
    const name = e.target.n.value.trim().slice(0, 30); if(!name) return;
    const l = await up('lists', { name, kind, created: Date.now() });
    setCurList(kind, l.id); redraw(); C().toast('Liste „' + name + '“ angelegt');
  };
  body.onclick = async e => {
    const d = e.target.closest('[data-dellist]'); if(!d) return;
    const l = getLists(kind).find(x => x.id === d.dataset.dellist); if(!l) return;
    const n = listItems(l.id).length;
    if(!(await C().confirm(`Liste <b>${E(l.name)}</b>${n ? ` mit ${n} Einträgen` : ''} löschen?`, { ok: 'Löschen', danger: true }))) { C().rerender(); return; }
    await batch('listitems', listItems(l.id).map(i => ({ id: i.id, deleted: true })));
    await rm('lists', l.id);
    C().toast('Liste gelöscht'); C().rerender();
  };
}

/* ---------------- Rezepte ---------------- */
function recEmoji(r){
  const t = norm(r.title + ' ' + (r.tags || []).join(' '));
  const map = [['pizza', '🍕'], ['burger', '🍔'], ['curry', '🍛'], ['suppe', '🍲'], ['eintopf', '🍲'], ['salat', '🥗'], ['bowl', '🥗'], ['pasta', '🍝'], ['nudel', '🍝'], ['spaghetti', '🍝'], ['lasagne', '🍝'],
    ['risotto', '🍚'], ['reis', '🍚'], ['sushi', '🍣'], ['taco', '🌮'], ['wrap', '🌯'], ['kuchen', '🍰'], ['torte', '🎂'], ['backen', '🧁'], ['dessert', '🍮'], ['eis', '🍨'], ['pfannkuchen', '🥞'], ['pancake', '🥞'],
    ['frühstück', '🥐'], ['brot', '🍞'], ['fisch', '🐟'], ['lachs', '🐟'], ['hähnchen', '🍗'], ['steak', '🥩'], ['vegan', '🌱'], ['vegetarisch', '🥕']];
  const f = map.find(m => t.includes(m[0]));
  return f ? f[1] : '🍽️';
}
function thumb(r){ return okUrl(r.img) ? `<span class="ls-thumb"><img src="${E(r.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()"></span>` : `<span class="ls-thumb" aria-hidden="true">${recEmoji(r)}</span>`; }
function recFiltered(){
  const qq = norm(q);
  return items('recipes').filter(r => {
    if(recTag === 'fav' && !r.fav) return false;
    if(recTag && recTag !== 'fav' && !(r.tags || []).includes(recTag)) return false;
    if(qq && !norm(r.title + ' ' + (r.tags || []).join(' ') + ' ' + (r.ingredients || []).join(' ')).includes(qq)) return false;
    return true;
  }).sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || a.title.localeCompare(b.title, 'de'));
}
function recTagsHtml(){
  const all = items('recipes'); if(!all.length) return '';
  const used = [];
  all.forEach(r => (r.tags || []).forEach(t => { if(!used.includes(t)) used.push(t); }));
  used.sort((a, b) => (RTAGS.indexOf(a) + 1 || 99) - (RTAGS.indexOf(b) + 1 || 99));
  const chips = [['', 'Alle']].concat(all.some(r => r.fav) ? [['fav', '❤️ Lieblinge']] : []).concat(used.map(t => [t, t]));
  return `<div class="ls-scroll" role="group" aria-label="Filter">${chips.map(c => `<button class="chip" data-ls="rtag" data-v="${E(c[0])}" aria-pressed="${recTag === c[0]}">${E(c[1])}</button>`).join('')}</div>`;
}
function recBody(){
  const all = items('recipes');
  if(!all.length) return `<div class="card ls-empty empty" style="margin-top:16px">${C().mascot('mo', { heart: true, cls: 'sway' })}<h3>Euer Kochbuch ist leer</h3>
    <p>Sammelt eure Lieblingsrezepte – und schickt die Zutaten mit einem Tipp auf die Einkaufsliste.</p>
    <div class="btn-row" style="margin-top:18px"><button class="btn btn-primary" data-ls="newrec">${icon('plus', 'sm')}Rezept</button><button class="btn btn-soft" data-ls="importrec">Text einfügen</button></div></div>`;
  const list = recFiltered();
  const size = Math.round(JSON.stringify(C().state.recipes || []).length * 1.4 / 1024);
  return `<div class="section-title" style="margin-top:20px">Kochbuch <span class="end"><button class="btn btn-soft btn-sm" data-ls="newrec">${icon('plus', 'sm')}Rezept</button></span></div>
    ${list.length ? `<div class="ls-ul">${list.map(r => `<button class="ls-rec" data-ls="rec" data-id="${E(r.id)}">${thumb(r)}
      <span class="ls-tx"><b>${E(r.title)}</b><span class="ls-sub">${E([r.time ? r.time + ' Min.' : '', r.portions ? r.portions + ' Port.' : '', (r.tags || []).slice(0, 2).join(', '), r.cooked ? r.cooked + '× gekocht' : ''].filter(Boolean).join(' · ') || 'Rezept')}</span></span>
      ${r.fav ? '<span class="ls-fav" aria-label="Lieblingsrezept">❤️</span>' : ''}${icon('r', 'sm')}</button>`).join('')}</div>`
    : `<div class="card ls-empty empty">${C().mascot('blu', { size: 70 })}<h3>Nichts gefunden</h3><p>Probier ein anderes Wort oder einen anderen Filter.</p></div>`}
    <p class="ls-hint">${all.length} ${all.length === 1 ? 'Rezept' : 'Rezepte'} · ca. ${size} KB von eurem Speicher</p>`;
}
function parseAmt(line){
  const m = String(line).match(/^\s*(\d+\s+\d\/\d|\d+\/\d+|\d+(?:[.,]\d+)?\s?[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*(.*)$/);
  if(!m) return null;
  const toN = s => {
    s = s.trim(); let n = 0;
    const mixed = s.match(/^(\d+)\s+(\d)\/(\d)$/); if(mixed) return +mixed[1] + mixed[2] / mixed[3];
    const fr = s.match(/^(\d+)\/(\d+)$/); if(fr) return fr[1] / fr[2];
    const last = s.slice(-1); if(FR[last]){ n = FR[last]; s = s.slice(0, -1).trim(); }
    return n + (s ? parseFloat(s.replace(',', '.')) : 0);
  };
  return { n: toN(m[1]), n2: m[2] ? toN(m[2]) : null, rest: m[3] };
}
function scaleLine(line, f){
  const a = parseAmt(line);
  if(!a || f === 1) return { amt: a ? line.slice(0, line.length - a.rest.length).trim() : '', rest: a ? a.rest : line };
  return { amt: fmtNum(a.n * f) + (a.n2 ? '–' + fmtNum(a.n2 * f) : ''), rest: a.rest };
}
function ingToShop(line, f){
  const s = scaleLine(line, f);
  let rest = s.rest.replace(/\(.*?\)/g, '').trim(), unit = '';
  const w = rest.split(/\s+/);
  if(w.length > 1 && UNITS.includes(w[0].toLowerCase().replace(/\.$/, ''))){ unit = w.shift(); rest = w.join(' '); }
  rest = rest.replace(/,.*$/, '').trim();
  return { text: cap(rest).slice(0, 80), qty: (s.amt + (unit ? ' ' + unit : '')).trim().slice(0, 16) };
}
let detailPortions = 0;
function openRecipe(id){
  const r0 = items('recipes').find(x => x.id === id); if(!r0) return;
  const r = Object.assign({}, r0);
  const base = +r.portions || 0;
  detailPortions = base || 0;
  const sel = {};
  (r.ingredients || []).forEach((l, i) => { if(!/:$/.test(l.trim())) sel[i] = !STAPLES.test(ingToShop(l, 1).text.trim()); });
  const shopLs = getLists('shop');
  const draw = () => {
    const f = base && detailPortions ? detailPortions / base : 1;
    const n = Object.values(sel).filter(Boolean).length;
    return `${okUrl(r.img) ? `<img class="ls-r-img" src="${E(r.img)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      <div class="ls-badges">${r.fav ? '<span class="badge">❤️ Lieblingsrezept</span>' : ''}${r.time ? `<span class="badge">⏱ ${E(r.time)} Min.</span>` : ''}${(r.tags || []).map(t => `<span class="badge">${E(t)}</span>`).join('')}${r.cooked ? `<span class="badge ok">${r.cooked}× gekocht</span>` : ''}</div>
      ${(r.ingredients || []).length ? `<div class="ls-h4">Zutaten${base ? `<span class="end ls-scale"><button type="button" data-sc="-1" aria-label="Weniger Portionen">−</button><b>${detailPortions} ${detailPortions === 1 ? 'Portion' : 'Portionen'}</b><button type="button" data-sc="1" aria-label="Mehr Portionen">+</button></span>` : ''}</div>
      <div class="card" style="padding:6px 16px"><ul class="ls-ing">${r.ingredients.map((l, i) => {
        if(/:$/.test(l.trim())) return `<li class="h">${E(l)}</li>`;
        const s = scaleLine(l, f);
        return `<li><label><input type="checkbox" data-ing="${i}" ${sel[i] ? 'checked' : ''}><span>${s.amt ? `<span class="amt">${E(s.amt)}</span> ` : ''}${E(s.rest)}</span></label></li>`;
      }).join('')}</ul></div>` : ''}
      ${(r.steps || []).length ? `<div class="ls-h4">Zubereitung</div><ol class="ls-steps">${r.steps.map(s => `<li>${E(s)}</li>`).join('')}</ol>` : ''}
      ${r.notes ? `<div class="ls-h4">Notizen</div><div class="card card-soft small" style="white-space:pre-wrap">${E(r.notes)}</div>` : ''}
      ${okUrl(r.url) ? `<p class="small" style="margin-top:16px">${icon('link', 'sm')} <a href="${E(r.url)}" target="_blank" rel="noopener noreferrer">Originalrezept öffnen</a></p>` : ''}
      <div class="btn-row" style="margin-top:20px"><button type="button" class="btn btn-line btn-sm" data-fav>${r.fav ? '💔 Kein Liebling' : '❤️ Liebling'}</button><button type="button" class="btn btn-line btn-sm" data-cooked>🍳 Heute gekocht</button></div>
      <div class="btn-row" style="margin-top:10px"><button type="button" class="btn btn-ghost btn-sm" data-edit>${icon('pen', 'sm')}Bearbeiten</button><button type="button" class="btn btn-ghost btn-sm" style="color:var(--danger)" data-del>${icon('trash', 'sm')}Löschen</button></div>
      ${(r.ingredients || []).length ? `<div class="ls-sticky stack-sm">${shopLs.length > 1 ? `<label class="hstack small muted" style="font-weight:650"><span style="flex:none">Auf die Liste</span><select class="select" style="min-height:42px;padding:8px 14px" data-target aria-label="Einkaufsliste wählen">${shopLs.map(l => `<option value="${E(l.id)}" ${l.id === curList('shop').id ? 'selected' : ''}>${E(l.name)}</option>`).join('')}</select></label>` : ''}
        <button type="button" class="btn btn-primary btn-block" data-toshop ${n ? '' : 'disabled'}>🛒 ${n} ${n === 1 ? 'Zutat' : 'Zutaten'} auf die Einkaufsliste</button></div>` : ''}`;
  };
  const body = sheet(draw(), { title: r.title, onClose: () => C().rerender() });
  const redraw = () => { const st = document.getElementById('sheet').scrollTop; body.innerHTML = draw(); document.getElementById('sheet').scrollTop = st; };
  body.onchange = e => { const i = e.target.dataset && e.target.dataset.ing; if(i !== undefined){ sel[i] = e.target.checked; const b = body.querySelector('[data-toshop]'); const n = Object.values(sel).filter(Boolean).length; if(b){ b.disabled = !n; b.textContent = `🛒 ${n} ${n === 1 ? 'Zutat' : 'Zutaten'} auf die Einkaufsliste`; } } };
  body.onclick = async e => {
    const t = e.target;
    const sc = t.closest('[data-sc]');
    if(sc){ detailPortions = Math.max(1, Math.min(40, detailPortions + +sc.dataset.sc)); redraw(); return; }
    if(t.closest('[data-fav]')){ r.fav = !r.fav; await up('recipes', r); if(r.fav) C().hearts(t.closest('[data-fav]'), 6); redraw(); return; }
    if(t.closest('[data-cooked]')){ r.cooked = (r.cooked || 0) + 1; r.lastCooked = todayIso(); await up('recipes', r); C().hearts(t.closest('[data-cooked]'), 5, ['🍳', '💗', '✨']); C().toast('Guten Appetit, ihr zwei 💗'); redraw(); return; }
    if(t.closest('[data-edit]')) return openRecipeEdit(r);
    if(t.closest('[data-del]')){
      if(await C().confirm(`Rezept <b>${E(r.title)}</b> löschen?`, { ok: 'Löschen', danger: true })){ await rm('recipes', r.id); C().toast('Rezept gelöscht'); }
      C().rerender(); return;
    }
    if(t.closest('[data-toshop]')){
      const f = base && detailPortions ? detailPortions / base : 1;
      const tgtSel = body.querySelector('[data-target]');
      const target = tgtSel ? tgtSel.value : curList('shop').id;
      const exist = listItems(target), out = [];
      let skip = 0;
      (r.ingredients || []).forEach((l, i) => {
        if(!sel[i]) return;
        const p = ingToShop(l, f); if(!p.text) return;
        const ex = exist.find(x => norm(x.text) === norm(p.text));
        if(ex && !ex.done){ skip++; return; }
        out.push(ex ? Object.assign({}, ex, { done: false, doneAt: 0, qty: p.qty, rec: r.id, by: meId() })
          : { id: C().uuid(), listId: target, text: p.text, qty: p.qty, cat: guessCat(p.text), done: false, by: meId(), rec: r.id, created: Date.now() });
      });
      if(out.length){ await batch('listitems', out); maybeNotify(); }
      setCurList('shop', target);
      C().hearts(t.closest('[data-toshop]'), 5, ['🛒', '💗', '🥕']);
      C().toast(out.length ? `${out.length} ${out.length === 1 ? 'Zutat' : 'Zutaten'} auf der Liste${skip ? ` · ${skip} stand${skip === 1 ? '' : 'en'} schon drauf` : ''} 🛒` : 'Stand schon alles auf der Liste 💗');
      return;
    }
  };
}
function parseRecipeText(txt){
  const out = { title: '', portions: '', time: '', ingredients: [], steps: [] };
  let mode = '', stepBuf = [];
  const lines = String(txt || '').split(/\r?\n/).map(l => l.replace(/^[\s•\-*▢☐▪●◦·]+/, '').trim());
  const isIng = l => l.length < 90 && /^(\d|[½¼¾⅓⅔⅛]|ca\.|etwas|eine?n?\s|prise|msp|n\.\s?b\.|nach belieben|1\/2)/i.test(l) && !/^\d+\s*[.)]\s/.test(l) && !/^schritt/i.test(l);
  for(let l of lines){
    if(!l) continue;
    if(/^(zutaten|einkaufsliste|ingredients|du brauchst|das brauchst du)\b/i.test(l)){ mode = 'ing'; const pm = l.match(/(\d+)\s*(portion|person|stück)/i); if(pm) out.portions = pm[1]; continue; }
    if(/^(zubereitung|anleitung|so geht'?s|schritte|zubereitungsschritte|instructions|method|directions|und so geht'?s)\b/i.test(l)){ mode = 'steps'; continue; }
    const pm = l.match(/(?:für\s+)?(\d+)\s*(portionen|personen|stück|servings)/i) || l.match(/^für\s+(\d+)\b/i);
    const tm = l.match(/(\d+)\s*(min|minuten)\b/i), hm = l.match(/(\d+(?:[.,]\d+)?)\s*(std|stunden?|h)\b/i);
    const meta = l.length < 50 && (pm || /^(arbeitszeit|zubereitungszeit|gesamtzeit|kochzeit|backzeit|zeit|dauer|portionen|schwierigkeit)\b/i.test(l));
    if(pm && !out.portions) out.portions = pm[1];
    if(meta && !out.time && (tm || hm)) out.time = String(tm ? +tm[1] : Math.round(parseFloat(hm[1].replace(',', '.')) * 60));
    if(meta) continue;
    if(!out.title && !mode && !isIng(l) && l.length < 70 && !out.ingredients.length){ out.title = l.replace(/[:.]$/, ''); continue; }
    if(mode === 'ing' && (l.length < 90 || isIng(l)) && !/^\d+\s*[.)]\s/.test(l)){ out.ingredients.push(l); continue; }
    if(mode === 'steps' || l.length >= 90 || /^\d+\s*[.)]\s/.test(l) || /^schritt\s*\d/i.test(l)){ mode = mode || 'steps'; out.steps.push(l.replace(/^(schritt\s*)?\d+\s*[.):]\s*/i, '')); continue; }
    if(isIng(l)) out.ingredients.push(l); else if(out.ingredients.length && !out.steps.length && l.length < 40) out.ingredients.push(l); else out.steps.push(l);
  }
  if(!out.time){ const tm = String(txt).match(/(\d+)\s*(min|minuten)\b/i); if(tm) out.time = tm[1]; }
  out.ingredients = out.ingredients.slice(0, 60).map(s => s.slice(0, 120));
  out.steps = out.steps.slice(0, 40).map(s => s.slice(0, 600));
  return out;
}
function openRecipeEdit(r, withImport){
  const isNew = !r;
  r = Object.assign({ title: '', portions: 2, time: '', ingredients: [], steps: [], tags: [], fav: false, url: '', img: '', notes: '' }, r || {});
  const tags = (r.tags || []).slice();
  const tagChips = () => RTAGS.concat(tags.filter(t => !RTAGS.includes(t))).map(t => `<button type="button" class="chip" data-tag="${E(t)}" aria-pressed="${tags.includes(t)}">${E(t)}</button>`).join('');
  const body = sheet(`<form id="lsRecForm" autocomplete="off" class="stack">
    <details class="card card-soft" ${withImport ? 'open' : ''}><summary style="cursor:pointer;font-weight:650">📋 Rezepttext einfügen & aufteilen</summary>
      <p class="small muted" style="margin:10px 0">Kopier ein Rezept (z. B. von einer Website oder aus WhatsApp) hier rein. Ich sortiere Zutaten und Schritte für dich.</p>
      <textarea class="textarea" data-import rows="6" placeholder="Spaghetti Carbonara&#10;Für 2 Personen&#10;200 g Spaghetti&#10;2 Eier&#10;…&#10;1. Nudeln kochen …"></textarea>
      <button type="button" class="btn btn-soft btn-block" style="margin-top:10px" data-split>Aufteilen ✨</button></details>
    <label class="field"><span>Titel</span><input class="input" name="title" value="${E(r.title)}" maxlength="80" required placeholder="z. B. Omas Lasagne"></label>
    <div class="grid2"><label class="field" style="margin:0"><span>Portionen</span><input class="input" name="portions" type="number" inputmode="numeric" min="1" max="40" value="${E(r.portions || '')}"></label>
      <label class="field" style="margin:0"><span>Zeit (Min.)</span><input class="input" name="time" type="number" inputmode="numeric" min="0" max="1440" value="${E(r.time || '')}"></label></div>
    <div><span class="label">Tags</span><div class="chips ls-tagpick">${tagChips()}</div>
      <div class="hstack" style="margin-top:8px"><input class="input" data-newtag placeholder="Eigener Tag" maxlength="20" style="min-height:42px"><button type="button" class="btn btn-soft btn-sm" data-addtag>+ Tag</button></div></div>
    <label class="field"><span>Zutaten – eine pro Zeile</span><textarea class="textarea" name="ingredients" rows="6" placeholder="200 g Spaghetti&#10;2 Eier&#10;50 g Parmesan&#10;Für die Soße:">${E((r.ingredients || []).join('\n'))}</textarea></label>
    <label class="field"><span>Zubereitung – ein Schritt pro Zeile</span><textarea class="textarea" name="steps" rows="6" placeholder="Nudeln in Salzwasser kochen.&#10;Eier mit Käse verquirlen.">${E((r.steps || []).join('\n'))}</textarea></label>
    <label class="field"><span>Link zum Original (optional)</span><input class="input" name="url" type="url" inputmode="url" value="${E(r.url || '')}" placeholder="https://…"></label>
    <label class="field"><span>Bild-Link (optional)</span><input class="input" name="img" type="url" inputmode="url" value="${E(r.img || '')}" placeholder="https://…/bild.jpg"><p class="hint">Bilder werden nicht gespeichert, nur der Link – so bleibt euer Speicher schlank.</p></label>
    <label class="field"><span>Notizen</span><textarea class="textarea" name="notes" rows="3" placeholder="z. B. Vivi mag es schärfer 🌶️" maxlength="1500">${E(r.notes || '')}</textarea></label>
    <label class="between card card-soft"><span><b>❤️ Lieblingsrezept</b></span><input type="checkbox" class="toggle" name="fav" ${r.fav ? 'checked' : ''}></label>
    <button class="btn btn-primary btn-block" style="margin-top:20px">${isNew ? 'Rezept speichern' : 'Änderungen speichern'}</button></form>`,
    { title: isNew ? 'Neues Rezept' : 'Rezept bearbeiten', onClose: () => C().rerender() });
  const f = body.querySelector('form');
  body.onclick = e => {
    const t = e.target.closest('[data-tag]');
    if(t){ const v = t.dataset.tag, i = tags.indexOf(v); if(i < 0) tags.push(v); else tags.splice(i, 1); t.setAttribute('aria-pressed', i < 0); return; }
    if(e.target.closest('[data-addtag]')){
      const inp = body.querySelector('[data-newtag]'), v = inp.value.trim().slice(0, 20);
      if(v && !tags.includes(v)){ tags.push(v); body.querySelector('.ls-tagpick').innerHTML = tagChips(); }
      inp.value = ''; return;
    }
    if(e.target.closest('[data-split]')){
      const p = parseRecipeText(body.querySelector('[data-import]').value);
      if(!p.ingredients.length && !p.steps.length){ C().toast('Da hab ich nichts gefunden 🙈'); return; }
      if(p.title && !f.title.value.trim()) f.title.value = p.title.slice(0, 80);
      if(p.portions) f.portions.value = p.portions;
      if(p.time) f.time.value = p.time;
      f.ingredients.value = p.ingredients.join('\n');
      f.steps.value = p.steps.join('\n');
      body.querySelector('details').open = false;
      C().toast(`${p.ingredients.length} Zutaten · ${p.steps.length} Schritte erkannt ✨`);
    }
  };
  body.querySelector('[data-newtag]').onkeydown = e => { if(e.key === 'Enter'){ e.preventDefault(); body.querySelector('[data-addtag]').click(); } };
  f.onsubmit = async e => {
    e.preventDefault();
    const title = f.title.value.trim().slice(0, 80); if(!title) return;
    const lines = s => s.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const rec = Object.assign({}, r, {
      title, portions: Math.max(0, Math.min(40, parseInt(f.portions.value, 10) || 0)), time: Math.max(0, Math.min(1440, parseInt(f.time.value, 10) || 0)) || '',
      ingredients: lines(f.ingredients.value).slice(0, 60).map(s => s.slice(0, 120)), steps: lines(f.steps.value).slice(0, 40).map(s => s.slice(0, 600)),
      tags: tags.slice(0, 12), url: okUrl(f.url.value) ? f.url.value.trim().slice(0, 400) : '', img: okUrl(f.img.value) ? f.img.value.trim().slice(0, 400) : '',
      notes: f.notes.value.trim().slice(0, 1500), fav: f.fav.checked, by: r.by || meId()
    });
    const saved = await up('recipes', rec);
    C().toast(isNew ? 'Rezept gespeichert 💗' : 'Gespeichert');
    openRecipe(saved.id);
  };
}

/* ---------------- Zufalls-Picker ---------------- */
function picker(pool, opts){
  // pool: [{id, e, t}], opts: {title, mascot, color, onPick(item) -> buttons html, again}
  if(!pool.length) return;
  const body = sheet(`<div class="ls-picker">${C().mascot(opts.mascot, { heart: true, color: opts.color })}</div>
    <div class="ls-slot spin" aria-live="polite"><span class="em"></span><span class="t"></span></div><div class="ls-pick-act" style="margin-top:18px;min-height:110px"></div>`,
    { title: opts.title, onClose: () => C().rerender() });
  const slot = body.querySelector('.ls-slot'), act = body.querySelector('.ls-pick-act');
  const show = it => { slot.querySelector('.em').textContent = it.e; slot.querySelector('.t').textContent = it.t; slot.classList.remove('spin'); void slot.offsetWidth; slot.classList.add('spin'); };
  const run = () => {
    act.innerHTML = ''; slot.classList.remove('win');
    const win = pool[Math.floor(Math.random() * pool.length)];
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let n = 0, delay = 60;
    const steps = reduce || pool.length < 2 ? 0 : 16;
    const tick = () => {
      if(!document.getElementById('sheetWrap').classList.contains('open')) return;
      if(n >= steps){
        show(win); slot.classList.remove('spin'); void slot.offsetWidth; slot.classList.add('win');
        const m = body.querySelector('.ls-picker .mascot'); if(m){ m.classList.remove('hop'); void m.offsetWidth; m.classList.add('hop'); }
        C().hearts(slot, 7);
        act.innerHTML = opts.buttons(win) + (pool.length > 1 ? `<button type="button" class="btn btn-ghost btn-block" data-again style="margin-top:6px">🎲 Nochmal</button>` : '');
        return;
      }
      let it = pool[Math.floor(Math.random() * pool.length)];
      show(it); n++; delay *= 1.17; setTimeout(tick, delay);
    };
    tick();
  };
  body.onclick = e => { if(e.target.closest('[data-again]')) return run(); opts.onClick && opts.onClick(e); };
  run();
}
function cookPick(){
  let pool = recFiltered(); if(!pool.length) pool = items('recipes');
  if(!pool.length){ C().toast('Leg zuerst ein Rezept an 🍳'); return openRecipeEdit(null); }
  picker(pool.map(r => ({ id: r.id, e: recEmoji(r), t: r.title })), {
    title: 'Was kochen wir heute?', mascot: 'mo', color: 'var(--peach)',
    buttons: w => `<button type="button" class="btn btn-primary btn-block" data-open="${E(w.id)}">Rezept ansehen</button>`,
    onClick: e => { const o = e.target.closest('[data-open]'); if(o) openRecipe(o.dataset.open); }
  });
}

/* ---------------- Ideen ---------------- */
function ideaRow(i){
  const c = ICAT[i.cat] || ICAT.home;
  const by = i.by && i.by !== meId() && C().memberById(i.by) ? 'Idee von ' + C().firstName(C().memberById(i.by)) : '';
  const subt = i.done ? [i.doneDate ? C().fmt.date(C().fmt.parse(i.doneDate), { day: 'numeric', month: 'short', year: 'numeric' }) : '', i.note].filter(Boolean).join(' · ') : [c.name, by].filter(Boolean).join(' · ');
  return `<li class="ls-it" data-swipe data-id="${E(i.id)}"><div class="ls-row" role="button" tabindex="0" data-ls="idea" data-id="${E(i.id)}">
    <span class="ls-ico" aria-hidden="true">${c.e}</span>
    <span class="ls-tx"><b style="background:none">${E(i.title)}</b>${i.pin && !i.done ? '<span class="ls-pin">als Nächstes</span>' : ''}<span class="ls-sub">${E(subt)}</span>
      ${i.done && i.rating ? `<span class="ls-rate" aria-label="${i.rating} von 5 Herzen">${'❤️'.repeat(i.rating)}</span>` : ''}</span>
    ${i.done ? '' : `<button class="ls-done-btn" data-ls="ideadone" data-id="${E(i.id)}" aria-label="Haben wir gemacht: ${E(i.title)}">${icon('check', 'sm')}</button>`}</div></li>`;
}
function ideasBody(){
  const all = items('ideas');
  if(!all.length) return `<div class="card ls-empty empty" style="margin-top:16px">${C().mascot('pi', { heart: true, cls: 'sway' })}<h3>Eure Date- & Bucket-Liste</h3>
    <p>Sammelt hier alles, was ihr zusammen erleben wollt – vom Filmabend bis zur Weltreise.</p><button class="btn btn-primary" data-ls="starter">✨ Ideen vorschlagen</button></div>`;
  const f = all.filter(i => !ideaCat || i.cat === ideaCat);
  const open = f.filter(i => !i.done).sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || (b.created || b.at) - (a.created || a.at));
  const done = f.filter(i => i.done).sort((a, b) => String(b.doneDate || '').localeCompare(String(a.doneDate || '')));
  let html = '';
  if(open.length) html += `<div class="ls-group"><div class="ls-gh"><span class="e">💡</span>Wollen wir machen<span class="n">${open.length}</span></div><ul class="ls-ul">${open.map(ideaRow).join('')}</ul></div>`;
  else html += `<div class="card ls-empty empty" style="margin-top:16px">${C().mascot('blu', { size: 70 })}<h3>${done.length ? 'Alles erlebt!' : 'Hier ist noch nichts'}</h3><p>Schreib oben eine neue Idee rein.</p></div>`;
  if(done.length) html += `<div class="ls-group"><div class="ls-gh"><span class="e">💞</span>Haben wir gemacht<span class="n">${done.length}</span></div><ul class="ls-ul">${done.map(ideaRow).join('')}</ul></div>`;
  html += `<div class="ls-foot"><button class="btn btn-ghost btn-sm" data-ls="starter">✨ Mehr Ideen vorschlagen</button></div>`;
  return html;
}
async function addStarter(){
  const have = new Set(items('ideas').map(i => norm(i.title)));
  const now = Date.now();
  const add = STARTER.filter(s => !have.has(norm(s[1]))).map((s, k) => ({ id: C().uuid(), title: s[1], cat: s[0], done: false, by: '', created: now - k }));
  if(!add.length){ C().toast('Ihr habt schon alle meine Ideen 💗'); return; }
  await batch('ideas', add);
  C().toast(add.length + ' Ideen für euch ✨');
}
function openIdea(id, markDone){
  const it = items('ideas').find(x => x.id === id); if(!it) return;
  let cat = it.cat || 'home', rating = it.rating || 0;
  const doneMode = markDone || it.done;
  const body = sheet(`<form autocomplete="off" class="stack">
    <label class="field"><span>Idee</span><input class="input" name="title" value="${E(it.title)}" maxlength="140" required></label>
    <div><span class="label">Kategorie</span><div class="chips">${ICATS.map(c => `<button type="button" class="chip" data-c="${c[0]}" aria-pressed="${c[0] === cat}">${c[2]} ${c[1]}</button>`).join('')}</div></div>
    ${doneMode ? `<div class="card card-soft stack"><b>💞 Haben wir gemacht</b>
      <label class="field"><span>Wann?</span><input class="input" type="date" name="doneDate" value="${E(it.doneDate || todayIso())}"></label>
      <div><span class="label">Wie war's?</span><div class="ls-hearts" role="group" aria-label="Bewertung">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-r="${n}" class="${n <= rating ? 'on' : ''}" aria-label="${n} Herzen">❤️</button>`).join('')}</div></div>
      <label class="field"><span>Erinnerung (optional)</span><input class="input" name="note" value="${E(it.note || '')}" maxlength="140" placeholder="z. B. Der beste Sonnenuntergang ever"></label></div>`
    : `<label class="between card card-soft"><span><b>📌 Als Nächstes</b><span class="row-sub">Oben anheften</span></span><input type="checkbox" class="toggle" name="pin" ${it.pin ? 'checked' : ''}></label>`}
    <div class="btn-row" style="margin-top:20px">${it.done ? `<button type="button" class="btn btn-line" data-undo>Nochmal machen</button>` : `<button type="button" class="btn btn-danger" data-del>${icon('trash', 'sm')}Löschen</button>`}<button class="btn btn-primary">${markDone ? 'Gemacht! 💞' : 'Speichern'}</button></div>
    ${it.done ? `<button type="button" class="btn btn-ghost btn-block" style="color:var(--danger)" data-del>Löschen</button>` : ''}</form>`,
    { title: markDone ? 'Wie war\'s?' : 'Idee', onClose: () => C().rerender() });
  body.onclick = async e => {
    const c = e.target.closest('[data-c]');
    if(c){ cat = c.dataset.c; body.querySelectorAll('[data-c]').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === cat)); return; }
    const r = e.target.closest('[data-r]');
    if(r){ rating = +r.dataset.r === rating ? 0 : +r.dataset.r; body.querySelectorAll('[data-r]').forEach(b => b.classList.toggle('on', +b.dataset.r <= rating)); return; }
    if(e.target.closest('[data-undo]')){ await up('ideas', Object.assign({}, it, { done: false, doneDate: '', rating: 0 })); C().closeSheet(); C().toast('Wieder auf der Liste 💡'); return; }
    if(e.target.closest('[data-del]')){ rm('ideas', it.id); C().closeSheet(); C().toast('Idee gelöscht'); }
  };
  body.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, title = f.title.value.trim().slice(0, 140); if(!title) return;
    const upd = Object.assign({}, it, { title, cat });
    if(doneMode){ Object.assign(upd, { done: true, doneDate: f.doneDate.value || todayIso(), rating, note: f.note.value.trim().slice(0, 140), pin: false }); }
    else upd.pin = f.pin.checked;
    const btn = f.querySelector('.btn-primary');
    await up('ideas', upd);
    if(markDone){ C().hearts(btn, 10); C().toast('Schöne Erinnerung gespeichert 💞'); }
    C().closeSheet();
  };
}
function surprise(){
  let pool = items('ideas').filter(i => !i.done && (!ideaCat || i.cat === ideaCat));
  if(!pool.length) pool = items('ideas').filter(i => !i.done);
  if(!pool.length){ C().toast(items('ideas').length ? 'Ihr habt alles erlebt! Neue Ideen? ✨' : 'Ich schlag euch erst ein paar Ideen vor ✨'); if(!items('ideas').length) addStarter(); return; }
  picker(pool.map(i => ({ id: i.id, e: (ICAT[i.cat] || ICAT.home).e, t: i.title })), {
    title: 'Überrasch uns', mascot: 'pi', color: 'var(--lilac)',
    buttons: w => `<button type="button" class="btn btn-primary btn-block" data-pin="${E(w.id)}">Machen wir! 💗</button>`,
    onClick: async e => {
      const p = e.target.closest('[data-pin]'); if(!p) return;
      const it = items('ideas').find(x => x.id === p.dataset.pin); if(!it) return;
      await up('ideas', Object.assign({}, it, { pin: true }));
      C().hearts(p, 10); C().closeSheet(); C().toast('Angeheftet – freut euch drauf 💗');
    }
  });
}

/* =====================================================================
   Events (Delegation auf root)
   ===================================================================== */
function bindRoot(root){
  root.onclick = async e => {
    if(Date.now() < suppress){ e.preventDefault(); e.stopPropagation(); return; }
    if(e.target.matches('[data-ls-date]')){ try{ e.target.showPicker(); }catch(er){} return; }
    const t = e.target.closest('[data-ls]'); if(!t || !root.contains(t)) return;
    const a = t.dataset.ls, v = t.dataset.v, id = t.dataset.id;
    if(a === 'sub'){ sub = v; lsx.set('lssub', v); render(root); window.scrollTo(0, 0); return; }
    if(a === 'list'){ setCurList(sub, v); render(root); return; }
    if(a === 'lists') return openLists(sub);
    if(a === 'tog'){ e.stopPropagation(); return toggleItem(id, t); }
    if(a === 'edit'){ e.stopPropagation(); return openItemEdit(id); }
    if(a === 'sugg'){ await addShop(v); C().hearts(t, 2); return; }
    if(a === 'fold'){ lsx.set('lsdone', lsx.get('lsdone', 0) === 1 ? 0 : 1); refreshBody(); return; }
    if(a === 'clear'){
      const done = listItems(curList(sub).id).filter(i => i.done);
      if(!done.length) return;
      await batch('listitems', done.map(i => ({ id: i.id, deleted: true })));
      C().toast(done.length + ' erledigte ' + (done.length === 1 ? 'Eintrag' : 'Einträge') + ' entfernt ✨'); return;
    }
    if(a === 'due'){ addDue = addDue === v ? '' : v; root.querySelector('.ls-opts-wrap').innerHTML = todoOpts(); return; }
    if(a === 'who'){ addWho = v; root.querySelector('.ls-opts-wrap').innerHTML = todoOpts(); return; }
    if(a === 'tf'){ todoFilter = v; refreshBody(); return; }
    if(a === 'cook') return cookPick();
    if(a === 'rtag'){ recTag = v; root.querySelector('.ls-tags-wrap').innerHTML = recTagsHtml(); refreshBody(); return; }
    if(a === 'rec') return openRecipe(id);
    if(a === 'newrec') return openRecipeEdit(null);
    if(a === 'importrec') return openRecipeEdit(null, true);
    if(a === 'surprise') return surprise();
    if(a === 'icat'){ ideaCat = v; render(root); return; }
    if(a === 'idea') return openIdea(id);
    if(a === 'ideadone'){ e.stopPropagation(); return openIdea(id, true); }
    if(a === 'starter') return addStarter();
  };
  root.onkeydown = e => {
    if((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ls-row[role=button]')){ e.preventDefault(); e.target.click(); }
  };
  root.onsubmit = async e => {
    const f = e.target.closest('[data-ls-form]'); if(!f) return;
    e.preventDefault();
    const inp = f.querySelector('input[name=t]'), val = inp.value.trim(); if(!val) return;
    const kind = f.dataset.lsForm;
    inp.value = ''; draft[kind] = '';
    if(kind === 'shop') await addShop(val);
    else if(kind === 'todo') await addTodo(val);
    else if(kind === 'ideas'){ await up('ideas', { title: cap(val).slice(0, 140), cat: ideaCat || 'home', done: false, by: meId(), created: Date.now() }); }
  };
  root.oninput = e => {
    const f = e.target.closest('[data-ls-form]'); if(f){ draft[f.dataset.lsForm] = e.target.value; return; }
    if(e.target.matches('[data-ls-q]')){ q = e.target.value; refreshBody(); }
  };
  root.onchange = e => {
    if(e.target.matches('[data-ls-date]')){ addDue = e.target.value || ''; root.querySelector('.ls-opts-wrap').innerHTML = todoOpts(); }
  };
  // Hinzufügen-Button soll den Fokus im Eingabefeld lassen (Tastatur bleibt offen)
  root.onmousedown = e => { if(e.target.closest('[data-keep]')) e.preventDefault(); };
  root.onpointerdown = onPointerDown;
  root.oncontextmenu = e => { if(e.target.closest('.ls-it')) e.preventDefault(); };
}

// Wischen (links = löschen) und Langdruck (= bearbeiten)
function onPointerDown(e){
  const li = e.target.closest('.ls-it[data-swipe]');
  if(!li || e.button > 0 || e.target.closest('button.ls-ck,.ls-edit,.ls-done-btn')) return;
  const row = li.querySelector('.ls-row'), x0 = e.clientX, y0 = e.clientY, id = li.dataset.id;
  let dx = 0, mode = '', lp = setTimeout(() => {
    if(mode) return; mode = 'lp'; suppress = Date.now() + 600;
    if(navigator.vibrate) try{ navigator.vibrate(15); }catch(er){}
    if(sub === 'ideas') openIdea(id); else openItemEdit(id);
  }, 520);
  const move = ev => {
    const mx = ev.clientX - x0, my = ev.clientY - y0;
    if(!mode){
      if(Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.3){ mode = 'sw'; clearTimeout(lp); li.classList.add('sw'); li.classList.remove('back'); }
      else if(Math.abs(my) > 10){ mode = 'scroll'; clearTimeout(lp); }
    }
    if(mode === 'sw'){ dx = Math.min(0, mx); row.style.transform = `translateX(${dx}px)`; ev.preventDefault && ev.cancelable && ev.preventDefault(); }
  };
  const up = () => {
    clearTimeout(lp);
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    if(mode !== 'sw') return;
    suppress = Date.now() + 350;
    li.classList.remove('sw');
    if(dx < -Math.min(110, li.offsetWidth * .3)){
      li.style.height = li.offsetHeight + 'px'; li.classList.add('gone');
      requestAnimationFrame(() => { li.style.height = '0px'; li.style.opacity = '0'; });
      const key = sub === 'ideas' ? 'ideas' : 'listitems';
      setTimeout(() => rm(key, id), 230);
      C().toast('Gelöscht');
    } else { li.classList.add('back'); row.style.transform = ''; }
  };
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}

/* ---------------- Aufräumen (Speicher schlank halten) ---------------- */
async function cleanup(){
  try{
    const old = Date.now() - 30 * 864e5;
    const dead = items('listitems').filter(i => i.done && (i.doneAt || i.at) < old);
    if(dead.length) await batch('listitems', dead.map(i => ({ id: i.id, deleted: true })));
  }catch(e){}
}

/* ---------------- Partielle Updates, wenn das Eingabefeld Fokus hat ---------------- */
function hookChange(){
  C().on('change', keys => {
    checkJournal(keys.filter(k => KEYS.includes(k)));
    if(!R || C().activeTab !== 'lists' || sheetIsOpen()) return;
    if(!keys.some(k => KEYS.includes(k) || k === 'members')) return;
    const a = document.activeElement;
    if(a && R.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) refreshBody();
  });
}
// Klick auf die Home-Karte: Unterbereich vor dem Tabwechsel setzen (Capture-Phase, vor dem Kern)
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('[data-ls-sub]');
  if(t && SUBS.some(s => s[0] === t.dataset.lsSub)){ sub = t.dataset.lsSub; lsx.set('lssub', sub); }
}, true);

/* ---------------- Registrierung ---------------- */
function homeCard(CA){
  const shopIds = shopListIds(), t = todayIso();
  const li = CA.items('listitems');
  const shopOpen = li.filter(i => !i.done && shopIds.includes(i.listId)).length;
  const todoIds = getLists('todo').map(l => l.id);
  const todos = li.filter(i => !i.done && todoIds.includes(i.listId));
  const todayN = todos.filter(i => i.due && i.due <= t).length;
  const over = todos.some(i => i.due && i.due < t);
  const pin = CA.items('ideas').find(i => i.pin && !i.done);
  if(!li.length && !CA.items('recipes').length && !CA.items('ideas').length) return '';
  const parts = [];
  parts.push(`<span data-ls-sub="shop">🛒 ${shopOpen ? `<b>${shopOpen}</b> ${shopOpen === 1 ? 'Sache' : 'Dinge'} auf der Einkaufsliste` : 'Einkaufsliste leer'}</span>`);
  if(todayN) parts.push(`<span data-ls-sub="todo">${over ? '⏰' : '✅'} <b>${todayN}</b> ${todayN === 1 ? 'To-do' : 'To-dos'} heute</span>`);
  else if(todos.length) parts.push(`<span data-ls-sub="todo">✅ <b>${todos.length}</b> offen</span>`);
  return `<div class="card card-tap ls-home" data-goto="lists"><div class="card-title">${HOUSE}Zuhause<span class="end">${CA.icon('r', 'sm')}</span></div>
    <div class="ls-hl">${parts.join('')}</div>
    ${pin ? `<p class="ls-next" data-ls-sub="ideas">📌 Als Nächstes: <b style="color:var(--ink)">${CA.esc(pin.title)}</b></p>` : ''}</div>`;
}

CA.register({ id: 'lists', title: 'Zuhause', icon: HOUSE, order: 30, render, homeCard });
hookChange();
})();
