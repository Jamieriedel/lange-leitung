// Rechnet Erinnerung und Sonntags-Vorschau ohne Server nach: node tests/wecker.mjs
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s,c,n){return s==='cloudflare:workers'?{url:'data:text/javascript,export class DurableObject{}',shortCircuit:true}:n(s,c)}"));
const { Gruppe, vorschau, berlin, berlinMs } = await import('../gruppe.js'); let ok = 0, bad = 0; const t = (n, c, x) => { c ? ok++ : bad++; if (!c) console.log('FAIL', n, x); }, H = 36e5;
t('Winter', new Date(berlinMs(2027, 0, 4, 18)).toISOString() === '2027-01-04T17:00:00.000Z'); t('Sommer', new Date(berlinMs(2027, 6, 4, 18)).toISOString() === '2027-07-04T16:00:00.000Z');
const g = Object.create(Gruppe.prototype), S = {}; g.get = k => S[k]; const st = berlinMs(2027, 0, 8, 19); // Freitag, 19 Uhr
S.events = [{ id: 'e', title: 'Bowling', start: st, end: st + H, at: berlinMs(2027, 0, 4, 9) }]; const am = berlinMs(2027, 0, 7, 18);
t('Vortag 18 Uhr', g.termine(am - H)[0].at === am); t('kurz danach noch', g.termine(am + H).length === 1); t('viel später nicht mehr', g.termine(am + 5 * H).length === 0); S._erinnert = { e: st }; t('nur einmal', g.termine(am).length === 0); S._erinnert = { e: st - 1 }; t('verschoben: wieder', g.termine(am).length === 1);
S._erinnert = {}; S.events[0].at = am + H; t('erst nach 18 Uhr angelegt', g.termine(am + H).length === 0);
const so = berlinMs(2027, 0, 3, 18), m = (id, x) => ({ id, name: id, ...x }), d = { members: [m('A', { fest: { tage: Object.fromEntries([1, 2, 3, 4, 5].map(i => [i, ['08:00', '20:00']])), land: '' } }), m('B', { calendars: [{ id: 'k', busy: [[berlinMs(2027, 0, 9, 0), berlinMs(2027, 0, 10, 0), 1]] }] })], entries: [{ id: 'u', type: 'urlaub', memberId: 'A', start: berlinMs(2027, 0, 5, 0), end: berlinMs(2027, 0, 6, 0) }] };
let v = vorschau(d, so); t('feste Zeiten, Urlaub und Kalender zählen', v.includes('Mo 20–23') && !v.includes('Di ') && v.includes('Mi 20–23') && v.includes('(+2'), v); d.members.pop(); t('allein keine Vorschau', vorschau(d, so) === null); t('Woche', berlin(so).weekday === 0 && berlin(so).hour === 18);
console.log('wecker ok', ok, 'bad', bad); process.exit(bad ? 1 : 0);
