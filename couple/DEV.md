# Couple-App – Entwickler-Doku

Romantischer Spin-off der Friends-App, nur für zwei. Statische PWA unter
`/lange-leitung/couple/`, Backend ist der bestehende Friends-App-Worker
(`WORKER_URL` in `core.js`). Keine Build-Tools, keine Libraries (außer `vendor/qrcode.min.js`).

```
couple/
  index.html            Shell: SVG-Icon-Sprite, #root, Sheet, Toast, lädt core.js + Module (defer)
  app.css               Design-Tokens + Komponenten-Klassen (siehe unten)
  core.js               Krypto, Sync, window.CA, Onboarding, Tabs „Wir“ und „Mehr“, Push
  modules/calendar.js   Modul „Kalender“  (order 10)  – gehört dem Kalender-Agenten
  modules/cycle.js      Modul „Zyklus“    (order 20)  – gehört dem Zyklus-Agenten
  modules/lists.js      Modul „Listen“    (order 30)  – gehört dem Listen-Agenten
  sw.js                 Service Worker: Netzwerk zuerst, Offline-Fallback, Push
  manifest.webmanifest  PWA (start_url/scope "./")
  icons/                icon-192/512, icon-maskable-512, apple-touch-icon (180), badge-96
  vendor/qrcode.min.js  QR-Generator (MIT, Kopie aus der Friends-App)
```

Jedes Modul besitzt **genau eine Datei**. Module ändern `core.js`, `app.css` und `index.html` nicht.
Eigenes CSS injiziert ein Modul selbst (siehe „Modul-CSS“).

---

## Architektur

1. `index.html` lädt `core.js` und danach die Module, alle mit `defer`. Module rufen beim Laden
   `CA.register({...})` auf. `core.js` startet bei `DOMContentLoaded`, wenn alle Module registriert sind.
2. **Start:** Session aus `localStorage` (`ca.couple`) laden → sofort aus dem Cache rendern (`ca.cache`) → `pull()`.
   Ohne Session gibt es Onboarding. Mit `#c=<id>~<key>` im Hash geht es zum Beitreten.
3. **Tabs:** „Wir“ (Kern) + registrierte Module (sortiert nach `order`) + „Mehr“ (Kern). Bei 3 Modulen sind das 5 Tabs.
4. **Sync:** Polling alle 8 s (nur sichtbar) + bei focus/visibilitychange/online. Schreiben geht sofort.
   Klappt es nicht, bleibt der Key in `pending` und wird beim nächsten Pull erneut gesendet.
5. **Events:** Nach jeder Änderung (lokal oder remote) gibt es `CA.on('change', keys => …)`. Der Kern rendert den aktiven
   Tab dann neu (siehe Render-Regeln).

### Server-Protokoll (Worker)
| Aufruf | Zweck |
|---|---|
| `GET /group/<coupleId>` | alle Keys (Envelopes) + `meta` + `_updated` |
| `PUT /group/<coupleId>/<key>` | einen Key speichern. Body = Envelope. Der Kern sendet immer `X-Silent: 1`, damit der Worker keine eigenen Push-Texte erzeugt |
| `PUT /group/<coupleId>/meta` | einmalig `{name:'couple', code}` |
| `POST /group/<coupleId>/notify` | `{from, title, body, tag}` → Web-Push an den Partner (Worker bremst: 1 pro 20 s und Absender) |
| `GET /push/key`, `PUT /push/<coupleId>` `{member, sub}`, `DELETE /push/<coupleId>/<member>` | Push-Abo |
| `GET /?url=<https-ics>` | ICS-Proxy (`CA.proxyUrl(url)`) |

Alle Aufrufe tragen `X-Group-Code: <code>`.
**Key-Namen müssen auf `^[a-z]{1,32}$` passen** (Worker-Regel): nur Kleinbuchstaben, **kein `_`, keine Ziffern**.
`CA.save` wirft bei ungültigen Namen eine Exception.
Gesamtgröße pro Paar: **max. ca. 800 KB** JSON auf dem Server (inkl. Base64-Overhead von ca. 1,4×). Die Daten müssen also schlank bleiben.

