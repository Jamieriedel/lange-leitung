/* Couple-App – Modul „Zyklus“ (order 20)
   Periode, Vorhersage, Phasen, Stimmung/Symptome, Freigaben für den Partner, Schwangerschafts-Modus.
   Keys: cycle {owner, cyc, per, horm, since, at}
         cyclelog [{id, type:'period', date, end|null, at}  – eine Periode (Start/Ende)
                   {id:'day'+YYYYMMDD, type:'day', date, flow, symptoms[], mood, tags[], note, temp, test, sex, at}]
         cycleshare {period, phases, fertile, symptoms, mood}
         preg {active, lmp, due, share, since, at}
   Datenschutz: Keine Push-Nachrichten mit Zyklusdaten (dieses Modul sendet gar keine). „Nähe“-Einträge
   werden dem Partner nie angezeigt. Alle Datumswerte sind lokale 'YYYY-MM-DD'-Strings. */
(function(){
  /* ============================ CSS ============================ */
  const css = document.createElement('style');
  css.textContent = `
.cy-wrap{--cy-men:var(--rose);--cy-fol:color-mix(in srgb,var(--peach) 55%,var(--card));--cy-fer:var(--lilac);--cy-ovu:color-mix(in srgb,var(--peach) 75%,var(--accent-2));--cy-lut:color-mix(in srgb,var(--pi) 34%,var(--card));--cy-late:var(--line-2)}
.cy-hero{padding:20px 18px 18px;text-align:center}
.cy-hero .cy-kick{font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:color-mix(in srgb,var(--ink) 62%,transparent)}
.cy-ringbox{position:relative;width:min(250px,76vw);margin:8px auto 4px;aspect-ratio:1}
.cy-ringbox svg{display:block;width:100%;height:100%;overflow:visible}
.cy-ringbox .cy-seg{fill:none;stroke-width:15;stroke-linecap:butt}
.cy-s-men{stroke:var(--cy-men)} .cy-s-fol{stroke:var(--cy-fol)} .cy-s-fer{stroke:var(--cy-fer)} .cy-s-ovu{stroke:var(--cy-ovu)} .cy-s-lut{stroke:var(--cy-lut)} .cy-s-late{stroke:var(--cy-late)}
.cy-s-pred{stroke-opacity:.45}
.cy-mark{fill:var(--card);stroke:var(--accent);stroke-width:4;filter:drop-shadow(0 2px 4px rgba(80,20,50,.25))}
.cy-ringc{position:absolute;inset:18%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;border-radius:50%;background:color-mix(in srgb,var(--card) 72%,transparent);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
.cy-ringc small{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.cy-ringc b{font-family:var(--font-serif);font-size:clamp(38px,13vw,52px);line-height:1.02;font-weight:600;color:var(--accent-ink)}
.cy-ringc span{font-size:14px;font-weight:650;color:var(--ink);max-width:90%}
.cy-headline{font-family:var(--font-serif);font-size:25px;font-weight:600;line-height:1.15;margin-top:10px;letter-spacing:-.01em}
.cy-sub{color:color-mix(in srgb,var(--ink) 72%,transparent);font-size:15px;margin-top:4px}
.cy-hero .btn-row{margin-top:16px}
.cy-legend{display:flex;flex-wrap:wrap;gap:6px 12px;justify-content:center;margin-top:12px;font-size:12.5px;font-weight:600;color:var(--muted)}
.cy-legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px;vertical-align:-1px}
.cy-disc{font-size:12.5px;color:var(--faint);text-align:center;margin:18px 10px 4px;line-height:1.4}
.cy-tip{display:flex;gap:12px;align-items:flex-start}
.cy-tip .cy-emo{width:44px;height:44px;border-radius:14px;background:var(--accent-soft);display:grid;place-items:center;font-size:22px;flex:none}
.cy-tip b{display:block;font-weight:700}
.cy-tip p{font-size:14.5px;color:var(--muted);margin-top:2px}
.cy-today{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
.cy-pill{display:inline-flex;align-items:center;gap:5px;padding:4px 11px;border-radius:var(--r-pill);background:var(--soft);font-size:13.5px;font-weight:650;color:var(--accent-ink)}
.cy-cal-head{display:flex;align-items:center;gap:8px;margin-bottom:10px}
.cy-cal-head b{flex:1;font-family:var(--font-serif);font-size:19px;font-weight:600;text-align:center}
.cy-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}
.cy-wd{font-size:11.5px;font-weight:700;color:var(--faint);text-align:center;padding-bottom:4px;text-transform:uppercase}
.cy-d{position:relative;aspect-ratio:1;min-width:0;border:0;padding:0;border-radius:50%;background:none;font-size:14.5px;font-weight:600;color:var(--ink);display:grid;place-items:center;font-variant-numeric:tabular-nums}
.cy-d.out{visibility:hidden}
.cy-d.fut{color:var(--muted)}
.cy-d.fer{background:color-mix(in srgb,var(--lilac) 38%,transparent)}
.cy-d.ovu{background:color-mix(in srgb,var(--lilac) 38%,transparent);box-shadow:inset 0 0 0 2px var(--cy-ovu)}
.cy-d.per{background:var(--cy-men);color:#4a1028}
.cy-d.pred{background:none;box-shadow:inset 0 0 0 2px var(--cy-men)}
.cy-d.pred.fer{background:color-mix(in srgb,var(--lilac) 38%,transparent)}
.cy-d.tod{outline:2px solid var(--accent);outline-offset:-1px;font-weight:800}
.cy-d .cy-dt{position:absolute;bottom:9%;left:50%;width:5px;height:5px;margin-left:-2.5px;border-radius:50%;background:var(--accent)}
.cy-d.per .cy-dt{background:#fff}
.cy-d:disabled{cursor:default}
.cy-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;text-align:center}
.cy-stats>div{background:var(--card-2);border-radius:var(--r-md);padding:12px 4px;border:1px solid var(--line)}
.cy-stats b{display:block;font-family:var(--font-serif);font-size:24px;font-weight:600;color:var(--accent-ink);line-height:1.1}
.cy-stats span{font-size:12px;font-weight:650;color:var(--muted)}
.cy-bar{height:8px;border-radius:var(--r-pill);background:var(--soft);overflow:hidden;margin-top:6px}
.cy-bar i{display:block;height:100%;border-radius:inherit;background:var(--grad-accent)}
.cy-share .row{padding-left:4px;padding-right:4px;min-height:54px}
.cy-share .row-ico{font-size:17px}
.cy-moods{display:flex;gap:6px;flex-wrap:wrap}
.cy-moods button{width:46px;height:46px;border-radius:50%;border:1.5px solid var(--line-2);background:var(--card);font-size:22px;display:grid;place-items:center;transition:all .15s;padding:0}
.cy-moods button[aria-pressed=true]{border-color:var(--accent);background:var(--accent-soft);transform:scale(1.08)}
.cy-sec{margin-top:18px}
.cy-sec>.label{margin-bottom:8px}
.cy-more{margin-top:18px;border:1.5px dashed var(--line-2);border-radius:var(--r-md);padding:4px 14px}
.cy-more summary{cursor:pointer;font-weight:650;color:var(--muted);padding:10px 0;list-style:none}
.cy-more summary::-webkit-details-marker{display:none}
.cy-more[open]{padding-bottom:14px}
.cy-priv{display:flex;gap:8px;align-items:center;font-size:13px;color:var(--muted);margin:6px 4px 0}
.cy-priv .i{width:15px;height:15px;color:var(--accent)}
.cy-duo{display:flex;justify-content:center;align-items:flex-end;margin:0 0 10px}
.cy-duo .mascot{width:78px}
.cy-duo .cy-mid{font-size:22px;align-self:center;margin:0 -6px;animation:beat 1.8s infinite}
.cy-preg .cy-fruit{width:112px;height:112px;border-radius:50%;margin:6px auto 8px;background:color-mix(in srgb,var(--card) 70%,transparent);display:grid;place-items:center;font-size:56px;box-shadow:var(--shadow-1)}
.cy-preg .big-num{color:var(--accent-ink)}
.cy-pbar{height:12px;border-radius:var(--r-pill);background:color-mix(in srgb,var(--card) 65%,transparent);overflow:hidden;margin:14px 4px 6px;position:relative}
.cy-pbar i{display:block;height:100%;border-radius:inherit;background:var(--grad-accent)}
.cy-tri{display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:color-mix(in srgb,var(--ink) 60%,transparent);padding:0 4px}
.cy-tri .on{color:var(--accent-ink)}
.cy-mini{display:flex;align-items:center;gap:14px}
.cy-mini .cy-ico{width:52px;height:52px;border-radius:18px;background:var(--accent-soft);color:var(--accent);display:grid;place-items:center;flex:none;font-size:26px}
.cy-mini .cy-ico .i{width:26px;height:26px}
.cy-mini b{display:block;font-family:var(--font-serif);font-size:19px;font-weight:600;line-height:1.2}
.cy-mini .row-sub{margin-top:2px}
.cy-lh{display:flex;align-items:flex-end;gap:16px;margin-bottom:14px}
.cy-lt{font-size:23px;line-height:1.2;margin:0}
.cy-meter{display:flex;gap:5px;margin:9px 0 5px}
.cy-meter i{flex:1;height:9px;border-radius:9px;background:var(--line)}
.cy-lage{--lc:#2f9e63}.cy-lage[data-lv="2"]{--lc:#c9a019}.cy-lage[data-lv="3"]{--lc:#e08a1e}.cy-lage[data-lv="4"]{--lc:#dd5a2b}.cy-lage[data-lv="5"]{--lc:#d22f3f}
.cy-meter i.on{background:var(--lc)}
.cy-lq{font-size:18px;line-height:1.4;font-weight:600;text-wrap:pretty}
.cy-dd{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}
.cy-dd b{display:block;font-size:14px;margin-bottom:4px}.cy-dd b.ok{color:var(--ok)}.cy-dd b.no{color:var(--danger)}
.cy-how{border:0;background:none;padding:6px 2px;font:inherit;font-weight:700;color:var(--accent-ink);text-decoration:underline;text-underline-offset:3px}
.cy-dd p{font-size:15px;line-height:1.35;margin-top:6px;overflow-wrap:break-word;hyphens:auto}
.cy-setup .cy-duo{margin-bottom:12px}
.cy-setup .cy-duo .mascot{width:96px}
.cy-num{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.cy-num .field+.field{margin-top:0}
@media (max-width:360px){.cy-headline{font-size:22px}.cy-d{font-size:13px}.cy-moods button{width:42px;height:42px;font-size:20px}}
`;
  document.head.appendChild(css);

  /* ============================ Konstanten ============================ */
  const SYMPTOMS = ['Krämpfe','Kopfschmerzen','Rückenschmerzen','Brustspannen','Blähbauch','Müdigkeit','Heißhunger','Übelkeit','Unreine Haut'];
  const MOODS = ['😊','🙂','😐','😔','😣','😡'];
  const TAGS = ['verliebt','energiegeladen','sensibel','gereizt'];
  const FLOWS = [['leicht','💧'],['mittel','💧💧'],['stark','💧💧💧']];
  const DEF_SHARE = { fun:true, period:true, phases:true, fertile:false, symptoms:false, mood:true };
  const PH = {
    men:{ s:'Wärme und Ruhe helfen oft', n:'Menstruation', e:'🌹', me:'Wärme, Ruhe und leichte Bewegung helfen vielen gegen Krämpfe.',
          pa:n => `Viele haben jetzt Schmerzen und sind müde. Frag ${n}, was gerade hilft, und nimm im Haushalt etwas ab.` },
    fol:{ s:'Die Energie steigt meist wieder', n:'Follikelphase', e:'🌱', me:'Bei vielen steigt die Energie nach der Periode wieder. Das ist aber von Person zu Person verschieden.',
          pa:() => 'Bei vielen kommt die Energie jetzt zurück. Oft eine gute Zeit, um etwas zu unternehmen.' },
    ovu:{ s:'Ungefährer Zeitraum', n:'Um den Eisprung', e:'🌸', me:'Manche fühlen sich jetzt besonders fit oder spüren ein Ziehen im Unterbauch, andere merken nichts. Der genaue Tag lässt sich ohne Test nicht berechnen.',
          pa:() => 'Manche fühlen sich jetzt besonders fit, andere merken nichts. In den Tagen vor dem Eisprung und am Tag selbst ist eine Schwangerschaft am wahrscheinlichsten.' },
    lut:{ s:'Die Energie lässt oft etwas nach', n:'Lutealphase', e:'🌙', me:'Die Energie lässt bei vielen etwas nach. Plan ruhig Pausen ein.',
          pa:() => 'Die Energie lässt bei vielen etwas nach. Den Kalender besser nicht zu voll packen.' },
    pms:{ s:'PMS ist jetzt möglich', n:'Lutealphase', e:'🍫', me:'Kurz vor der Periode sind Müdigkeit, Heißhunger und Gereiztheit häufig. Genug Schlaf hilft.',
          pa:() => 'Kurz vor der Periode sind Müdigkeit und Gereiztheit häufig. Nimm es nicht persönlich.' },
    late:{ s:'Etwas später als berechnet', n:'Periode erwartet', e:'⏳', me:'Stress, Reisen oder Krankheit können den Zyklus verschieben. Wenn du unsicher bist, hilft ein Test oder deine Ärztin.',
          pa:() => 'Verschiebungen sind normal und haben viele Gründe. Setz niemanden unter Druck.' },
    horm:{ s:'', n:'Ohne Phasen', e:'🌿', me:'Hormonelle Verhütung unterdrückt oder verändert den natürlichen Zyklus. Deshalb zeigt die App hier keine Phasen, keinen Eisprung und keine fruchtbaren Tage. Blutungen, Stimmung und Symptome kannst du ganz normal eintragen.',
          pa:() => '' }
  };
  /* ---------- Lagebericht: die Phase für den Partner, nicht ganz ernst ----------
     Regeln: Der Witz geht auf den, der liest. Nur aus Daten, die freigegeben sind. Abschaltbar von beiden. Bei „überfällig“ keine Witze. */
  const LAGE = {
    men1:{ lv:5, t:'Alarmstufe Rot', e:'🚨',
      s:n => ['Vorsicht ist geboten. Keine hektischen Bewegungen, keine steilen Thesen.','Diskussionen werden heute nicht gewonnen. Zumindest nicht von dir.',`Die Fernbedienung gehört heute ${n}. Das war schon immer so.`,`Wenn ${n} sagt, es ist nichts, dann ist etwas. Tee kochen, nicht nachbohren.`,'Du hast heute zwei Aufgaben: Wärmflasche und Klappe halten.'],
      d:['Wärmflasche machen, ungefragt','Schokolade in Griffweite legen','Kochen, ohne nach dem Gericht zu fragen','Müll rausbringen und es nicht erwähnen','Den Film aussuchen lassen'],
      x:['„Hast du deine Tage?“ fragen','„Entspann dich mal“ sagen','Das letzte Stück Schokolade essen','Einen Männerschnupfen anmelden','„So schlimm kann das nicht sein“ sagen'] },
    men2:{ lv:3, t:'Langsame Entwarnung', e:'🟠',
      s:() => ['Das Gröbste ist oft durch. Den Helm trotzdem noch in Reichweite halten.','Vorsichtiges Annähern ist wieder möglich. Hände bitte sichtbar.','Erste Witze sind erlaubt. Teste mit einem kleinen.','Die Lage ist stabil, der Schokoladenvorrat vermutlich nicht.'],
      d:['Schokolade nachkaufen','Fragen, ob du etwas mitbringen sollst','Die Wärmflasche weiter anbieten','Einfach mal die Spülmaschine ausräumen'],
      x:['Zu früh „Na, wieder gut?“ fragen','Die Serie allein weiterschauen','Den Haushalt als erledigt betrachten','Eine Bilanz der letzten Tage ziehen'] },
    fol:{ lv:1, t:'Freie Fahrt', e:'🟢',
      s:() => ['Entwarnung. Du darfst wieder normal atmen.','Gute Woche für heikle Themen, etwa den neuen Fernseher.','Beste Bedingungen. Bitte trotzdem nicht übermütig werden.','Die Sonne scheint. Nutz das, das Wetter bleibt nicht so.'],
      d:['Etwas unternehmen','Das Date planen, das du seit Wochen ankündigst','Heikle Fragen jetzt stellen','Das Regal endlich aufhängen'],
      x:['Dich an diesen Zustand gewöhnen','Glauben, es läge nur an dir','Das Zeitfenster auf dem Sofa verschlafen','Die Schwiegereltern spontan einladen'] },
    ovu:{ lv:1, t:'Hochdruckgebiet', e:'☀️',
      s:() => ['Beste Laune möglich. Wer jetzt kein Kinderzimmer plant, plant bitte etwas anderes.','Höchste Trefferquote des Monats. Das ist je nach Plan super oder eine Warnung.','Sonnig mit Aussicht auf Nachwuchs. Bitte vorher absprechen.'],
      d:['Duschen','Vorher über Verhütung oder Kinderwunsch reden','Ein ehrliches Kompliment machen'],
      x:['Diese App für Verhütung halten','„Wird schon nichts passieren“ sagen','Jetzt das Aquarium putzen'] },
    lut:{ lv:2, t:'Ruhe vor dem Sturm', e:'🟡',
      s:() => ['Noch ist alles ruhig. Das ist die Phase, in der kluge Leute Vorräte anlegen.','Leichte Bewölkung. Kein Grund zur Panik, aber räum schon mal deine Socken weg.','Alles gut. Noch.'],
      d:['Schokolade einkaufen, jetzt','Offene Versprechen einlösen','Socken wegräumen','Wärmflasche suchen, bevor du sie brauchst'],
      x:['Große Partys zusagen, ohne zu fragen','„Ich mach das morgen“ sagen','Den Jahrestag vergessen'] },
    pms:{ lv:4, t:'Sturmwarnung', e:'⛈️',
      s:n => ['Es zieht sich zu. Wähle deine Worte, als stünden sie morgen in der Zeitung.','Auch dein Atmen kann heute zu laut sein. Nimm es nicht persönlich.','Die richtige Antwort lautet: „Du hast recht.“ Die Frage ist egal.',`${n} hat Hunger, auch wenn das Gegenteil behauptet wird.`,'Falls du dich fragst, ob du etwas falsch gemacht hast: Entschuldige dich vorsorglich.'],
      d:['Snacks bereitstellen und zurücktreten','Zuhören, ohne Lösungen anzubieten','Pommes für zwei bestellen, auch wenn nur du welche willst','Früh ins Bett gehen lassen'],
      x:['„Kriegst du deine Tage?“ fragen','Kritik am Essen üben','„Beruhig dich“ sagen','Logisch argumentieren','Leise seufzen'] }
  };
  const lageKey = (M, pp) => pp === 'men' ? (M.day <= 2 ? 'men1' : 'men2') : pp;
  const funPref = () => { try{ return localStorage.getItem('ca.cyfun') !== '0'; }catch(e){ return true; } };
  // Welche Phase darf der Partner im Lagebericht sehen? null = keiner
  function lagePhase(M, sh){
    if(!M.last || preg().active) return null;
    if(sh.phases) return partnerPhase(M, sh);
    if(sh.period) return M.last._open ? 'men' : M.late > 0 ? 'late' : null;
    return null;
  }
  const tagNr = iso => Math.round(C.fmt.parse(iso).getTime() / 864e5);
  // Eigener Wurm mit Schutzausrüstung
  function wurm(lv, size){
    const m = C.memberMascot(isOwner() ? (C.partner || null) : C.me, { size });
    const helm = '<path d="M6 30C6-8 94-8 94 30z" fill="#f5b82e"/><path d="M44 1h12v29H44z" fill="#ffd66b"/><rect x="1" y="26" width="98" height="8" rx="4" fill="#dc9a12"/>';
    const brille = '<path d="M20 35h28v9a14 14 0 0 1-28 0zM52 35h28v9a14 14 0 0 1-28 0z" fill="#1d1420"/><path d="M8 38h84" stroke="#1d1420" stroke-width="4"/><path d="M26 40l7 0M58 40l7 0" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/>';
    return m.replace('</svg>', (lv >= 4 ? helm : lv === 1 ? brille : '') + '</svg>');
  }
  function lageCard(M, pp, on, preview){
    const n = tagNr(M.t);
    if(pp === 'late') return `<div class="card cy-lage"><div class="card-title">Lagebericht</div><h3 class="cy-lt">Heute ohne Witze</h3><p>Die Periode ist etwas später dran als berechnet. Das ist normal und hat viele Gründe. Sei einfach da und mach keinen Druck.</p></div>`;
    const L = LAGE[lageKey(M, pp)], lines = L.s(on), pick = (a, k) => a[(n * k) % a.length];
    const d1 = pick(L.d, 1), d2 = L.d[(n + 1) % L.d.length], x1 = pick(L.x, 1), x2 = L.x[(n + 1) % L.x.length];
    return `<div class="card cy-lage" data-lv="${L.lv}"><div class="card-title">Lagebericht${preview ? '' : '<span class="end"><button class="btn btn-ghost btn-sm" data-cy="funoff">Sachlich anzeigen</button></span>'}</div>
      <div class="cy-lh">${wurm(L.lv, 74)}<div class="grow"><h3 class="cy-lt">${esc(L.t)} ${L.e}</h3>
        <div class="cy-meter" role="img" aria-label="Stufe ${L.lv} von 5">${[1,2,3,4,5].map(i => `<i class="${i <= L.lv ? 'on' : ''}"></i>`).join('')}</div><p class="tiny muted">Stufe ${L.lv} von 5</p></div></div>
      <p class="cy-lq">${esc(pick(lines, 1))}</p>
      <div class="cy-dd"><div><b class="ok">Machen</b><p>${esc(d1)}</p><p>${esc(d2)}</p></div><div><b class="no">Lassen</b><p>${esc(x1)}</p><p>${esc(x2)}</p></div></div>
      <p class="tiny faint" style="margin-top:12px">Nicht ganz ernst gemeint. Wie es ${esc(on)} wirklich geht, weiß nur ${esc(on)}.</p></div>`;
  }
  const BABY = { 4:['Mohnsamen','✨'],5:['Sesamkorn','✨'],6:['Linse','🫘'],7:['Heidelbeere','🫐'],8:['Himbeere','🍓'],9:['Kirsche','🍒'],
    10:['Erdbeere','🍓'],11:['Feige','🍇'],12:['Limette','🍋'],13:['Pfirsich','🍑'],14:['Zitrone','🍋'],15:['Apfel','🍎'],16:['Avocado','🥑'],
    17:['Birne','🍐'],18:['Paprika','🫑'],19:['Mango','🥭'],20:['Banane','🍌'],21:['Karotte','🥕'],22:['Granatapfel','🍎'],23:['Grapefruit','🍊'],
    24:['Maiskolben','🌽'],25:['Blumenkohl','🥦'],26:['Salatkopf','🥬'],27:['Brokkoli','🥦'],28:['Aubergine','🍆'],29:['Butternut-Kürbis','🎃'],
    30:['Kokosnuss','🥥'],31:['Ananas','🍍'],32:['Chinakohl','🥬'],33:['Honigmelone','🍈'],34:['Cantaloupe-Melone','🍈'],35:['Hokkaido-Kürbis','🎃'],
    36:['Römersalat','🥬'],37:['Mangold','🥬'],38:['Kürbis','🎃'],39:['Mini-Wassermelone','🍉'],40:['Wassermelone','🍉'] };
  const EIN = ['Mohnsamen','Sesamkorn','Pfirsich','Apfel','Granatapfel','Maiskolben','Blumenkohl','Salatkopf','Brokkoli','Butternut-Kürbis','Chinakohl','Hokkaido-Kürbis','Römersalat','Mangold','Kürbis'];
  const wie = n => 'so groß wie ' + (EIN.includes(n) ? 'ein ' : 'eine ') + n;
  const PNOTES = [
    [8,  'Übelkeit und Müdigkeit sind jetzt häufig. Ruh dich aus, wenn du es brauchst.', 'Sei da, hör zu und nimm im Alltag kleine Dinge ab – das zählt jetzt am meisten.'],
    [13, 'Viele sind jetzt oft müde – kleine Pausen sind völlig okay.', 'Snacks griffbereit, starke Gerüche meiden und viel Verständnis für Müdigkeit.'],
    [17, 'Für viele beginnt jetzt eine leichtere Zeit. Vielleicht ein kleiner Ausflug zu zweit?', 'Plant etwas Schönes zusammen – zum Beispiel ein Babymoon-Wochenende.'],
    [22, 'Bald spürst du vielleicht erste Bewegungen 🦋', 'Leg ruhig öfter mal die Hand auf den Bauch – bald spürst du vielleicht etwas.'],
    [27, 'Halbzeit geschafft! Zeit für Namensideen?', 'Sammelt Namensideen – jeder darf drei Favoriten nennen.'],
    [31, 'Drittes Trimester: Pausen und ein gutes Kissen helfen beim Schlafen.', 'Massagen für Rücken und Füße sind jetzt Gold wert.'],
    [35, 'Kliniktasche, Kinderzimmer, Kurse – Schritt für Schritt.', 'Packt gemeinsam die Kliniktasche und klärt den Weg zur Klinik.'],
    [39, 'Jetzt heißt es: ausruhen, nesten, vorfreuen.', 'Handy laut, Tank voll, Weg zur Klinik klar.'],
    [99, 'Nur wenige Kinder kommen genau am errechneten Termin.', 'Ablenkung tut gut: Spaziergänge, Filme, ganz viel gemeinsame Zeit.']
  ];
  const DISC = 'Schätzung – keine Verhütungsmethode und kein ärztlicher Rat.';

  /* ============================ Helfer ============================ */
  let C = window.CA;
  let epAll = false;
  let calMonth = null;          // 'YYYY-MM-01' des angezeigten Monats
  const today = () => C.fmt.iso(C.fmt.today());
  const add = (iso, n) => { const d = C.fmt.parse(iso); d.setDate(d.getDate() + n); return C.fmt.iso(d); };
  const diff = (a, b) => C.fmt.daysBetween(C.fmt.parse(a), C.fmt.parse(b));
  const okDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(C.fmt.parse(s));
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const fd = iso => C.fmt.date(C.fmt.parse(iso));                                  // „3. Januar“
  const fds = iso => C.fmt.date(C.fmt.parse(iso), { day:'numeric', month:'short' }); // „3. Jan.“
  const dayId = iso => 'day' + iso.replace(/-/g, '');
  const tage = n => n === 1 ? '1 Tag' : C.fmt.num(n) + ' Tage';
  const esc = s => C.esc(s == null ? '' : String(s));
  const cfg = () => C.state.cycle || {};

  /* ============================ Privater Schlüssel ============================
     Notiz, Temperatur, Test, Nähe (immer) sowie Symptome/Stimmung (wenn nicht geteilt) liegen als
     priv:{iv,ct} im Item – AES-GCM-256 mit einem Schlüssel, der nur auf den Geräten des Owners liegt
     (localStorage 'ca.cycle.pk.<coupleId>'). cycle.pkid = Fingerabdruck, damit Geräte erkennen, ob ihr Schlüssel passt. */
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = u8 => { let x = ''; for(let i = 0; i < u8.length; i++) x += String.fromCharCode(u8[i]); return btoa(x); };
  const unb64 = x => Uint8Array.from(atob(x), c => c.charCodeAt(0));
  const b64u = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = x => { x = x.replace(/-/g, '+').replace(/_/g, '/'); while(x.length % 4) x += '='; return unb64(x); };
  const PRIV_ALWAYS = ['note', 'temp', 'test', 'sex'];
  const PK = { raw: null, key: null, id: null, busy: null };
  const DEC = new Map();                       // id → {ct, v|null}
  let migrated = false, decBusy = false;
  const pkName = () => 'ca.cycle.pk.' + C.coupleId;
  const pkRaw = () => { try{ return localStorage.getItem(pkName()); }catch(e){ return null; } };
  async function fingerprint(raw){
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode('cyclepk:' + raw)));
    return [...h.slice(0, 8)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  async function loadKey(){
    const raw = pkRaw();
    if(!raw){ PK.raw = PK.key = PK.id = null; return null; }
    if(PK.raw === raw && PK.key) return PK.key;
    try{
      const key = await crypto.subtle.importKey('raw', unb64u(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
      PK.key = key; PK.id = await fingerprint(raw); PK.raw = raw; DEC.clear();
    }catch(e){ PK.raw = raw; PK.key = null; PK.id = 'bad'; }
    return PK.key;
  }
  // 'none' (noch kein Schlüssel im Paar) | 'ok' | 'missing' | 'mismatch' | 'loading'
  function keyState(){
    const want = cfg().pkid; if(!want) return 'none';
    const raw = pkRaw(); if(!raw) return 'missing';
    if(PK.raw !== raw) return 'loading';
    return PK.key && PK.id === want ? 'ok' : 'mismatch';
  }
  async function storeKey(raw){
    try{ localStorage.setItem(pkName(), raw); }catch(e){}
    PK.raw = null; await loadKey();
  }
  async function newKey(){
    const raw = b64u(crypto.getRandomValues(new Uint8Array(32)));
    await storeKey(raw);
    try{ await C.pull(); }catch(e){}            // laufenden Pull abwarten, sonst überschreibt er pkid mit altem Stand
    await C.save('cycle', Object.assign({}, cfg(), { pkid: PK.id, at: Date.now() }));
    return raw;
  }
  const aad = id => te.encode(C.coupleId + '/cyclelog/' + id);
  async function seal(id, obj){
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(id) }, PK.key, te.encode(JSON.stringify(obj)));
    return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
  }
  async function unseal(id, env){
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv), additionalData: aad(id) }, PK.key, unb64(env.ct));
    return JSON.parse(td.decode(pt));
  }
  // alle priv-Felder entschlüsseln, die noch nicht im Cache sind → true, wenn sich etwas geändert hat
  async function decryptAll(){
    if(keyState() !== 'ok') return false;
    let changed = false;
    for(const x of C.items('cyclelog')){
      if(!x.priv || !x.priv.ct) continue;
      const c = DEC.get(x.id); if(c && c.ct === x.priv.ct) continue;
      let v = null; try{ v = await unseal(x.id, x.priv); }catch(e){ v = null; }
      DEC.set(x.id, { ct: x.priv.ct, v }); changed = true;
    }
    return changed;
  }
  // Tag-Item für die Anzeige: geteilte Felder + (nur beim Owner) entschlüsselte private Felder
  function dayView(x, owner){
    const o = Object.assign({}, x); delete o.priv;
    if(owner && x.priv){
      const c = DEC.get(x.id);
      if(c && c.ct === x.priv.ct && c.v) Object.assign(o, c.v); else { o._locked = true; o.priv = x.priv; }
    }
    return o;
  }
  // volles Tag-Objekt → geteilte Felder + priv-Ciphertext (je nach Freigabe)
  async function encodeDay(full, sh){
    const privKeys = PRIV_ALWAYS.concat(sh.symptoms ? [] : ['symptoms'], sh.mood ? [] : ['mood', 'tags']);
    const out = {}, pv = {};
    Object.keys(full).forEach(k => { if(k[0] === '_' || k === 'priv' || k === 'at') return; (privKeys.includes(k) ? pv : out)[k] = full[k]; });
    if(Object.keys(pv).length) out.priv = await seal(out.id, pv);
    else if(full._locked && full.priv) out.priv = full.priv;   // Unlesbares nicht wegwerfen
    return out;
  }
  // nach Freigabe-Änderung oder beim ersten Schlüssel: alle lesbaren Tage neu verteilen
  async function reencodeAll(sh){
    if(keyState() !== 'ok') return 0;
    await decryptAll();
    const out = [];
    for(const x of C.items('cyclelog')){
      if(x.type !== 'day') continue;
      const full = dayView(x, true);
      if(full._locked) continue;
      const priv = PRIV_ALWAYS.concat(sh.symptoms ? [] : ['symptoms'], sh.mood ? [] : ['mood', 'tags']);
      const dec = x.priv ? ((DEC.get(x.id) || {}).v || {}) : {};
      const plainBad = priv.some(k => x[k] != null);
      const privBad = Object.keys(dec).some(k => !priv.includes(k));
      if(!plainBad && !privBad) continue;
      out.push(Object.assign(await encodeDay(full, sh), { at: Date.now() + out.length }));
    }
    if(out.length){ await C.mergeSave('cyclelog', out); }
    return out.length;
  }
  // bestehender Owner ohne Schlüssel (ältere Version): einmalig Schlüssel anlegen und Daten verschlüsseln
  async function migrate(){
    if(migrated || !isOwnerSync() || cfg().pkid || !C.coupleId) return;
    migrated = true;
    try{ await C.pull(); }catch(e){}
    if(!isOwnerSync() || cfg().pkid){ C.rerender(); return; }
    if(pkRaw()){ await loadKey(); if(PK.key){ await C.save('cycle', Object.assign({}, cfg(), { pkid: PK.id, at: Date.now() })); } }
    else await newKey();
    await reencodeAll(share());
    C.rerender();
  }
  // Render-Vorbereitung (asynchron): Schlüssel laden, entschlüsseln, ggf. neu zeichnen
  function prep(){
    if(!isOwnerSync()) return;
    if(!cfg().pkid){ migrate(); return; }
    const st = keyState();
    if(st === 'loading'){ if(!PK.busy) PK.busy = loadKey().finally(() => { PK.busy = null; if(C.activeTab === 'cycle') C.rerender(); }); return; }
    if(st === 'ok' && !decBusy){
      decBusy = true;
      decryptAll().then(ch => { decBusy = false; if(ch && C.activeTab === 'cycle') C.rerender(); }, () => { decBusy = false; });
    }
  }
  const isOwnerSync = () => { const o = cfg().owner; return !!(o && C.me && o === C.me.id); };
  const share = () => Object.assign({}, DEF_SHARE, C.state.cycleshare || {});
  // Was der Partner wirklich sieht: bei hormoneller Verhütung gibt es keine Phasen und fruchtbaren Tage
  const shown = () => cfg().horm ? Object.assign(share(), { phases: false, fertile: false }) : share();
  const preg = () => C.state.preg || {};
  function ownerMember(){
    const o = cfg().owner; if(!o) return null;
    const m = C.memberById(o); return m && !m.deleted ? m : null;
  }
  const isOwner = () => { const o = ownerMember(); return !!(o && C.me && o.id === C.me.id); };
  const partnerName = () => C.partner ? C.firstName(C.partner) : ((C.state.settings || {}).partnerName || 'die andere Person');
  const svgI = d => `<svg class="i" viewBox="0 0 24 24">${d}</svg>`;
  const ICON_GEAR = svgI('<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7"/>');
  const ICON_EYE = svgI('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>');

  /* ============================ Modell / Vorhersage ============================ */
  function model(){
    const c = cfg(), t = today(), log = C.items('cyclelog');
    const days = {};
    const own = isOwnerSync();
    log.forEach(x => { if(x.type === 'day' && okDate(x.date)) days[x.date] = dayView(x, own); });
    const defPer = clamp(+c.per || 5, 2, 10), defCyc = clamp(+c.cyc || 28, 18, 60);
    const eps = log.filter(x => x.type === 'period' && okDate(x.date) && x.date <= t).map(x => Object.assign({}, x)).sort((a, b) => a.date < b.date ? -1 : 1);
    eps.forEach(e => {
      if(e.end && okDate(e.end)) { e._end = e.end < e.date ? e.date : e.end; e._open = false; }
      else if(diff(e.date, t) < 10) { e._end = t; e._open = true; }
      else { e._end = add(e.date, defPer - 1); e._open = false; }
    });
    const lens = [];
    for(let i = 1; i < eps.length; i++){ const l = diff(eps[i - 1].date, eps[i].date); if(l >= 15 && l <= 90) lens.push(l); }
    const ok = usual(lens, defCyc), recent = ok.slice(-6), odd = lens.length - ok.length;
    const avg = recent.length ? Math.round(mean(recent)) : defCyc;
    const pls = eps.filter(e => e.end && okDate(e.end)).map(e => diff(e.date, e._end) + 1).filter(x => x >= 1 && x <= 14).slice(-6);
    const per = pls.length ? Math.round(mean(pls)) : defPer;
    const minL = recent.length >= 2 ? Math.min.apply(null, recent) : avg;
    const maxL = recent.length >= 2 ? Math.max.apply(null, recent) : avg;
    const irregular = recent.length >= 2 && maxL - minL >= 7;
    const M = { t, days, eps, lens, recent, avg, per, minL, maxL, irregular, odd, horm: !!c.horm, last: eps[eps.length - 1] || null };
    if(!M.last) return M;
    const L = M.last;
    M.day = diff(L.date, t) + 1;
    /* Eisprung: im Mittel gut 12 Tage vor der nächsten Periode (Bull et al. 2019, 612.613 Zyklen), aber stark streuend.
       Deshalb Zeitraum statt Tag: vom kürzesten bis zum längsten der letzten Zyklen, je 14 bzw. 11 Tage zurück. */
    const baseOv = clamp(avg - 12, 6, 60), bLo = clamp(minL - 14, 5, baseOv), bHi = Math.max(baseOv, maxL - 11);
    let ovDay = baseOv, ovLo = bLo, ovHi = bHi;
    // positiver Ovulationstest in diesem Zyklus → Eisprung ≈ Folgetag
    const pos = Object.values(days).filter(d => d.test === 'pos' && d.date >= L.date && d.date <= t).sort((a, b) => a.date < b.date ? 1 : -1)[0];
    if(pos) { ovDay = diff(L.date, pos.date) + 2; ovLo = ovDay - 1; ovHi = ovDay + 1; M.ovFromTest = true; }
    M.ovDay = ovDay; M.ovLo = ovLo; M.ovHi = ovHi; M.fLo = Math.max(1, ovLo - 5); M.fHi = ovHi;
    M.ovDate = add(L.date, ovDay - 1);
    M.expected = add(L.date, avg);
    M.late = L._open || M.horm ? 0 : Math.max(0, diff(irregular ? add(L.date, maxL) : M.expected, t));
    M.next = M.expected < t ? t : M.expected;
    M.inNext = diff(t, M.next);
    M.lo = Math.max(0, diff(t, add(L.date, minL))); M.hi = Math.max(0, diff(t, add(L.date, maxL)));
    M.phase = phaseAt(M, M.day, L);
    M.fertileNow = !M.horm && M.day >= M.fLo && M.day <= M.fHi;
    // Zeiträume für den Kalender: aktueller + 5 künftige Zyklen
    M.predPer = []; M.fert = []; M.ovu = new Set();
    if(L._open){ const pe = add(L.date, per - 1); if(pe > t) M.predPer.push([add(t, 1), pe]); }
    if(!M.horm){ M.fert.push([add(L.date, M.fLo - 1), add(L.date, M.fHi - 1)]); M.ovu.add(M.ovDate); }
    for(let k = 0; k < 6; k++){
      const s = add(M.next, k * avg);
      M.predPer.push([s, add(s, per - 1)]);
      if(!M.horm){ M.fert.push([add(s, Math.max(1, bLo - 5) - 1), add(s, bHi - 1)]); M.ovu.add(add(s, baseOv - 1)); }
    }
    return M;
  }
  // Nur plausible Zykluslängen: ein doppelt so langer Abstand ist fast immer eine vergessene Periode, ein sehr kurzer eine Zwischenblutung
  function usual(lens, def){
    if(!lens.length) return [];
    const a = lens.slice(-12).sort((x, y) => x - y), h = a.length >> 1;
    const med = a.length >= 3 ? (a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2) : def;
    return lens.filter(l => l <= med * 1.75 && l >= med * 0.55);
  }
  function clamp(x, a, b){ return Math.max(a, Math.min(b, isNaN(x) ? a : x)); }
  function phaseAt(M, d, L){
    if(L && L._open) return 'men';
    if(L && d <= diff(L.date, L._end) + 1) return 'men';
    if(M.horm) return 'horm';
    if(d >= M.ovDay - 1 && d <= M.ovDay + 1) return 'ovu';
    if(d < M.ovDay - 1) return 'fol';
    if(d <= M.avg) return d > M.avg - 5 ? 'pms' : 'lut';
    return 'late';
  }
  // Was der Partner sehen darf: Eisprung ohne Freigabe „fruchtbar“ in Follikel/Luteal einsortieren
  function partnerPhase(M, sh){
    let p = M.phase;
    if(p === 'ovu' && !sh.fertile) p = M.day < M.ovDay ? 'fol' : 'lut';
    return p;
  }
  function inRanges(iso, rs){ return rs.some(r => iso >= r[0] && iso <= r[1]); }
  function dayStatus(M, iso, view){
    const s = { per:false, pred:false, fer:false, ovu:false };
    if(M.eps.some(e => iso >= e.date && iso <= e._end)) s.per = true;
    const pg = preg().active;
    if(M.last && !pg && iso >= M.last.date){
      if(!s.per && iso > M.t && inRanges(iso, M.predPer || [])) s.pred = true;
      if(view.fertile && !s.per){ if((M.ovu || new Set()).has(iso)) s.ovu = true; else if(inRanges(iso, M.fert || [])) s.fer = true; }
    }
    if(!view.period){ s.per = false; s.pred = false; }
    return s;
  }
  function nextText(M){
    if(M.irregular){
      if(M.hi <= 0) return 'jeden Tag';
      return M.lo <= 0 ? (M.hi === 1 ? 'heute oder morgen' : `in den nächsten ${M.hi} Tagen`) : `in ${M.lo}–${M.hi} Tagen`;
    }
    return M.inNext === 0 ? 'heute' : C.fmt.inDays(M.inNext);
  }
  const lateTxt = n => n === 1 ? 'seit gestern' : `seit ${n} Tagen`;
  // „Periode in 4 Tagen“ / „Periode seit 2 Tagen erwartet“
  function ownerHead(M){
    if(M.last._open) return `Tag ${M.day} deiner Periode`;
    if(M.horm && M.expected < M.t) return 'Keine Blutung eingetragen';
    if(M.late > 0) return `Periode ${lateTxt(M.late)} erwartet`;
    if(!M.irregular && M.inNext === 0) return 'Periode heute erwartet';
    return `Periode ${nextText(M)}`;
  }
  function partnerHead(M, on){
    if(M.last._open) return `${on} ist an Tag ${M.day} der Periode`;
    if(M.horm && M.expected < M.t) return `${on} hat gerade keine Periode`;
    if(M.late > 0) return `${on}s Periode ist ${lateTxt(M.late)} fällig`;
    if(!M.irregular && M.inNext === 0) return `${on}s Periode ist heute erwartet`;
    return `${on}s Periode kommt ${nextText(M)}`;
  }

  /* ============================ Speichern ============================ */
  async function put(list){
    const now = Date.now();
    list = list.map((x, i) => Object.assign({}, x, { at: now + i }));
    await C.mergeSave('cyclelog', list);
    C.rerender();
  }
  // Blutung an einem Tag → passende Periode finden, verlängern oder neu anlegen
  function periodFor(iso, M){
    const ex = M.eps.find(e => iso >= e.date && iso <= e._end);
    if(ex) return null;
    const after = M.eps.find(e => e.end && add(e._end, 1) === iso);
    if(after) return Object.assign(strip(after), { end: iso === M.t ? null : iso });
    const before = M.eps.find(e => add(e.date, -1) === iso);
    if(before) return Object.assign(strip(before), { date: iso });
    return { id: C.uuid(), type: 'period', date: iso, end: iso === M.t ? null : iso };
  }
  const strip = e => { const o = Object.assign({}, e); delete o._end; delete o._open; delete o.imp; return o; };

  /* ============================ Bausteine ============================ */
  function ring(M, view){
    const L = Math.max(M.avg, Math.min(M.day || 1, 60));
    const R = 100, cx = 120, cy = 120, gap = L > 40 ? 0.9 : 1.6;
    const perEnd = M.last._open ? Math.max(M.per, M.day) : diff(M.last.date, M.last._end) + 1;
    let segs = '';
    for(let d = 1; d <= L; d++){
      let ph;
      if(d <= perEnd) ph = 'men';
      else if(d > M.avg) ph = 'late';
      else if(M.horm) ph = 'late';
      else if(view.fertile && d === M.ovDay) ph = 'ovu';
      else if(view.fertile && d >= M.fLo && d <= M.fHi) ph = 'fer';
      else if(d < M.ovDay) ph = 'fol';
      else ph = 'lut';
      if(!view.period && ph === 'men') ph = view.phases ? 'men' : 'fol';
      const a0 = (d - 1) / L * 360 + gap / 2, a1 = d / L * 360 - gap / 2;
      const pred = d > M.day;
      segs += `<path class="cy-seg cy-s-${ph}${pred ? ' cy-s-pred' : ''}" d="${arc(cx, cy, R, a0, a1)}"/>`;
    }
    const am = ((Math.min(M.day, L) - 0.5) / L) * 360;
    const p = pt(cx, cy, R, am);
    return `<svg viewBox="0 0 240 240" role="img" aria-label="Zyklus-Ring, Tag ${M.day} von etwa ${M.avg}">${segs}<circle class="cy-mark" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="11"/></svg>`;
  }
  function pt(cx, cy, r, deg){ const a = (deg - 90) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
  function arc(cx, cy, r, a0, a1){ const s = pt(cx, cy, r, a0), e = pt(cx, cy, r, a1); return `M${s[0].toFixed(2)} ${s[1].toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${e[0].toFixed(2)} ${e[1].toFixed(2)}`; }
  function legend(view){
    const it = [];
    if(view.period || view.phases) it.push(['var(--cy-men)', 'Periode']);
    if(view.phases){ it.push(['var(--cy-fol)', 'Follikel']); it.push(['var(--cy-lut)', 'Luteal']); }
    if(view.fertile){ it.push(['var(--cy-fer)', 'Fruchtbar möglich']); it.push(['var(--cy-ovu)', 'Eisprung geschätzt']); }
    return `<div class="cy-legend">${it.map(x => `<span><i style="background:${x[0]}"></i>${x[1]}</span>`).join('')}</div>`;
  }
  function calendar(M, view, canLog){
    const t = M.t;
    if(!calMonth) calMonth = t.slice(0, 8) + '01';
    const first = C.fmt.parse(calMonth), y = first.getFullYear(), mo = first.getMonth();
    const dim = new Date(y, mo + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
    const title = first.toLocaleDateString('de-DE', { month:'long', year:'numeric' });
    let cells = ['Mo','Di','Mi','Do','Fr','Sa','So'].map(w => `<div class="cy-wd">${w}</div>`).join('');
    for(let i = 0; i < lead; i++) cells += '<span class="cy-d out"></span>';
    for(let d = 1; d <= dim; d++){
      const iso = C.fmt.iso(new Date(y, mo, d)), s = dayStatus(M, iso, view), dl = M.days[iso];
      const cls = ['cy-d', s.per && 'per', s.pred && 'pred', s.fer && 'fer', s.ovu && 'ovu', iso === t && 'tod', iso > t && 'fut'].filter(Boolean).join(' ');
      const dot = dl && ((canLog && hasData(dl)) || (!canLog && view.symptoms && (dl.symptoms || []).length)) ? '<i class="cy-dt"></i>' : '';
      const lab = C.fmt.dateLong(C.fmt.parse(iso)) + (s.per ? ', Periode' : s.pred ? ', Periode erwartet' : '') + (s.ovu ? ', Eisprung geschätzt' : s.fer ? ', fruchtbar möglich' : '');
      cells += `<button class="${cls}" data-cy-day="${iso}" ${!canLog || iso > t ? 'disabled' : ''} aria-label="${esc(lab)}">${d}${dot}</button>`;
    }
    const lg = [];
    if(view.period) lg.push(['var(--cy-men)', 'Periode'], ['transparent;box-shadow:inset 0 0 0 2px var(--cy-men)', 'erwartet']);
    if(view.fertile) lg.push(['color-mix(in srgb,var(--lilac) 60%,transparent)', 'fruchtbar']);
    if(canLog || view.symptoms) lg.push(['var(--accent);width:6px;height:6px', canLog ? 'Eintrag' : 'Symptome']);
    return `<div class="card">
      <div class="cy-cal-head"><button class="btn btn-icon btn-sm btn-soft" data-cy-mon="-1" aria-label="Voriger Monat">${C.icon('l','sm')}</button><b>${esc(title)}</b><button class="btn btn-icon btn-sm btn-soft" data-cy-mon="1" aria-label="Nächster Monat">${C.icon('r','sm')}</button></div>
      <div class="cy-grid">${cells}</div>
      <div class="cy-legend">${lg.map(x => `<span><i style="background:${x[0]}"></i>${x[1]}</span>`).join('')}</div>
      ${canLog ? '<p class="hint center" style="margin-top:8px">Tipp: Tipp auf einen Tag, um ihn einzutragen.</p>' : ''}
    </div>`;
  }
  const hasData = d => !!(d._locked || d.flow || (d.symptoms || []).length || d.mood || (d.tags || []).length || d.note || d.temp || d.test || d.sex);
  function todayPills(d, opt){
    if(!d) return '';
    const p = [];
    if(opt.flow && d.flow) p.push(`💧 ${esc(d.flow)}`);
    if(opt.mood && d.mood) p.push(esc(d.mood) + ((d.tags || []).length ? ' ' + d.tags.map(esc).join(', ') : ''));
    else if(opt.mood && (d.tags || []).length) p.push(d.tags.map(esc).join(', '));
    if(opt.symptoms) (d.symptoms || []).forEach(s => p.push(esc(s)));
    if(opt.priv){ if(d.temp) p.push(`🌡️ ${esc(String(d.temp).replace('.', ','))} °C`); if(d.test) p.push(d.test === 'pos' ? '🌸 Test positiv' : 'Test negativ'); if(d.sex) p.push('🔒 💞'); if(d._locked) p.push('🔒 verschlüsselt'); }
    return p.length ? `<div class="cy-today">${p.map(x => `<span class="cy-pill">${x}</span>`).join('')}</div>` : '';
  }

  /* ============================ Ansichten ============================ */
  function viewSetup(){
    const pn = partnerName();
    return `<div class="card card-hero cy-setup center" style="padding:24px 20px">
      <div class="cy-duo">${C.mascot('pi', { heart: true, cls: 'sway' })}<span class="cy-mid">🌸</span>${C.mascot('mo', { cls: 'sway' })}</div>
      <h3 class="cy-headline">Euer Zyklus-Kompass</h3>
      <p class="cy-sub" style="max-width:320px;margin:6px auto 0">Periode, Phase und Stimmung eintragen, damit ihr beide wisst, was gerade los ist. Ganz ohne Rätselraten.</p>
      <button class="btn btn-primary btn-block" style="margin-top:18px" data-cy="setup">${C.icon('drop','sm')}Ich tracke meinen Zyklus</button>
      <p class="tiny" style="margin-top:12px;color:color-mix(in srgb,var(--ink) 65%,transparent)">Nur wer den Zyklus einrichtet, trägt ein. ${esc(pn)} sieht nur das, was du freigibst.</p>
    </div>
    <div class="lock-note" style="margin-top:14px">${C.icon('lock')}<span>Ende-zu-Ende verschlüsselt. Zyklusdaten tauchen nie in Mitteilungen auf.</span></div>`;
  }

  function viewOwner(M){
    const sh = share(), pg = preg();
    const all = { period:true, phases:!M.horm, fertile:!M.horm, symptoms:true, mood:true };
    let h = '';
    const ks = keyState();
    if(ks === 'missing' || ks === 'mismatch') h += `<div class="card cy-keywarn" style="margin-bottom:14px"><div class="cy-tip"><span class="cy-emo">🔑</span><div>
      <b>${ks === 'missing' ? 'Privater Schlüssel fehlt auf diesem Gerät' : 'Dieser private Schlüssel passt nicht'}</b>
      <p>Notizen, Temperatur, Tests, „Nähe“ und nicht geteilte Symptome von deinen anderen Geräten kann ich hier erst zeigen, wenn du deinen Schlüssel importierst. Perioden kannst du weiter eintragen.</p></div></div>
      <div class="btn-row" style="margin-top:14px"><button class="btn btn-primary btn-sm" data-cy="pkimport">Schlüssel importieren</button><button class="btn btn-line btn-sm" data-cy="pknew">Neuen Schlüssel erstellen</button></div></div>`;
    if(pg.active) h += pregView(pg, true);
    else if(!M.last){
      h += `<div class="card card-hero cy-hero"><div class="cy-duo">${C.memberMascot(C.me, { heart: true, cls:'sway' })}</div>
        <h3 class="cy-headline">Wann hat deine letzte Periode begonnen?</h3>
        <p class="cy-sub">Daraus wird dein Zyklus geschätzt. Je mehr du einträgst, desto genauer wird es.</p>
        <div class="btn-row"><button class="btn btn-primary" data-cy="start">Hat heute begonnen</button><button class="btn btn-line" data-cy="addper">Datum wählen</button></div>
        <button class="btn btn-ghost btn-block" style="margin-top:8px" data-cy="import">Aus anderer App übernehmen</button></div>`;
    } else {
      const ph = PH[M.phase];
      const head = ownerHead(M);
      const sub = M.last._open ? `Nächste Periode etwa am ${fd(M.expected)}` : M.late > 0 ? 'Die Schätzung verschiebt sich, sobald du einträgst.' : M.horm && M.expected < M.t ? '' : `ca. ${fd(M.next)}${M.irregular ? ' · dein Zyklus schwankt etwas' : ''}`;
      h += `<div class="card card-hero cy-hero">
        <p class="cy-kick">${ph.e} ${esc(ph.n)}${M.fertileNow && M.phase !== 'men' ? ' · fruchtbare Tage' : ''}</p>
        <div class="cy-ringbox">${ring(M, all)}<div class="cy-ringc"><small>Zyklustag</small><b>${M.day}</b><span>von ca. ${M.avg}</span></div></div>
        <h3 class="cy-headline">${esc(head)}</h3><p class="cy-sub">${esc(sub)}</p>
        <div class="btn-row">${M.last._open
          ? `<button class="btn btn-primary" data-cy="end">${C.icon('check','sm')}Periode ist vorbei</button>`
          : `<button class="btn btn-primary" data-cy="start">${C.icon('drop','sm')}Periode hat begonnen</button>`}
          <button class="btn btn-line" data-cy-day="${M.t}">${C.icon('plus','sm')}Heute eintragen</button></div>
        ${legend(all)}
      </div>`;
      h += `<div class="card" style="margin-top:14px"><div class="cy-tip"><span class="cy-emo">${ph.e}</span><div><b>${esc(ph.n)}${M.ovFromTest && M.phase === 'ovu' ? ' (laut Test)' : ''}</b><p>${esc(ph.me)}</p>${!M.horm && !M.last._open && M.day <= M.ovHi ? `<p class="small muted" style="margin-top:6px">Eisprung ${M.ovFromTest ? 'laut Test' : 'geschätzt'} zwischen ${fd(add(M.last.date, M.ovLo - 1))} und ${fd(add(M.last.date, M.ovHi - 1))}.</p>` : ''}</div></div></div>` + hinweis(M);
    }
    // Heute
    const td = M.days[M.t];
    h += `<div class="card card-tap" data-cy-day="${M.t}" style="margin-top:14px"><div class="card-title">${C.icon('heart')}Heute<span class="end">${C.icon('pen','sm')}</span></div>
      ${td && hasData(td) ? todayPills(td, { flow:true, mood:true, symptoms:true, priv:true }) + (td.note ? `<p class="small muted" style="margin-top:8px">${esc(td.note)}</p>` : '') : '<p class="muted small">Wie fühlst du dich? Stimmung, Symptome oder Blutung eintragen.</p>'}</div>`;
    // Kalender
    h += `<h3 class="section-title">Kalender</h3>` + calendar(M, pg.active ? { period:true, fertile:false } : { period:true, fertile:!M.horm }, true);
    // Verlauf
    h += `<h3 class="section-title">Verlauf<span class="end"><button class="btn btn-ghost btn-sm" data-cy="addper">${C.icon('plus','sm')}Nachtragen</button></span></h3>`;
    if(M.eps.length){
      if(M.recent.length) h += `<div class="cy-stats" style="margin-bottom:12px"><div><b>${M.avg}</b><span>Ø Zyklus</span></div><div><b>${M.per}</b><span>Ø Periode</span></div><div><b>${M.recent.length >= 2 ? M.minL + '–' + M.maxL : '–'}</b><span>Spanne</span></div></div>`;
      if(M.odd) h += `<p class="hint" style="margin:-2px 4px 12px">${M.odd === 1 ? 'Ein ungewöhnlicher Abstand zählt' : M.odd + ' ungewöhnliche Abstände zählen'} beim Durchschnitt nicht mit. Vielleicht fehlt eine Periode.</p>`;
      const rows = M.eps.slice().reverse().slice(0, epAll ? 999 : 12).map((e, i, arr) => {
        const idx = M.eps.indexOf(M.eps.find(x => x.id === e.id)), nx = M.eps[idx + 1];
        const cl = nx ? diff(e.date, nx.date) : null;
        const pl = diff(e.date, e._end) + 1;
        const sub = e._open ? `läuft · Tag ${pl}` : `${tage(pl)} Periode${cl ? ' · Zyklus ' + cl + ' Tage' : ' · aktueller Zyklus'}`;
        return `<button class="row" data-cy-ep="${esc(e.id)}"><span class="row-ico">🌹</span><span class="row-main"><b>${fds(e.date)}${e._open ? '' : ' – ' + fds(e._end)}</b><span class="row-sub">${esc(sub)}</span></span><span class="row-end">${C.icon('r','sm')}</span></button>`;
      }).join('');
      h += `<div class="list">${rows}</div>${!epAll && M.eps.length > 12 ? `<button class="btn btn-ghost btn-sm btn-block" data-cy="epall">Alle ${M.eps.length} anzeigen</button>` : ''}`;
    } else h += `<div class="card card-soft center"><p class="muted small">Noch keine Perioden eingetragen.</p></div>`;
    // Freigaben
    const pn = partnerName();
    const sw = (k, ico, t, s) => `<label class="row"><span class="row-ico">${ico}</span><span class="row-main"><b>${t}</b><span class="row-sub">${s}</span></span><input type="checkbox" class="toggle" data-cy-share="${k}" ${sh[k] ? 'checked' : ''} aria-label="${esc(t)}"></label>`;
    h += `<h3 class="section-title">Für ${esc(pn)}<span class="end">${C.partner ? `<button class="btn btn-ghost btn-sm" data-cy="preview">${ICON_EYE}Vorschau</button>` : ''}</span></h3>
      <div class="card cy-share" style="padding:6px 14px"><p class="small muted" style="padding:10px 4px 6px">Was du hier ausschaltest, zeigt die App ${esc(pn)} nicht an. Periode, Phasen und fruchtbare Tage liegen dabei Ende-zu-Ende verschlüsselt bei euch beiden. Symptome und Stimmung verschlüsselt die App zusätzlich mit deinem privaten Schlüssel, solange du sie nicht teilst.</p>
      ${sw('period','🌹','Periode & Vorhersage','Tag der Periode, nächster Termin')}
      ${M.horm ? '' : sw('phases','🌙','Zyklusphase & Tipps','Aktuelle Phase mit kurzer Erklärung')}
      ${sw('fun','🚨','Lustiger Lagebericht','Zeigt ' + esc(pn) + ' die Phase mit Warnstufe und Humor')}
      ${sw('mood','😊','Stimmung','Deine Stimmung von heute')}
      ${sw('symptoms','🤕','Symptome','Krämpfe, Kopfschmerzen & Co.')}
      ${M.horm ? '' : sw('fertile','🌸','Fruchtbare Tage','Ungefährer Zeitraum & Eisprung')}
      <div class="cy-priv" style="padding:4px 0 12px">${C.icon('lock')}<span>Notizen, Temperatur, Tests und „Nähe“ sind mit deinem privaten Schlüssel verschlüsselt – auch ${esc(pn)} kann sie technisch nicht lesen.</span></div></div>`;
    // Schwangerschaft
    if(!pg.active) h += `<div class="card card-tap" data-cy="preg" style="margin-top:14px"><div class="cy-mini"><span class="cy-ico">🤍</span><div class="grow"><b>Wir sind schwanger</b><span class="row-sub">Schwangerschafts-Modus mit Wochen, Babygröße und Countdown</span></div>${C.icon('r')}</div></div>`;
    h += `<div class="btn-row" style="margin-top:14px"><button class="btn btn-soft btn-sm" data-cy="settings">${ICON_GEAR}Einstellungen</button><button class="btn btn-line btn-sm" data-cy="import">Daten importieren</button></div>`;
    h += `<p class="cy-disc">${DISC} <button class="cy-how" data-cy="how">Wie wird gerechnet?</button></p>`;
    return h;
  }
  // Sachlicher Hinweis, wenn die Werte außerhalb des Üblichen liegen (FIGO: 24–38 Tage, Blutung bis 8 Tage)
  function hinweis(M){
    if(M.horm || M.recent.length < 3) return '';
    const a = [];
    if(M.avg < 24 || M.avg > 38) a.push(`Deine letzten Zyklen dauern im Schnitt ${M.avg} Tage. Als üblich gelten 24 bis 38.`);
    if(M.per > 8) a.push(`Deine Periode dauert im Schnitt ${M.per} Tage. Als üblich gelten bis zu 8.`);
    return a.length ? `<div class="card" style="margin-top:14px"><div class="cy-tip"><span class="cy-emo">📋</span><div><b>Gut zu wissen</b><p>${a.join(' ')} Das muss nichts bedeuten. Sprich es beim nächsten Termin in der Frauenarztpraxis einfach an.</p></div></div></div>` : '';
  }

  function viewPartner(M, sh, preview){
    const o = ownerMember(), on = C.firstName(o), pg = preg();
    if(pg.active){
      if(pg.share) return pregView(pg, false) + `<p class="cy-disc">${DISC}</p>`;
      return nothingShared(o);
    }
    if(!sh.period && !sh.phases && !sh.mood && !sh.symptoms && !sh.fertile) return nothingShared(o);
    let h = '';
    const view = { period: sh.period, phases: sh.phases, fertile: sh.fertile, symptoms: sh.symptoms, mood: sh.mood };
    const lp = sh.fun ? lagePhase(M, sh) : null, fun = lp && (preview || funPref());
    if(fun) h += lageCard(M, lp, on, preview);
    if(M.last && (sh.period || sh.phases || sh.fertile)){
      const pp = partnerPhase(M, sh), ph = PH[pp];
      let head, sub = '';
      if(sh.period){
        head = partnerHead(M, on);
        sub = M.last._open ? `voraussichtlich noch bis ${fd(add(M.last.date, Math.max(M.per, M.day) - 1))}` : M.horm && M.expected < M.t ? '' : `ca. ${fd(M.next)}`;
      } else head = `${on} ist in der ${pp === 'late' ? 'Lutealphase' : ph.n}`;
      if(sh.fertile && M.fertileNow && !M.last._open) sub = (sub ? sub + ' · ' : '') + 'gerade fruchtbare Tage';
      h += `<div class="card card-hero cy-hero"${fun ? ' style="margin-top:14px"' : ''}>
        <p class="cy-kick">${ph.e} ${esc(sh.phases ? (pp === 'late' ? 'Lutealphase' : ph.n) : 'Zyklus')}</p>
        ${sh.phases ? `<div class="cy-ringbox">${ring(M, view)}<div class="cy-ringc"><small>Zyklustag</small><b>${M.day}</b><span>${C.memberMascot(o, { size: 34 })}</span></div></div>` : `<div class="cy-duo">${C.memberMascot(o, { heart: true, cls:'sway' })}</div>`}
        <h3 class="cy-headline">${esc(head)}</h3>${sub ? `<p class="cy-sub">${esc(sub)}</p>` : ''}
        ${sh.phases ? legend(view) : ''}
      </div>`;
      if(sh.phases || sh.period){
        const tipPh = sh.phases ? pp : (M.last._open ? 'men' : null);
        if(tipPh) h += `<div class="card" style="margin-top:14px"><div class="card-title">Kurz erklärt${lp && !fun ? '<span class="end"><button class="btn btn-ghost btn-sm" data-cy="funon">Lagebericht zeigen</button></span>' : ''}</div><div class="cy-tip"><span class="cy-emo">${PH[tipPh].e}</span><div><b>${esc(PH[tipPh].n)}</b><p>${esc(PH[tipPh].pa(on))}</p></div></div></div>`;
      }
    } else if(sh.period || sh.phases){
      h += `<div class="card empty">${C.memberMascot(o, { heart: true })}<h3>${esc(on)} hat gerade erst angefangen</h3><p>Sobald es Einträge gibt, siehst du hier Phase und Tipps.</p></div>`;
    }
    // Heute: Stimmung / Symptome
    const d = M.days[M.t] || M.days[add(M.t, -1)];
    const isToday = !!M.days[M.t];
    if(d && ((sh.mood && (d.mood || (d.tags || []).length)) || (sh.symptoms && (d.symptoms || []).length))){
      h += `<div class="card" style="margin-top:14px"><div class="card-title">${C.icon('heart')}${esc(on)} ${isToday ? 'heute' : 'gestern'}</div>${todayPills(d, { mood: sh.mood, symptoms: sh.symptoms })}</div>`;
    }
    if(sh.period || sh.fertile) h += `<h3 class="section-title">Kalender</h3>` + calendar(M, view, false);
    h += `<p class="cy-disc">${esc(on)} entscheidet, was hier sichtbar ist. Private Details wie Notizen sind mit ${esc(on)}s eigenem Schlüssel verschlüsselt und nur für ${esc(on)} lesbar. ${DISC}</p>`;
    return h;
  }
  function nothingShared(o){
    return `<div class="card empty">${C.memberMascot(o, { heart: true })}<h3>Nichts freigegeben</h3><p>${esc(C.firstName(o))} teilt gerade keine Zyklusdaten mit dir.</p></div>`;
  }

  /* ---------- Schwangerschaft ---------- */
  function pregCalc(pg){
    const lmp = okDate(pg.lmp) ? pg.lmp : okDate(pg.due) ? add(pg.due, -280) : null;
    if(!lmp) return null;
    const due = okDate(pg.due) ? pg.due : add(lmp, 280);
    const days = Math.max(0, diff(lmp, today()));
    const w = Math.floor(days / 7), d = days % 7;
    const tri = w < 14 ? 1 : w < 28 ? 2 : 3;
    const left = diff(today(), due);
    const bw = clamp(w, 4, 40);
    const note = PNOTES.find(n => w <= n[0]);
    return { lmp, due, days, w, d, ssw: `SSW ${w}+${d}`, tri, left, prog: clamp(days / 280, 0, 1), baby: BABY[bw], note };
  }
  function pregView(pg, owner){
    const P = pregCalc(pg);
    if(!P) return '';
    const o = ownerMember(), on = C.firstName(o);
    const cd = P.left > 0 ? `noch ${tage(P.left)} bis zum ${fd(P.due)}` : P.left === 0 ? 'Heute ist der errechnete Termin' : `${tage(-P.left)} nach dem errechneten Termin`;
    const head = owner ? P.ssw : `${on} ist in ${P.ssw}`;
    let h = `<div class="card card-hero cy-hero cy-preg">
      <div class="cy-duo">${C.memberMascot(owner ? C.me : o, { heart: true, cls:'sway' })}<span class="cy-mid">🤍</span>${C.memberMascot(owner ? (C.partner || { mascot:'pi' }) : C.me, { cls:'sway' })}</div>
      <p class="cy-kick">${P.tri}. Trimester</p>
      <p class="big-num">${esc(head)}</p>
      <div class="cy-fruit" aria-hidden="true">${P.baby[1]}</div>
      <p class="cy-headline" style="margin-top:0">${esc(wie(P.baby[0]))}</p>
      <div class="cy-pbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(P.prog * 100)}"><i style="width:${(P.prog * 100).toFixed(1)}%"></i></div>
      <div class="cy-tri"><span class="${P.tri === 1 ? 'on' : ''}">1. Trimester</span><span class="${P.tri === 2 ? 'on' : ''}">2.</span><span class="${P.tri === 3 ? 'on' : ''}">3. Trimester</span></div>
      <p class="cy-sub" style="margin-top:10px">${esc(cd)}</p>
    </div>
    <div class="card" style="margin-top:14px"><div class="card-title">${C.icon('sparkle')}Diese Woche</div>
      <div class="cy-tip"><span class="cy-emo">${owner ? '🤰' : '🫶'}</span><div><b>${owner ? 'Für dich' : 'Für dich als Partner'}</b><p>${esc(owner ? P.note[1] : P.note[2])}</p></div></div>
      ${owner && C.partner ? `<div class="cy-tip" style="margin-top:14px"><span class="cy-emo">🫶</span><div><b>Für ${esc(partnerName())}</b><p>${esc(P.note[2])}</p></div></div>` : ''}
      <p class="hint" style="margin-top:12px">Bei Fragen sind Hebamme und Ärztin die besten Ansprechpartnerinnen.</p>
    </div>
    <div class="card card-tap" data-goto="calendar" style="margin-top:14px"><div class="cy-mini"><span class="cy-ico">${C.icon('cal')}</span><div class="grow"><b>Termine planen</b><span class="row-sub">Vorsorge, Ultraschall & Kurse im gemeinsamen Kalender</span></div>${C.icon('r')}</div></div>`;
    if(P.w >= 42) h += `<div class="card center" style="margin-top:14px"><p class="small">Ist euer Baby schon da?</p><button class="btn btn-soft btn-sm" style="margin-top:10px" data-cy="pregend">Modus beenden</button></div>`;
    if(owner) h += `<div class="btn-row" style="margin-top:14px"><button class="btn btn-line btn-sm" data-cy="preg">${C.icon('pen','sm')}Bearbeiten</button><button class="btn btn-ghost btn-sm" data-cy="pregend">Modus beenden</button></div>`;
    return h;
  }

  /* ============================ Sheets ============================ */
  function openSetup(){
    const b = C.openSheet(`<form id="cyfSetup" class="stack">
      <p class="muted">Schön, dass du dabei bist 🌸 Ein paar Angaben genügen – alles lässt sich später ändern.</p>
      <label class="field"><span>Wann hat deine letzte Periode begonnen?</span><input class="input" type="date" name="d" max="${today()}"></label>
      <div class="cy-num"><label class="field"><span>Zykluslänge</span><input class="input" type="number" inputmode="numeric" name="c" min="18" max="60" value="28"></label>
      <label class="field"><span>Periodenlänge</span><input class="input" type="number" inputmode="numeric" name="p" min="2" max="10" value="5"></label></div>
      <p class="hint">Weißt du nicht genau? Kein Problem – die Werte lernt die App mit der Zeit selbst.</p>
      ${hormRow(false)}
      <button class="btn btn-primary btn-block" type="submit">Los geht's</button>
      <button class="btn btn-line btn-block" type="submit" value="import">Aus anderer App übernehmen</button></form>`, { title: 'Zyklus einrichten' });
    b.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const imp = e.submitter && e.submitter.value === 'import';
      const f = e.target, h = f.h.checked, d = imp ? '' : f.d.value, c = clamp(parseInt(f.c.value, 10) || 28, 18, 60), p = clamp(parseInt(f.p.value, 10) || 5, 2, 10);
      C.closeSheet();
      await C.save('cycle', { owner: C.me.id, cyc: c, per: p, horm: h, since: today(), at: Date.now() });
      await newKey(); migrated = true;
      if(!C.state.cycleshare) await C.save('cycleshare', Object.assign({}, DEF_SHARE));
      if(okDate(d) && d <= today()) await put([{ id: C.uuid(), type: 'period', date: d, end: diff(d, today()) < p ? null : add(d, p - 1) }]);
      C.rerender(); if(imp) return openImport();
      C.toast('Eingerichtet 🌸');
    };
  }
  async function openDay(iso){
    if(iso > today()) return;
    if(!cfg().pkid) await migrate();
    if(keyState() === 'loading') await loadKey();
    const ks = keyState();
    if(ks !== 'ok') return keyHelp(ks);
    await decryptAll();
    const M = model(), d = M.days[iso] || {}, t = today();
    const title = iso === t ? 'Heute' : iso === add(t, -1) ? 'Gestern' : C.fmt.dateLong(C.fmt.parse(iso));
    const inPer = M.eps.some(e => iso >= e.date && iso <= e._end);
    const chip = (attr, v, label, on) => `<button type="button" class="chip" data-${attr}="${esc(v)}" aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
    const b = C.openSheet(`<form id="cyfDay">
      <div class="cy-sec" style="margin-top:0"><span class="label">Blutung${inPer ? ' · Periodentag' : ''}</span><div class="chips">
        ${chip('fl', '', 'keine', !d.flow)}${FLOWS.map(f => chip('fl', f[0], f[1] + ' ' + f[0], d.flow === f[0])).join('')}</div></div>
      <div class="cy-sec"><span class="label">Stimmung</span><div class="cy-moods">${MOODS.map(m => `<button type="button" data-mo="${m}" aria-pressed="${d.mood === m}" aria-label="Stimmung ${m}">${m}</button>`).join('')}</div>
        <div class="chips" style="margin-top:10px">${TAGS.map(x => chip('tg', x, x, (d.tags || []).includes(x))).join('')}</div></div>
      <div class="cy-sec"><span class="label">Symptome</span><div class="chips">${SYMPTOMS.map(x => chip('sy', x, x, (d.symptoms || []).includes(x))).join('')}</div></div>
      <details class="cy-more" ${d.temp || d.test || d.sex ? 'open' : ''}><summary>＋ Temperatur, Eisprungtest, Nähe</summary>
        <label class="field"><span>Basaltemperatur (°C)</span><input class="input" type="number" inputmode="decimal" step="0.01" min="34" max="42" name="temp" value="${esc(d.temp || '')}" placeholder="z. B. 36,55"></label>
        <div class="field"><span>Eisprungtest</span><div class="seg" data-seg="test">${[['', '–'], ['pos', 'positiv'], ['neg', 'negativ']].map(x => `<button type="button" data-v="${x[0]}" aria-pressed="${(d.test || '') === x[0]}">${x[1]}</button>`).join('')}</div></div>
        <div class="field"><span>Nähe</span><div class="seg" data-seg="sex">${[['', '–'], ['safe', 'geschützt'], ['unsafe', 'ungeschützt']].map(x => `<button type="button" data-v="${x[0]}" aria-pressed="${(d.sex || '') === x[0]}">${x[1]}</button>`).join('')}</div>
        <p class="cy-priv">${C.icon('lock')}<span>Mit deinem privaten Schlüssel verschlüsselt – nur du kannst das lesen.</span></p></div>
      </details>
      <label class="field" style="margin-top:18px"><span>Notiz <small class="faint">(privat verschlüsselt)</small></span><textarea class="textarea" name="note" maxlength="500" placeholder="Was war heute los?">${esc(d.note || '')}</textarea></label>
      <div class="btn-row" style="margin-top:18px">${d.id ? `<button type="button" class="btn btn-danger" data-cy-del>${C.icon('trash','sm')}</button>` : ''}<button class="btn btn-primary" type="submit">Speichern</button></div>
    </form>`, { title });
    const f = b.querySelector('form');
    const single = (sel, attr) => f.querySelectorAll(sel).forEach(x => x.onclick = () => { f.querySelectorAll(sel).forEach(y => y.setAttribute('aria-pressed', y === x && (attr || y.getAttribute('aria-pressed') !== 'true') ? 'true' : 'false')); });
    f.querySelectorAll('[data-fl]').forEach(x => x.onclick = () => f.querySelectorAll('[data-fl]').forEach(y => y.setAttribute('aria-pressed', y === x ? 'true' : 'false')));
    single('[data-mo]');                                   // Emoji: nochmal tippen = abwählen
    f.querySelectorAll('[data-tg],[data-sy]').forEach(x => x.onclick = () => x.setAttribute('aria-pressed', x.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'));
    f.querySelectorAll('.seg').forEach(s => s.querySelectorAll('button').forEach(x => x.onclick = () => s.querySelectorAll('button').forEach(y => y.setAttribute('aria-pressed', y === x ? 'true' : 'false'))));
    const del = f.querySelector('[data-cy-del]');
    if(del) del.onclick = async () => { C.closeSheet(); await C.remove('cyclelog', d.id); C.rerender(); C.toast('Eintrag gelöscht'); };
    f.onsubmit = async e => {
      e.preventDefault();
      const pr = sel => [...f.querySelectorAll(sel + '[aria-pressed=true]')];
      const flow = (pr('[data-fl]')[0] || {}).dataset.fl || '';
      const mood = (pr('[data-mo]')[0] || { dataset: {} }).dataset.mo || '';
      const segv = n => (f.querySelector(`[data-seg=${n}] [aria-pressed=true]`) || { dataset: {} }).dataset.v || '';
      const tv = parseFloat(String(f.temp.value).replace(',', '.'));
      const item = { id: dayId(iso), type: 'day', date: iso };
      if(flow) item.flow = flow;
      const sy = pr('[data-sy]').map(x => x.dataset.sy); if(sy.length) item.symptoms = sy;
      if(mood) item.mood = mood;
      const tg = pr('[data-tg]').map(x => x.dataset.tg); if(tg.length) item.tags = tg;
      const note = f.note.value.trim().slice(0, 500); if(note) item.note = note;
      if(tv >= 34 && tv <= 42) item.temp = Math.round(tv * 100) / 100;
      const te = segv('test'); if(te) item.test = te;
      const sx = segv('sex'); if(sx) item.sex = sx;
      C.closeSheet();
      const list = [];
      if(d._locked && d.priv) item.priv = d.priv;
      if(hasData(item)) list.push(await encodeDay(Object.assign(item, { _locked: d._locked }), share())); else if(d.id) list.push({ id: d.id, deleted: true });
      if(flow && !preg().active){ const ep = periodFor(iso, M); if(ep) list.push(ep); }
      if(list.length) await put(list);
      C.toast('Gespeichert');
    };
  }
  function openPeriod(id){
    const M = model(), e = id ? M.eps.find(x => x.id === id) : null, t = today();
    const b = C.openSheet(`<form id="cyfPer" class="stack">
      <label class="field"><span>Erster Tag</span><input class="input" type="date" name="s" max="${t}" required value="${e ? e.date : ''}"></label>
      <label class="field"><span>Letzter Tag</span><input class="input" type="date" name="e" max="${t}" value="${e && e.end ? e.end : ''}"></label>
      <p class="hint">Leer lassen, wenn die Periode noch läuft.</p>
      <div class="btn-row">${e ? `<button type="button" class="btn btn-danger" data-cy-del>${C.icon('trash','sm')}Löschen</button>` : ''}<button class="btn btn-primary" type="submit">Speichern</button></div></form>`,
      { title: e ? 'Periode bearbeiten' : 'Periode nachtragen' });
    const f = b.querySelector('form');
    const del = f.querySelector('[data-cy-del]');
    if(del) del.onclick = async () => {
      if(!(await C.confirm('Diese Periode wirklich löschen?', { ok: 'Löschen', danger: true }))) return;
      await C.remove('cyclelog', e.id); C.rerender(); C.toast('Gelöscht');
    };
    f.onsubmit = async ev => {
      ev.preventDefault();
      const s = f.s.value, en = f.e.value;
      if(!okDate(s) || s > t) return C.toast('Bitte ein gültiges Datum wählen');
      if(en && (en < s || diff(s, en) > 14)) return C.toast('Der letzte Tag passt nicht ganz');
      const clash = M.eps.find(x => x.id !== (e && e.id) && s <= x._end && (en || s) >= x.date);
      if(clash) return C.toast('Da ist schon eine Periode eingetragen');
      C.closeSheet();
      await put([Object.assign(e ? strip(e) : { id: C.uuid(), type: 'period' }, { date: s, end: en || (diff(s, t) >= 10 ? add(s, model().per - 1) : null) })]);
      C.toast('Gespeichert 🌹');
    };
  }
  function openPreg(){
    const pg = preg(), M = model(), t = today();
    let mode = pg.due && !pg.lmp ? 'due' : 'lmp';
    const lmpDef = pg.lmp || (M.last ? M.last.date : '');
    const b = C.openSheet(`<form id="cyfPreg" class="stack">
      <div class="center">${C.mascot('pi', { heart: true, cls: 'hop', size: 80 })}</div>
      <p class="muted center">Trag ein, was du weißt. Der Rest wird berechnet.</p>
      <div class="seg" data-seg="m"><button type="button" data-v="lmp" aria-pressed="${mode === 'lmp'}">Letzte Periode</button><button type="button" data-v="due" aria-pressed="${mode === 'due'}">Errechneter Termin</button></div>
      <label class="field" data-f="lmp" ${mode === 'lmp' ? '' : 'hidden'}><span>Erster Tag der letzten Periode</span><input class="input" type="date" name="lmp" max="${t}" min="${add(t, -300)}" value="${esc(lmpDef)}"></label>
      <label class="field" data-f="due" ${mode === 'due' ? '' : 'hidden'}><span>Errechneter Geburtstermin</span><input class="input" type="date" name="due" min="${add(t, -20)}" max="${add(t, 290)}" value="${esc(pg.due || '')}"></label>
      <label class="row" style="padding:6px 4px"><span class="row-main"><b>Mit ${esc(partnerName())} teilen</b><span class="row-sub">Zeigt SSW, Babygröße und Tipps</span></span><input type="checkbox" class="toggle" name="share" ${pg.share === false ? '' : 'checked'}></label>
      <p class="hint">Solange der Modus läuft, pausieren die Zyklus-Vorhersagen.</p>
      <button class="btn btn-primary btn-block" type="submit">Speichern</button></form>`, { title: 'Schwangerschaft' });
    const f = b.querySelector('form');
    f.querySelectorAll('[data-seg=m] button').forEach(x => x.onclick = () => {
      mode = x.dataset.v;
      f.querySelectorAll('[data-seg=m] button').forEach(y => y.setAttribute('aria-pressed', y === x ? 'true' : 'false'));
      f.querySelector('[data-f=lmp]').hidden = mode !== 'lmp'; f.querySelector('[data-f=due]').hidden = mode !== 'due';
    });
    f.onsubmit = async e => {
      e.preventDefault();
      let lmp = null, due = null;
      if(mode === 'lmp'){ lmp = f.lmp.value; if(!okDate(lmp) || lmp > t || diff(lmp, t) > 300) return C.toast('Bitte ein gültiges Datum wählen'); due = add(lmp, 280); }
      else { due = f.due.value; if(!okDate(due) || diff(t, due) > 290 || diff(due, t) > 20) return C.toast('Bitte ein gültiges Datum wählen'); lmp = add(due, -280); }
      C.closeSheet();
      await C.save('preg', { active: true, lmp, due, share: f.share.checked, since: pg.since || t, at: Date.now() });
      C.rerender(); C.hearts(null, 8, ['🤍','💗','✨','🍼']); C.toast('Herzlichen Glückwunsch');
    };
  }
  async function endPreg(){
    if(!(await C.confirm('Der Schwangerschafts-Modus wird beendet. Der Zyklus-Tracker läuft danach normal weiter.', { title: 'Modus beenden?', ok: 'Beenden' }))) return;
    await C.save('preg', Object.assign({}, preg(), { active: false, at: Date.now() }));
    C.rerender();
  }
  const hormRow = on => `<label class="row" style="padding:12px 2px"><span class="row-main"><b>Ich verhüte hormonell</b><span class="row-sub">Zum Beispiel mit Pille, Ring oder Hormonspirale. Dann zeigt die App euch beiden keine Phasen, keinen Eisprung und keine fruchtbaren Tage.</span></span><input type="checkbox" class="toggle" name="h" ${on ? 'checked' : ''} aria-label="Ich verhüte hormonell"></label>`;
  function openHow(){
    const M = model(), a = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
    C.openSheet(`<div class="stack">
      <p><b>Nächste Periode:</b> Durchschnitt deiner letzten bis zu 6 Zyklen${M.recent.length ? ` (gerade ${M.avg} Tage)` : `. Noch fehlt Verlauf, deshalb rechnet die App mit ${M.avg} Tagen`}. Ungewöhnlich lange oder kurze Abstände zählen nicht mit.</p>
      <p><b>Eisprung:</b> Er liegt im Mittel gut 12 Tage vor der nächsten Periode, schwankt aber stark. Deshalb zeigt die App einen Zeitraum. Ein positiver Ovulationstest geht vor.</p>
      <p><b>Fruchtbar möglich:</b> 5 Tage vor dem frühesten bis zum spätesten geschätzten Eisprung. Auch außerhalb davon ist eine Schwangerschaft möglich.</p>
      <p><b>Stimmung und Energie:</b> Das sind allgemeine Erfahrungen. Sie treffen nicht auf jede Frau zu.</p>
      <p><b>Lagebericht:</b> Reiner Spaß. Er weiß nichts über dich.</p>
      <p class="small muted">Grundlagen: ${a('https://pmc.ncbi.nlm.nih.gov/articles/PMC6710244', 'Studie mit 612.613 Zyklen')}, ${a('https://pubmed.ncbi.nlm.nih.gov/29763196/', 'FIGO-Richtwerte')}, ${a('https://pmc.ncbi.nlm.nih.gov/articles/PMC27529', 'Studie zum fruchtbaren Zeitraum')}</p>
      <p class="hint">${DISC}</p></div>`, { title: 'Wie wird gerechnet?' });
  }

  /* ---------- Import aus anderen Apps ---------- */
  function lastImport(){
    const it = C.items('cyclelog').filter(x => x.imp), m = Math.max.apply(null, it.map(x => x.imp).concat(0));
    return it.filter(x => x.imp === m);
  }
  async function undoImport(){
    const it = lastImport(); if(!it.length) return;
    const n = it.filter(x => x.type === 'period').length;
    if(!(await C.confirm(`Den letzten Import löschen (${n === 1 ? '1 Periode' : n + ' Perioden'})? Von Hand Eingetragenes bleibt.`, { title: 'Import löschen?', ok: 'Löschen', danger: true }))) return;
    await put(it.map(x => ({ id: x.id, deleted: true }))); C.toast('Import gelöscht');
  }
  const IMP_ERR = { password: 'Die Datei ist geschützt. Gib das Passwort aus der E-Mail ein.', badpassword: 'Mit diesem Passwort lässt sich die Datei nicht öffnen.',
    unknown: 'Dieses Format kenne ich nicht. Gib stattdessen unten die ersten Tage deiner Perioden ein.', empty: 'Darin stehen keine Perioden, die ich lesen kann.', offline: 'Gerade keine Verbindung. Versuch es gleich nochmal.' };
  function openImport(){
    let file = null;
    const b = C.openSheet(`<div class="stack">
      <p class="muted small">Die Datei wird nur auf diesem Handy gelesen und nirgends hochgeladen. Übernommen werden Perioden und Blutungsstärke. Vor dem Speichern siehst du eine Vorschau.</p>
      <label class="btn btn-primary btn-block" style="position:relative;overflow:hidden">Datei auswählen<input type="file" id="cyImpF" aria-label="Datei auswählen" style="position:absolute;inset:0;opacity:0;font-size:60px"></label>
      <div id="cyImpP" hidden><label class="field"><span>Passwort der Datei</span><input class="input" type="text" id="cyImpPw" autocomplete="off" autocapitalize="off" spellcheck="false"></label><button class="btn btn-soft btn-block" id="cyImpGo" style="margin-top:10px">Öffnen</button></div>
      <p class="small" id="cyImpE" role="alert" style="color:var(--danger)" hidden></p>
      <details class="cal-help"><summary>Woher bekomme ich die Datei?</summary><dl>
        <dt>Clue</dt><dd>In den Einstellungen deine Daten anfordern. Du bekommst eine E-Mail mit einer ZIP-Datei und einem Passwort. Der Link gilt nur kurz.</dd>
        <dt>Flo</dt><dd>Auf dein Profilbild tippen, dann „Hilfe“ und den Support anschreiben: „Bitte schickt mir meine Daten als JSON-Datei.“ Datei und Passwort kommen per E-Mail.</dd>
        <dt>Apple Health</dt><dd>Health-App, Profilbild oben rechts, „Alle Gesundheitsdaten exportieren“. Die ZIP-Datei in „Dateien“ sichern und hier auswählen. Bei viel Verlauf dauert das etwas.</dd>
        <dt>Andere Apps</dt><dd>Eine CSV-Datei mit Datum und Blutung klappt oft. Sonst gib die Daten einfach unten ein.</dd></dl></details>
      <label class="field"><span>Oder Daten eintippen</span><textarea class="textarea" id="cyImpT" rows="4" placeholder="Pro Zeile der erste Tag, gern mit letztem Tag:\n03.11.2026 – 07.11.2026\n01.12.2026"></textarea></label>
      <button class="btn btn-line btn-block" id="cyImpTx">Weiter</button></div>`, { title: 'Daten importieren' });
    const $ = q => b.querySelector(q), fail = e => { const c = e && IMP_ERR[e.code] ? e.code : 'unknown'; const m = $('#cyImpE'); m.textContent = IMP_ERR[c]; m.hidden = false; if(c === 'password' || c === 'badpassword'){ $('#cyImpP').hidden = false; $('#cyImpPw').focus(); } };
    const run = async (btn, fn) => { $('#cyImpE').hidden = true; const t = btn && btn.textContent; if(btn){ btn.disabled = true; btn.textContent = 'Liest …'; } else C.toast('Liest …', 1500);
      try{ const R = await fn(); if(b.isConnected) openImportPreview(R); }catch(e){ if(b.isConnected) fail(e); } finally { if(btn){ btn.disabled = false; btn.textContent = t; } } };
    $('#cyImpF').onchange = e => { file = e.target.files[0]; if(!file) return; $('#cyImpP').hidden = true; run(null, () => CAImport.read(file, { today: today() })); e.target.value = ''; };
    $('#cyImpGo').onclick = e => run(e.currentTarget, () => CAImport.read(file, { today: today(), password: $('#cyImpPw').value.trim() }));
    $('#cyImpTx').onclick = e => run(e.currentTarget, async () => CAImport.text($('#cyImpT').value, { today: today() }));
  }
  function openImportPreview(R){
    const M = model(), t = today(), all = CAImport.periods(R, { today: t, per: M.per });
    // Vorhandenes hat Vorrang: alles, was sich mit einer eingetragenen Periode überschneidet oder direkt anschließt, bleibt weg
    const neu = all.filter(p => !M.eps.some(e => p.date <= add(e._end, 3) && (p.end || t) >= add(e.date, -3))), dup = all.length - neu.length;
    const since = add(t, -730), days = Object.keys(R.days).filter(d => R.days[d] && d >= since && d <= t && !M.days[d]);
    if(!neu.length && !days.length) return C.openSheet(`<p>${all.length ? 'Alle Perioden aus der Datei sind schon eingetragen.' : 'In der Datei stehen keine Perioden.'}</p>`, { title: 'Nichts Neues' });
    const cl = usual(neu.slice(1).map((p, i) => diff(neu[i].date, p.date)).filter(l => l >= 15 && l <= 90), M.avg).slice(-6), est = neu.filter(p => p.est).length;
    const row = p => `<div class="row"><span class="row-main"><b>${esc(C.fmt.date(C.fmt.parse(p.date), { day: 'numeric', month: 'short', year: 'numeric' }))}${p.end ? ' – ' + fds(p.end) : ''}</b><span class="row-sub">${p.end ? tage(diff(p.date, p.end) + 1) + (p.est ? ', Ende geschätzt' : '') : 'läuft noch'}</span></span></div>`;
    const info = [dup && (dup === 1 ? '1 Periode ist schon eingetragen und bleibt, wie sie ist.' : dup + ' Perioden sind schon eingetragen und bleiben, wie sie sind.'),
      est && 'Wo kein letzter Tag stand, habe ich ihn geschätzt. Du kannst ihn im Verlauf ändern.', days.length && 'Die Blutungsstärke übernehme ich für die letzten 2 Jahre.', R.skipped && 'Schmierblutungen und andere Einträge wie Stimmung oder Notizen werden nicht übernommen.', R.bad && (R.bad === 1 ? 'Eine Angabe hatte' : R.bad + ' Angaben hatten') + ' kein brauchbares Datum.'].filter(Boolean);
    const b = C.openSheet(`<div class="stack"><p><b>${neu.length === 1 ? '1 Periode' : neu.length + ' Perioden'}</b>${R.source === 'Liste' || R.source === 'CSV' ? '' : ' aus ' + esc(R.source)}${cl.length ? `, im Schnitt alle ${Math.round(mean(cl))} Tage` : ''}. Stimmt das so?</p>
      ${neu.length ? `<div class="list" style="max-height:38vh;overflow:auto">${neu.slice().reverse().map(row).join('')}</div>` : ''}
      ${info.map(x => `<p class="hint">${esc(x)}</p>`).join('')}
      <button class="btn btn-primary btn-block" id="cyImpOk">Übernehmen</button><button class="btn btn-ghost btn-block" id="cyImpNo">Abbrechen</button></div>`, { title: 'Vorschau' });
    b.querySelector('#cyImpNo').onclick = () => C.closeSheet();
    b.querySelector('#cyImpOk').onclick = async e => {
      e.currentTarget.disabled = true; const imp = Date.now();
      C.closeSheet();
      await put(neu.map(p => ({ id: C.uuid(), type: 'period', date: p.date, end: p.end, imp })).concat(days.map(d => ({ id: dayId(d), type: 'day', date: d, flow: R.days[d], imp }))));
      C.toast(neu.length === 1 ? '1 Periode übernommen' : neu.length + ' Perioden übernommen', 3500);
    };
  }
  function openSettings(){
    const c = cfg();
    const b = C.openSheet(`<form id="cyfSet" class="stack">
      <p class="muted small">Diese Werte nutzt die App, solange es noch wenig Verlauf gibt.</p>
      <div class="cy-num"><label class="field"><span>Zykluslänge</span><input class="input" type="number" inputmode="numeric" name="c" min="18" max="60" value="${+c.cyc || 28}"></label>
      <label class="field"><span>Periodenlänge</span><input class="input" type="number" inputmode="numeric" name="p" min="2" max="10" value="${+c.per || 5}"></label></div>
      ${hormRow(c.horm)}
      <button class="btn btn-primary btn-block" type="submit">Speichern</button>
      <hr style="border:0;border-top:1px solid var(--line);margin:22px 0 8px">
      <span class="label">Daten aus anderer App</span>
      <div class="btn-row"><button type="button" class="btn btn-soft" data-cy-imp>Importieren</button>${lastImport().length ? '<button type="button" class="btn btn-line" data-cy-undo>Letzten Import löschen</button>' : ''}</div>
      <hr style="border:0;border-top:1px solid var(--line);margin:22px 0 8px">
      <span class="label">🔑 Privater Schlüssel</span>
      <p class="small muted">Verschlüsselt deine privaten Details. Er liegt nur auf deinen Geräten – beim Abmelden ist er von diesem Gerät weg.</p>
      <div class="btn-row"><button type="button" class="btn btn-soft" data-cy-pk="show">Auf anderes Gerät übertragen</button><button type="button" class="btn btn-line" data-cy-pk="import">Importieren</button></div>
      <hr style="border:0;border-top:1px solid var(--line);margin:22px 0 8px">
      <button type="button" class="btn btn-danger btn-block" data-cy-wipe>${C.icon('trash','sm')}Alle Zyklusdaten löschen</button>
      <p class="hint center">Löscht Perioden, Einträge, Freigaben und den Schwangerschafts-Modus für euch beide.</p></form>`, { title: 'Zyklus-Einstellungen' });
    const f = b.querySelector('form');
    f.onsubmit = async e => {
      e.preventDefault(); C.closeSheet();
      await C.save('cycle', Object.assign({}, cfg(), { cyc: clamp(parseInt(f.c.value, 10) || 28, 18, 60), per: clamp(parseInt(f.p.value, 10) || 5, 2, 10), horm: f.h.checked, at: Date.now() }));
      C.rerender(); C.toast('Gespeichert');
    };
    f.querySelector('[data-cy-imp]').onclick = () => openImport();
    const un = f.querySelector('[data-cy-undo]'); if(un) un.onclick = undoImport;
    f.querySelector('[data-cy-pk=show]').onclick = () => openKeyShow();
    f.querySelector('[data-cy-pk=import]').onclick = () => openKeyImport();
    f.querySelector('[data-cy-wipe]').onclick = async () => {
      if(!(await C.confirm('Wirklich <b>alle</b> Zyklusdaten löschen? Das lässt sich nicht rückgängig machen.', { title: 'Alles löschen?', ok: 'Alles löschen', danger: true }))) return;
      const now = Date.now();
      await C.mergeSave('cyclelog', (C.state.cyclelog || []).filter(x => x && !x.deleted).map(x => ({ id: x.id, deleted: true, at: now })));
      await C.save('preg', { active: false, at: now });
      await C.save('cycleshare', Object.assign({}, DEF_SHARE));
      await C.save('cycle', { owner: null, at: now });
      try{ localStorage.removeItem(pkName()); }catch(e){} PK.raw = PK.key = PK.id = null; DEC.clear(); migrated = false;
      C.rerender(); C.toast('Alles gelöscht');
    };
  }
  const groupCode = raw => raw.replace(/(.{4})/g, '$1 ').trim();
  function keyHelp(ks){
    const b = C.openSheet(`<div class="center">${C.mascot('pi', { size: 72 })}</div>
      <p class="muted" style="margin-top:10px">${ks === 'mismatch' ? 'Der Schlüssel auf diesem Gerät passt nicht zu deinen Einträgen.' : 'Auf diesem Gerät fehlt dein privater Schlüssel.'}
      Hol ihn dir von einem anderen Gerät: <b>Zyklus → Einstellungen → Auf anderes Gerät übertragen</b>.</p>
      <div class="stack" style="margin-top:18px"><button class="btn btn-primary btn-block" data-k="imp">Schlüssel importieren</button>
      <button class="btn btn-line btn-block" data-k="new">Neuen Schlüssel erstellen</button>
      <p class="hint center">Ein neuer Schlüssel macht ältere private Details (Notizen, Temperatur, Tests, „Nähe“, private Symptome) dauerhaft unlesbar.</p></div>`, { title: 'Privater Schlüssel 🔑' });
    b.querySelector('[data-k=imp]').onclick = () => openKeyImport();
    b.querySelector('[data-k=new]').onclick = () => confirmNewKey();
  }
  async function confirmNewKey(){
    if(!(await C.confirm('Mit einem neuen Schlüssel sind ältere private Details auf <b>allen</b> Geräten nicht mehr lesbar. Perioden, Phasen und geteilte Daten bleiben erhalten.', { title: 'Neuen Schlüssel erstellen?', ok: 'Neu erstellen', danger: true }))) return;
    await newKey(); DEC.clear(); C.rerender(); C.toast('Neuer Schlüssel erstellt 🔑');
  }
  async function openKeyShow(){
    if(keyState() === 'loading') await loadKey();
    if(keyState() !== 'ok') return keyHelp(keyState());
    const raw = pkRaw();
    const b = C.openSheet(`<p class="muted small">Öffne die Couple-App auf deinem anderen Gerät, geh zu <b>Zyklus → Einstellungen → Importieren</b> und gib diesen Code ein. Zeig ihn niemandem sonst – auch nicht ${esc(partnerName())}.</p>
      <div class="qrbox" id="cyQr" style="margin:18px auto 14px;width:min(200px,60vw)"><div style="aspect-ratio:1;display:grid;place-items:center" class="faint tiny">QR-Code lädt …</div></div>
      <div class="linkbox"><code id="cyPkCode" style="white-space:normal;word-break:normal;overflow-wrap:anywhere;font-size:14px;line-height:1.6;color:var(--ink)">${esc(groupCode(raw))}</code><button class="btn btn-soft btn-sm" data-k="copy">Kopieren</button></div>
      <p class="hint center">Tipp: Bewahr den Code sicher auf (z. B. im Passwort-Manager). Ohne ihn sind private Details nach dem Abmelden weg.</p>`, { title: 'Schlüssel übertragen 🔑' });
    b.querySelector('[data-k=copy]').onclick = async () => { try{ await navigator.clipboard.writeText(raw); C.toast('Kopiert 🔑'); }catch(e){ C.toast('Kopieren ging nicht – bitte abtippen'); } };
    const el = b.querySelector('#cyQr');
    try{
      if(typeof qrcode === 'undefined') await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'vendor/qrcode.min.js'; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); });
      const q = qrcode(0, 'M'); q.addData(raw); q.make();
      if(el.isConnected) el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    }catch(e){ el.remove(); }
  }
  function openKeyImport(){
    const b = C.openSheet(`<form id="cyfKey" class="stack"><p class="muted small">Gib den Code von deinem anderen Gerät ein (Leerzeichen sind egal).</p>
      <label class="field"><span>Schlüssel-Code</span><textarea class="textarea" name="k" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false" style="font-family:ui-monospace,Menlo,monospace;min-height:84px"></textarea></label>
      <button class="btn btn-primary btn-block" type="submit">Importieren</button></form>`, { title: 'Schlüssel importieren 🔑' });
    b.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const raw = e.target.k.value.replace(/\s+/g, '');
      if(!/^[A-Za-z0-9_-]{43}$/.test(raw)) return C.toast('Der Code sieht nicht vollständig aus');
      const id = await fingerprint(raw);
      if(cfg().pkid && id !== cfg().pkid) return C.toast('Dieser Schlüssel passt nicht zu deinen Einträgen');
      await storeKey(raw);
      if(!cfg().pkid) await C.save('cycle', Object.assign({}, cfg(), { pkid: PK.id, at: Date.now() }));
      DEC.clear(); await decryptAll();
      C.closeSheet(); C.rerender(); C.toast('Schlüssel importiert 🔑');
    };
  }
  function openPreview(){
    const M = model();
    C.openSheet(`<p class="small muted" style="margin-bottom:14px">So sieht ${esc(partnerName())} den Zyklus-Tab gerade:</p><div class="cy-wrap">${viewPartnerAs(M)}</div>`, { title: 'Vorschau' });
  }
  function viewPartnerAs(M){
    // Partner-Ansicht ohne Kalender-Interaktion; Name des Owners bleibt korrekt
    return viewPartner(M, shown(), true).replace(/data-cy-day="[^"]*"/g, '').replace(/data-cy-mon="[^"]*"/g, 'disabled');
  }

  async function startPeriod(){
    const M = model(), t = today();
    if(M.last && diff(M.last.date, t) < 14 && M.last.date !== t){
      if(!(await C.confirm(`Deine letzte Periode hat erst am ${fd(M.last.date)} begonnen. Trotzdem eine neue starten?`, { ok: 'Ja, neu starten' }))) return;
    }
    if(M.last && M.last.date === t) return C.toast('Ist schon eingetragen');
    await put([{ id: C.uuid(), type: 'period', date: t, end: null }]);
    C.toast('Eingetragen');
  }
  async function endPeriod(){
    const M = model(); if(!M.last || !M.last._open) return;
    await put([Object.assign(strip(M.last), { end: today() })]);
    C.toast('Periode beendet');
  }

  /* ============================ Registrierung ============================ */
  C.register({
    id: 'cycle', title: 'Zyklus', icon: 'drop', order: 20,
    render(root, CA){
      C = CA;
      prep();
      const o = ownerMember();
      const M = model();
      let html;
      if(!o) html = viewSetup();
      else if(isOwner()) html = viewOwner(M);
      else html = viewPartner(M, shown());
      root.innerHTML = `<div class="cy-wrap">${html}</div>`;
      root.querySelectorAll('[data-cy]').forEach(b => b.onclick = e => {
        e.stopPropagation();
        const a = b.dataset.cy;
        if(a === 'setup') openSetup();
        else if(a === 'start') startPeriod();
        else if(a === 'end') endPeriod();
        else if(a === 'addper') openPeriod();
        else if(a === 'preg') openPreg();
        else if(a === 'pregend') endPreg();
        else if(a === 'settings') openSettings();
        else if(a === 'import') openImport();
        else if(a === 'how') openHow();
        else if(a === 'epall'){ epAll = true; C.rerender(); }
        else if(a === 'pkimport') openKeyImport();
        else if(a === 'pknew') confirmNewKey();
        else if(a === 'preview') openPreview();
        else if(a === 'funoff' || a === 'funon'){ try{ localStorage.setItem('ca.cyfun', a === 'funon' ? '1' : '0'); }catch(_){} C.rerender(); }
      });
      if(isOwner()){
        root.querySelectorAll('[data-cy-day]').forEach(b => b.onclick = () => openDay(b.dataset.cyDay));
        root.querySelectorAll('[data-cy-ep]').forEach(b => b.onclick = () => openPeriod(b.dataset.cyEp));
        root.querySelectorAll('[data-cy-share]').forEach(x => x.onchange = async () => {
          const k = x.dataset.cyShare, sh = Object.assign({}, share(), { [k]: x.checked });
          C.toast(x.checked ? 'Freigegeben' : 'Nicht mehr sichtbar');
          // Beim Ausschalten erst verschlüsseln, dann Freigabe speichern; beim Einschalten umgekehrt egal
          if(k === 'symptoms' || k === 'mood'){
            if(keyState() === 'ok') await reencodeAll(sh);
            else if(!x.checked) C.toast('Ohne privaten Schlüssel bleiben ältere Einträge nur ausgeblendet', 4000);
          }
          await C.save('cycleshare', sh);
        });
      }
      root.querySelectorAll('[data-cy-mon]').forEach(b => b.onclick = () => {
        const d = C.fmt.parse(calMonth || today()); d.setDate(1); d.setMonth(d.getMonth() + (+b.dataset.cyMon));
        calMonth = C.fmt.iso(d); C.rerender();
      });
    },
    homeCard(CA){
      C = CA;
      prep();
      const o = ownerMember(); if(!o) return '';
      const own = isOwner(), pg = preg(), M = model(), on = C.firstName(o);
      const card = (ico, title, sub) => `<div class="card card-tap" data-goto="cycle"><div class="cy-mini"><span class="cy-ico">${ico}</span><div class="grow"><b>${esc(title)}</b>${sub ? `<span class="row-sub">${esc(sub)}</span>` : ''}</div>${C.icon('r')}</div></div>`;
      if(pg.active){
        if(!own && !pg.share) return '';
        const P = pregCalc(pg); if(!P) return '';
        return card('🤍', `${own ? '' : on + ' · '}${P.ssw} · ${wie(P.baby[0])} ${P.baby[1]}`, P.left > 0 ? `noch ${tage(P.left)} bis zum Termin` : 'Der Termin ist erreicht');
      }
      if(!M.last) return own ? card('🌸', 'Zyklus starten', 'Trag deine letzte Periode ein') : '';
      if(own){
        if(M.last._open) return card('🌹', `Tag ${M.day} deiner Periode`, `Zyklustag ${M.day}`);
        return card(PH[M.phase].e, ownerHead(M), `Zyklustag ${M.day} · ${PH[M.phase].n}`);
      }
      const sh = shown(), lp = sh.fun && funPref() ? lagePhase(M, sh) : null;
      if(lp && lp !== 'late'){
        const G = LAGE[lageKey(M, lp)];
        return `<div class="card card-tap cy-lage" data-lv="${G.lv}" data-goto="cycle"><div class="cy-mini">${wurm(G.lv, 50)}<div class="grow"><b>${esc(G.t)} ${G.e}</b><div class="cy-meter">${[1,2,3,4,5].map(i => `<i class="${i <= G.lv ? 'on' : ''}"></i>`).join('')}</div><span class="row-sub">${esc(sh.period ? partnerHead(M, on) : G.s(on)[tagNr(M.t) % G.s(on).length])}</span></div>${C.icon('r')}</div></div>`;
      }
      if(sh.period){
        if(M.last._open) return card('🌹', partnerHead(M, on), PH.men.s);
        const p = partnerPhase(M, sh);
        return card(sh.phases ? PH[p].e : '🌹', partnerHead(M, on), sh.phases ? PH[p].s : '');
      }
      if(sh.phases){ const p = partnerPhase(M, sh); return card(PH[p].e, `${on} ist in der ${p === 'late' ? 'Lutealphase' : PH[p].n}`, PH[p].s); }
      const d = M.days[M.t];
      if(sh.mood && d && d.mood) return card(d.mood, `${on}s Stimmung heute`, (d.tags || []).join(', '));
      return '';
    }
  });
})();
