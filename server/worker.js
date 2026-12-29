// İstanbul Rush 3D çevrimiçi skor tablosu: Cloudflare Workers + D1.
// Uç noktalar: GET /top?board=time  ·  POST /submit {board, value, car, name}
const BOARDS = {
  time: { lower: true, min: 40, max: 600 }, race: { lower: true, min: 80, max: 1200 },
  time_y: { lower: true, min: 20, max: 600 }, race_y: { lower: true, min: 60, max: 1200 },
  time_k: { lower: true, min: 20, max: 600 }, race_k: { lower: true, min: 40, max: 1200 }, time_a: { lower: true, min: 20, max: 600 }, race_a: { lower: true, min: 40, max: 1200 },
  time_b: { lower: true, min: 20, max: 600 }, race_b: { lower: true, min: 40, max: 1200 }, time_o: { lower: true, min: 20, max: 600 }, race_o: { lower: true, min: 40, max: 1200 }, time_m: { lower: true, min: 20, max: 600 }, race_m: { lower: true, min: 40, max: 1200 },
  cup: { lower: false, min: 1, max: 500000 }, courier: { lower: false, min: 1, max: 100000 },
  drift: { lower: false, min: 1, max: 200000 }, jump: { lower: false, min: 1, max: 200 }, escape: { lower: false, min: 5, max: 3600 },
};
const CARS = new Set(['gt', 'taxi', 'suv', 'classic', 'hatch', 'ev', 'dolmus', 'v12']);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...cors } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (url.pathname === '/top' && req.method === 'GET') {
      const board = url.searchParams.get('board');
      const b = BOARDS[board];
      if (!b) return json({ error: 'board' }, 400);
      const order = b.lower ? 'ASC' : 'DESC';
      const { results } = await env.DB.prepare(`SELECT name, value, car, created_at FROM scores WHERE board = ? ORDER BY value ${order} LIMIT 20`).bind(board).all();
      return json({ scores: results });
    }
    if (url.pathname === '/submit' && req.method === 'POST') {
      let body;
      try { body = await req.json(); } catch { return json({ error: 'json' }, 400); }
      const b = BOARDS[body.board];
      const value = Number(body.value);
      if (!b || !Number.isFinite(value) || value < b.min || value > b.max || !CARS.has(body.car)) return json({ error: 'invalid' }, 400);
      const name = String(body.name || 'Sürücü').replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 16) || 'Sürücü';
      // basit sınır: aynı IP'den dakikada en fazla 6 kayıt
      const ip = req.headers.get('cf-connecting-ip') || '0';
      const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM scores WHERE ip = ? AND created_at > ?').bind(ip, Date.now() - 60000).first();
      if (recent && recent.n >= 6) return json({ error: 'rate' }, 429);
      await env.DB.prepare('INSERT INTO scores (board, name, value, car, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(body.board, name, value, body.car, ip, Date.now()).run();
      return json({ ok: true });
    }
    return json({ error: 'not found' }, 404);
  },
};