---

## Privatsphäre (Pflicht)

- Beim Anlegen erzeugt der Browser einen zufälligen **256-bit-Schlüssel** (`crypto.getRandomValues`).
- Einladungslink: `…/couple/#c=<coupleId>~<base64url-key>`. Der Hash-Teil geht nie an einen Server.
- Der Server sieht nur: `coupleId` (`c-` + 16 Zufallszeichen), `meta = {name:'couple', code}` mit
  `code = SHA-256("couple:" + keyB64u)` als Hex, die ersten 32 Zeichen. Der Code dient als Zugangsprüfung (`X-Group-Code`).
- Jeder andere Key ist ein Envelope `{v:1, iv:<b64>, ct:<b64>}`: AES-GCM-256 über `JSON.stringify(value)`,
  12-Byte-IV, **AAD = `<coupleId>/<key>`**. Ein Envelope lässt sich also nicht unter einen anderen Key oder in ein anderes Paar kopieren.
- Lokal: `localStorage` mit Präfix `ca.` (`ca.couple` = id/key/code/me, `ca.cache` = entschlüsselter Stand, `ca.pending`,
  `ca.tab`, `ca.push.<id>`, `ca.seenPing`, `ca.pingEmoji`, `ca.iosHintOff`). „Abmelden“ löscht alle `ca.*`-Einträge.
- **Push-Texte sind immer generisch.** Ein Name ist okay („💗 Jamie denkt an dich“, „📝 Vivi hat die Einkaufsliste ergänzt“).
  **Nie** Inhalte, Gesundheits- oder Zyklusdaten, Termintitel oder Listeneinträge.
- Module dürfen **keine** Klartextdaten an den Worker schicken. Insbesondere die Friends-Endpunkte `/group/<id>/calurl`
  und `/cal/...` **nicht** benutzen, denn die speichern ICS-URLs im Klartext. ICS-URLs gehören verschlüsselt in einen eigenen Key.
  Beim Abruf über `CA.proxyUrl` sieht der Proxy die URL nur kurz, gespeichert wird sie dort nicht.

---

## Storage-Keys

### Vom Kern reserviert
| Key | Inhalt |
|---|---|
| `meta` | Klartext `{name:'couple', code}` – nicht anfassen |
| `members` | `[{id, name, color, mascot:'mo'|'pi', joined, at, deleted?}]` |
| `settings` | `{since:'YYYY-MM-DD'|'' , partnerName, created}` – Module dürfen **lesen** |
| `days` | `[{id, name, date:'YYYY-MM-DD', yearly:bool, emoji, at, deleted?}]` – wichtige Tage |
| `pings` | `[{id, from, at, emoji}]` – die letzten 30 Liebes-Pings |

### Konvention für Module (Präfix = Modulname, nur a–z)
| Modul | Beispiele |
|---|---|
| Kalender | `calsources` (ICS-URLs, verschlüsselt), `calentries` (eigene Einträge, Homeoffice, Dienste), `calcache` (geparste Busy-Zeiten, klein halten) |
| Zyklus | `cycle` (Einstellungen), `cyclelog` (Tage/Symptome), `cycleshare` (was der Partner sehen darf) |
| Listen | `lists` (Listen-Metadaten), `listitems`, `recipes` |

Hinweis: In der Aufgabenbeschreibung stand `cycle_*`/`cal_*`. Der Worker erlaubt aber keinen Unterstrich, deshalb
`cyclelog`, `calentries` usw.

**Datenmodell-Empfehlung:** Sammlungen als Arrays von Items `{id, at, …}` speichern und mit `CA.upsert` / `CA.remove`
ändern. Dann merged der Kern gleichzeitige Änderungen beider Handys pro Item (das neueste `at` gewinnt, gelöschte Items
werden als `{id, deleted:true, at}` gemerkt und nach 60 Tagen verworfen). Für Einzelwerte (Objekte) gilt
**last-write-wins pro Key**, deshalb große Objekte lieber in Items zerlegen.

---

## Die CA-API (`window.CA`)

