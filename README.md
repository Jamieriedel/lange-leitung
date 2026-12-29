# Friends-App

Gemeinsame freie Zeiten für deine Gruppe finden, dazu Treffen, Ideen, Umfragen und Kosten.

**Live:** https://jamieriedel.github.io/lange-leitung/

## Aufbau
- `index.html` Oberfläche und Skript, `mehr.js` Abgleich, Gruppe verwalten, feste Arbeitszeiten, Kosten, Schnelleingabe
- `abgleich.js` für App und Server: Unterschied zweier Listen berechnen und anwenden, Feiertage
- `worker.js` Server, `gruppe.js` Speicher (ein Durable Object pro Gruppe, in der EU), `push.js` Mitteilungen, `ics-busy.js` Kalender lesen
- `couple-store.js` und `couple/`: Altbestand der Couple-App, nur noch zum Umziehen
- `datenschutz.html`, `impressum.html`, `nutzung.html`: Ändert sich ein Datenfluss, dort mitändern

## Regeln
- Kalender-Links gehen nur an den eigenen Server, nie in eine Adresse und nie an andere Dienste.
- Alles vom Server läuft durch `rein()`. Fremder Text kommt nie in ein `onclick`.
- Gespeichert wird über `saveKey()`: Es schickt nur den Unterschied, gleichzeitige Änderungen gehen nicht verloren.
- Nach Änderungen `?v=` in `index.html` und `CACHE` in `sw.js` erhöhen.

## Testen
`node tests/start.mjs` startet den Server lokal, dann `node tests/server.mjs` (nur einmal pro Start), `node tests/wecker.mjs` und `python3 tests/app.py`.

## Veröffentlichen
Push auf `main`: GitHub Pages stellt die App online, Cloudflare Workers Builds den Server.

## Monat und Vorhaben
- `monat.js`: Monatsansicht im Reiter „Kalender“ und Terminsuche für Vorhaben (`wannados`). Das Treffen trägt `vh: <id>`, nur daraus ergibt sich „geplant“. Wird es gelöscht, ist das Vorhaben wieder offen.
- `moPasst(tag, wann)` sagt, wie viele können und wer nicht. Nach der letzten bekannten Schicht (`moBis`) gilt niemand als frei. Leute ohne Kalender zählen als frei und stehen unter dem Kalender.
- Kalender werden 190 Tage voraus gelesen (`HORIZON` in `index.html`, `parseBusy` in `gruppe.js`).
- Test: `python3 tests/monat.py` nach `node tests/start.mjs`.
