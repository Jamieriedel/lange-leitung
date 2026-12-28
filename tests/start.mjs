// Legt eine Gruppe im alten KV-Speicher an und startet den Server lokal: node tests/start.mjs [ordner]
import { createServer } from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
const dir = process.argv[2] || '/tmp/friends-state', w = (...a) => ['wrangler', ...a];
const put = (k, v) => execFileSync('npx', w('kv', 'key', 'put', k, JSON.stringify(v), '--binding', 'DATA', '--local', '--persist-to', dir), { stdio: 'ignore' });
put('g:altgruppe-abc123', { meta: { name: 'Alte Runde', code: '1234' }, members: [{ id: 'alt1', name: 'Jamie', calendars: [{ id: 'kalt', src: 'link', label: 'iCloud', busy: [], fetchedAt: Date.now() }], updatedAt: 1 }], expenses: [{ id: 'x1', who: 'Jamie', what: 'Pizza', amount: 30, at: 1 }], _updated: 5 });
put('u:altgruppe-abc123', { kalt: 'http://localhost:8791/kal.ics' });
// kleiner Kalender-Anbieter für den Hintergrund-Abgleich
const tag = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10).replace(/-/g, '');
createServer((q, r) => { r.setHeader('Content-Type', 'text/calendar'); r.end(['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:1', `DTSTART:${tag}T080000Z`, `DTEND:${tag}T160000Z`, 'SUMMARY:Frühdienst', 'LOCATION:Klinik', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')); }).listen(8791);
spawn('npx', w('dev', '--local', '--port', '8788', '--var', 'LOKAL:1', '--persist-to', dir), { stdio: 'inherit' });