```js
CA.state            // entschlüsselter Stand aller Keys, z. B. CA.state.listitems (nur lesen, Änderungen nur über save)
CA.me               // {id, name, color, mascot}
CA.partner          // dito oder null (noch nicht beigetreten)
CA.members          // aktive Mitglieder (max. 2)
CA.memberById(id)   // auch gelöschte
CA.firstName(m)     // Anzeigename, nie leer
CA.coupleId, CA.activeTab, CA.version

// Speichern
await CA.save(key, value)            // verschlüsseln + PUT. Löst 'change' aus. Gibt true/false zurück (false = offline, bleibt pending)
await CA.mergeSave(key, items)       // frisch pullen, Items per id mergen, speichern
await CA.upsert(key, item)           // setzt id (falls fehlt) + at=now, mergeSave → gibt das Item zurück
await CA.remove(key, id)             // Tombstone {id, deleted:true, at}
CA.items(key)                        // Array ohne gelöschte Items
CA.mergeItems(a, b)                  // reine Merge-Funktion
await CA.pull() / CA.refresh()       // sofort synchronisieren → 'ok'|'empty'|'offline'|'locked'

// Events
const off = CA.on('change', keys => { if (keys.includes('listitems')) … });   // off() entfernt den Listener
CA.on('tab', id => …)                // Tab wurde gewechselt

// UI
CA.toast('Gespeichert 💗')
const body = CA.openSheet(html, { title: 'Neuer Eintrag', onClose(){} });  // gibt den Sheet-Body zurück
CA.closeSheet()
if (await CA.confirm('Wirklich löschen?', { ok: 'Löschen', danger: true })) …
CA.hearts(elementOrPoint, n?, emojis?)  // kleine fliegende Herzen
CA.mascot('mo'|'pi'|'blu', { heart: true, size: 80, color: '#ff8d8d', cls: 'hop' })  // HTML-String
CA.memberMascot(CA.partner, { heart: true })
CA.icon('plus', 'sm')                 // <svg> aus dem Sprite (siehe unten)
CA.go('calendar')                     // Tab wechseln. Alternativ: <button data-goto="calendar">
CA.rerender()                         // aktiven Tab neu zeichnen

// Helfer
CA.esc(str)  CA.uuid()
CA.fmt.iso(date) → 'YYYY-MM-DD'   CA.fmt.parse('YYYY-MM-DD') → Date (lokal 0:00)   CA.fmt.today()
CA.fmt.daysBetween(a, b)   CA.fmt.date(d, opts?)   CA.fmt.dateShort(d)   CA.fmt.dateLong(d)
CA.fmt.weekday(d, long?)   CA.fmt.time(d)   CA.fmt.num(n)   CA.fmt.rel(ts)   CA.fmt.inDays(n)

// Server
await CA.notify(title, body, tag)     // Push an den Partner, nur generische Texte! Gibt true/false zurück, wirft nie
CA.proxyUrl(icsUrl)                   // URL für fetch() über den ICS-Proxy
CA.WORKER_URL, CA.COLORS, CA.RESERVED_KEYS
```

### Ein Modul registrieren

```js
(function(){
  // CSS einmal injizieren (Klassen mit Modul-Präfix!)
  const css = document.createElement('style');
  css.textContent = `.ls-item{display:flex;gap:10px}`;
  document.head.appendChild(css);

  CA.register({
    id: 'lists',              // a–z, eindeutig; Pane-ID wird #pane-lists
    title: 'Listen',          // Tab-Beschriftung (kurz!)
    icon: 'list',             // Sprite-Name ODER kompletter '<svg class="i">…</svg>'-String
    order: 30,                // Kalender 10, Zyklus 20, Listen 30
    render(root, CA){         // root = <section class="pane">. Idempotent: jedes Mal komplett neu zeichnen
      const items = CA.items('listitems');
      root.innerHTML = items.length ? `<ul class="list">${items.map(i => `
        <li><label class="row"><input type="checkbox" data-id="${CA.esc(i.id)}" ${i.done ? 'checked' : ''}>
        <span class="row-main"><b>${CA.esc(i.text)}</b></span></label></li>`).join('')}</ul>`
        : `<div class="card empty">${CA.mascot('blu')}<h3>Noch leer</h3><p>Was braucht ihr?</p></div>`;
      root.querySelectorAll('input[data-id]').forEach(cb => cb.onchange = () =>
        CA.upsert('listitems', { ...CA.items('listitems').find(x => x.id === cb.dataset.id), done: cb.checked }));
    },
    homeCard(CA){             // optional: kleines Widget auf „Wir“ (HTML-String oder '')
      const open = CA.items('listitems').filter(i => !i.done).length;
      return open ? `<div class="card card-tap" data-goto="lists"><div class="card-title">${CA.icon('list')}Einkauf</div>
        <b>${open} Sachen offen</b></div>` : '';
    }
  });
})();
```

