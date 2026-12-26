// Speicher der Couple-App: ein Durable Object pro Paar.
// Warum nicht KV wie bei den Gruppen? KV liest bis zu 60 s veraltet und kennt nur "alles überschreiben".
// Hier läuft pro Paar alles nacheinander, jeder Bereich liegt einzeln, und veraltete Schreibversuche werden abgelehnt (409).
// Inhalt ist immer verschlüsselt; der Server kennt nur meta = {name, code}.
const MAX_TOTAL = 4000000;   // Zeichen pro Paar
const MAX_KEY = 1500000;     // Zeichen pro Bereich
const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
export const baseTag = env => (env && typeof env.ct === 'string') ? env.ct.slice(0, 32) : '';

export class CoupleStore {
  constructor(state) {
    this.sql = state.storage.sql; this.storage = state.storage;
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, at INTEGER NOT NULL)');
  }
  get(k) { const r = this.sql.exec('SELECT v FROM kv WHERE k = ?', k).toArray()[0]; return r ? JSON.parse(r.v) : undefined; }
  put(k, v, now) { this.sql.exec('INSERT INTO kv (k, v, at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, at = excluded.at', k, v, now); }

  async fetch(request) {
    const u = new URL(request.url), key = u.pathname.slice(1), now = Date.now();
    const code = request.headers.get('X-Group-Code') || '';
    const meta = this.get('meta');

    // Nur intern vom Worker aufgerufen (Push-Prüfung): meta ohne Code-Kontrolle
    if (key === '_meta') return reply({ meta });

    if (!meta) {
      if (request.method === 'GET') return reply({});
      if (request.method === 'PUT' && key === 'meta') {
        let b; try { b = await request.json(); } catch (e) { return reply({ error: 'bad json' }, 400); }
        if (this.get('meta')) return reply({ error: 'locked' }, 403);
        if (!b || typeof b.code !== 'string' || b.code.length < 16) return reply({ error: 'bad meta' }, 400);
        this.put('meta', JSON.stringify({ name: 'couple', code: b.code.slice(0, 128) }), now);
        return reply({ ok: true, updated: now });
      }
      return reply({ error: 'gone' }, 404);
    }
    if (meta.code !== code) return reply({ error: 'locked' }, 403);

    if (request.method === 'GET' && !key) {
      const out = {}; let up = 0;
      for (const r of this.sql.exec('SELECT k, v, at FROM kv')) { out[r.k] = JSON.parse(r.v); if (r.at > up) up = r.at; }
      out._updated = up;
      return reply(out);
    }
    if (request.method === 'DELETE' && !key) {
      this.sql.exec('DELETE FROM kv');
      return reply({ ok: true, deleted: true });
    }
    if (request.method === 'PUT' && key === 'meta') return reply({ ok: true }); // steht fest
    if (request.method === 'PUT' && /^[a-z]{1,32}$/.test(key)) {
      const raw = await request.text();
      let b; try { b = JSON.parse(raw); } catch (e) { return reply({ error: 'bad json' }, 400); }
      if (!b || b.v !== 1 || typeof b.iv !== 'string' || typeof b.ct !== 'string') return reply({ error: 'only encrypted data' }, 400);
      if (!this.get('meta')) return reply({ error: 'gone' }, 404); // während des Lesens gelöscht
      const cur = this.get(key), base = request.headers.get('X-Base');
      if (base !== null && base !== baseTag(cur)) return reply({ error: 'conflict', current: cur || null }, 409);
      const rest = this.sql.exec('SELECT COALESCE(SUM(LENGTH(v)), 0) AS n FROM kv WHERE k <> ?', key).toArray()[0].n;
      if (raw.length > MAX_KEY || rest + raw.length > MAX_TOTAL) return reply({ error: 'group full' }, 413);
      this.put(key, JSON.stringify({ v: 1, iv: b.iv, ct: b.ct }), now);
      return reply({ ok: true, updated: now });
    }
    return reply({ error: 'method not allowed' }, 405);
  }
}