### Render-Regeln
- `render(root, CA)` wird aufgerufen beim Öffnen des Tabs und bei jedem `change`, solange der Tab aktiv ist. Ausnahmen:
  Der Fokus liegt gerade in einem `input`/`textarea`/`select` innerhalb von `root`, oder ein Sheet ist offen.
  Dann übernimmt das Modul bei Bedarf selbst (`CA.on('change')`).
- `homeCard(CA)` wird bei jedem Neuzeichnen von „Wir“ aufgerufen und landet in `<section class="home-slot" data-mod="<id>">`
  unter den Kern-Karten. Leerer String = Slot unsichtbar. Klicks: `data-goto="<tabId>"` wechselt den Tab, sonst eigene Handler
  per Delegation auf `document` mit eigenem Attribut (z. B. `data-ls-…`).
- Event-Handler nach dem Rendern per `addEventListener`/`onclick` an Elemente in `root` hängen. Keine globalen Funktionen.
- **Vom Kern reservierte Attribute** (nicht in Modulen benutzen): `data-ca`, `data-ca-*`, `data-onb`, `data-close-sheet`.
  Öffentlich für Module ist nur `data-goto`.
- Fehler in `render`/`homeCard` werden abgefangen (Konsole + freundliche Fehlerkarte), die App läuft weiter.

### Modul-CSS
In der eigenen JS-Datei ein `<style>` anhängen, Klassen mit Präfix (`.cal-`, `.cy-`, `.ls-`).
Nur Tokens benutzen (`var(--accent)` usw.), damit der Dark Mode automatisch funktioniert. Keine globalen Selektoren
wie `body`, `.card` usw. umdefinieren.

---

## Design-System (`app.css`)

Stil: warm, romantisch, ruhig. Creme-/Rosé-Flächen, Weinrot als Akzent, runde Karten, zarte Verläufe,
Serifen-Headlines (`--font-serif`), System-Sans für Text. Dark Mode folgt `prefers-color-scheme` automatisch über die Tokens.

### Tokens
| Gruppe | Variablen |
|---|---|
| Flächen | `--bg` `--bg-2` `--card` `--card-2` (weiche Karte/Input) `--soft` `--line` `--line-2` |
| Text | `--ink` `--muted` `--faint` |
| Akzent | `--accent` (Weinrot) `--accent-2` `--on-accent` `--accent-soft` `--accent-ink` |
| Romantik | `--rose` `--peach` `--blush` `--plum` `--lilac` |
| Status | `--ok`/`--ok-soft` `--warn`/`--warn-soft` `--danger`/`--danger-soft` |
| Verläufe | `--grad-hero` `--grad-accent` `--grad-soft` |
| Form | `--r-xl` 30 · `--r-lg` 22 · `--r-md` 16 · `--r-sm` 12 · `--r-pill` |
| Schatten | `--shadow-1` (Karten) `--shadow-2` (gehoben) `--shadow-sheet` |
| Typo | `--font` (System-Sans) `--font-serif` (New York/Iowan/Georgia) |
| Layout | `--tabbar-h` `--safe-t` `--safe-b` |
| Maskottchen | `--mo` (Rosé) `--pi` (Mauve) `--blu` (Flieder) |

Zyklus-Farben sollen sich ebenfalls daraus ableiten (z. B. Periode = `--accent`/`--rose`, fruchtbar = `--lilac`, Eisprung = `--peach`).

### Komponenten
| Klasse | Verwendung |
|---|---|
| `.card` | Standardkarte. Varianten: `.card-soft` (flach), `.card-hero` (Verlauf), `.card-accent` (Weinrot-Verlauf), `.card-tap` (klickbar) |
| `.card-title` | Kleine Kopfzeile (Versalien) mit Icon; `<span class="end">` rechts |
| `.section-title` | Serifen-Zwischenüberschrift zwischen Karten; `.end` rechts |
| `.big-num` | Große Serifen-Zahl |
| `.btn` + `.btn-primary` / `.btn-soft` / `.btn-ghost` / `.btn-line` / `.btn-danger` | Buttons; Größen `.btn-sm`, `.btn-block`, `.btn-icon`; Gruppe `.btn-row` |
| `.chips` > `.chip` | Auswahl-Chips; aktiv: `.on` oder `aria-pressed="true"` |
| `.badge` (`.ok`, `.warn`), `.dot` | kleine Labels / Farbpunkte |
| `.field` > `span` + `.input`/`.select`/`.textarea`, `.hint`, `.label` | Formulare |
| `input.toggle[type=checkbox]` | iOS-Schalter |
| `.seg` > `button[aria-pressed]` | Segmented Control |
| `.list` > `li` > `.row` (`.row-ico`, `.row-main` > `b` + `.row-sub`, `.row-end`) | Listen; `.row` kann `button`/`a`/`label`/`div` sein |
| `.empty` (`.mascot`, `h3`, `p`, `.btn`) | Leerer Zustand – immer mit Maskottchen |
| `.mascot` (+ `.hop`, `.sway`) | Über `CA.mascot()` erzeugen |
| Utilities | `.stack` `.stack-sm` `.stack-lg` `.hstack` `.between` `.grid2` `.grow` `.muted` `.faint` `.tiny` `.small` `.center` `.serif` `.sr` |
| Sheet/Toast | nur über `CA.openSheet` / `CA.toast` |

### Icons (Sprite in `index.html`, `CA.icon(name)`)
`heart home cal list drop more plus x check share link r l trash pen bell lock gift qr sparkle logout users`.
Weitere Icons bringt ein Modul als eigenen SVG-String mit (`<svg class="i" viewBox="0 0 24 24">…</svg>`, Stroke 2, `currentColor`).

### Maskottchen
Mo (Rosé), Pi (Mauve) und Blu (Flieder) sind die Würmchen aus der Friends-App, hier mit Bäckchen, Lächeln und optional einem Herz.
`CA.mascot(name, {heart})`. Mitglieder haben `mascot` + `color`; `CA.memberMascot(m)` zeichnet sie in ihrer Farbe.
Leere Zustände und Onboarding zeigen immer ein Maskottchen.

### Texte
Deutsch, „du“, warm und kurz. Emojis sparsam (💗 💞 💌 ✨). Keine Fachbegriffe.

---

## Testen

Lokal: `cd lange-leitung && python3 -m http.server 8000` → `http://localhost:8000/couple/`
(WebCrypto braucht einen sicheren Kontext; `localhost` zählt dazu, `file://` nicht zuverlässig).

Automatisiert (Python Playwright, Chromium): Worker-Host per `context.route(WORKER_URL + '/**', handler)` mit einem
In-Memory-Dict mocken (GET/PUT `/group/<id>[/<key>]` inkl. `X-Group-Code`-Prüfung, POST `/notify`, `/push/*`).
Außerdem `service_workers='block'` setzen, damit `route` greift. Abgedeckter Ablauf:
1. Kontext A: Neues Paar → Einladungslink aus `.linkbox code` lesen → App.
2. Kontext B: Link öffnen → Name ist mit `partnerName` vorausgefüllt → beitreten → sieht A; A sieht B nach `CA.refresh()`.
3. Ping von B → `notify` mit generischem Text; A zeigt den Ping.
4. Server-Dump: jeder Key außer `meta` ist `{v,iv,ct}`; es stehen keine Namen und keine Daten im Klartext drin.
5. Dritter Kontext mit dem Link sieht „Hier sind schon zwei“ (kann nur eine bestehende Identität übernehmen).
6. Alle Tabs bei 320/375/430 px, hell/dunkel: `scrollWidth - clientWidth <= 0`, keine Konsolenfehler.
7. Abmelden löscht alle `ca.*`.

Module sollten zusätzlich testen: Daten über `CA.state` prüfen, beide Kontexte gleichzeitig ändern lassen
(Merge), Push-Texte auf Inhalte prüfen.

---

## Bekannte Grenzen
- Wer den Einladungslink hat, hat vollen Zugriff (Lesen und Schreiben). Der Link ist der Schlüssel.
  Schlüsselrotation oder Rauswerfen gibt es noch nicht.
- Paar komplett vom Server löschen geht noch nicht (nur lokal abmelden). Die Daten bleiben verschlüsselt im KV.
- Last-write-wins bei Einzelwerten. Gleichzeitige Änderungen am selben Item: Das neueste `at` gewinnt (Gerätezeit).
- Push auf iOS nur, wenn die App auf dem Home-Bildschirm liegt (iOS 16.4+).
- Der Worker schickt beim Push als `url` `…/couple/#g=<id>`. Der SW öffnet immer `./`, und `core.js` ignoriert `#g=`.


---

## Nachtrag 1.1

- **Server:** Paare (`c-…`) liegen nicht im KV, sondern in einem Durable Object (`../couple-store.js`), ein Objekt pro Paar.
  Nimmt nur `meta` und verschlüsselte Envelopes an. Grenze: 1,5 Mio. Zeichen pro Key, 4 Mio. pro Paar (ersetzt die 800 KB oben).
- **Kein Überschreiben:** `PUT` schickt `X-Base` (die ersten 32 Zeichen des bekannten `ct`). Passt das nicht, antwortet der Server
  mit `409 {current}`; der Kern merged (Listen pro `id`, Objekte pro Feld) und versucht es erneut.
- **Löschen:** `DELETE /group/<id>` entfernt alles. Danach liefert `GET` kein `meta` → `CA.pull()` gibt `'gone'` zurück, die App zeigt es an.
- **Umzugslink** `#c=<id>~<key>~<paket>`: identifiziert die Person und nimmt `ca.cal.<id>` und `ca.cycle.pk.<id>` mit.
  Neue Daten, die nur lokal liegen, in `MOVE_KEYS` (core.js) ergänzen. Nötig, weil iOS Safari und Home-Bildschirm-App getrennt speichert.
- **Module ohne Tab:** `CA.register({ id, tab: false, homeCard })` – siehe `modules/love.js` (Frage des Tages, Zettel).
- `ical.min.js` liegt lokal in `vendor/`. Keine Skripte von fremden Hosts laden.
- **Tests:** gegen die echte Laufzeit mit `wrangler dev --local`, nicht nur gegen einen nachgebauten Server.

## Nachtrag 1.3

- **Zyklus:** Eisprung = Ø-Zyklus − 12 Tage, als Zeitraum (kürzester − 14 bis längster − 11). `usual()` lässt vergessene Perioden aus dem Schnitt. `cycle.horm` (hormonelle Verhütung) schaltet Phasen, Eisprung und fruchtbare Tage für beide ab; der Partner bekommt immer `shown()` statt `share()`.
- **Import:** `modules/cycleimport.js` (Clue, Flo, Apple Health, drip, CSV, Datumsliste) liest nur auf dem Gerät. `vendor/zip.min.js` (zip.js, BSD-3) wird erst bei ZIP-Dateien geladen. Importierte Einträge tragen `imp:<Zeit>`, damit der letzte Import löschbar ist.
- **Dienstplan-Kürzel:** Key `calcodes {memberId:{at,map:{KÜRZEL:{l,c,m}}}}`. Roh-Titel bleiben lokal, `apply()` übersetzt beim Anzeigen und Teilen. Blöcke: `[s,e,allDay,titel?,kategorie?,'near'|'free'?]`; `near` und `free` zählen nicht als belegt. `cv` im Kalender sorgt für erneutes Teilen nach Änderungen. „RD“/„Rufdienst“ ist ab Werk `near`.
