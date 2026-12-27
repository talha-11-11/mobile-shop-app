// PokitBio Mobile Shop Management — server
// Developed by PokitBio
// Storage: Postgres (Neon) when DATABASE_URL is set, otherwise a local JSON file (for testing).
// Data is append-only: updates never delete existing records.

const express = require('express');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const PORT = process.env.PORT || 3000;
const SECRET = process.env.SECRET || 'change-this-secret-in-render';
const APP_NAME = 'PokitBio Mobile Shop Management';
const SHOP_NAME = process.env.SHOP_NAME || '';
const ROLES = ['owner', 'manager', 'accounts', 'repairer'];

// ---------- Which role may write which record type ----------
const ALL = ['owner', 'manager', 'accounts', 'repairer'];
const PERMS = {
  'settings.set': ['owner'],
  'product.add': ['owner', 'manager'],
  'product.update': ['owner', 'manager'],
  'stock.adjust': ['owner', 'manager'],
  'unit.update': ['owner', 'manager'],
  'purchase.add': ['owner', 'manager'],
  'sale.add': ['owner', 'manager'],
  'sale.void': ['owner'],
  'purchase.void': ['owner'],
  'party.add': ['owner', 'manager', 'accounts'],
  'party.update': ['owner', 'manager', 'accounts'],
  'payment.add': ['owner', 'manager', 'accounts'],
  'payment.void': ['owner'],
  'expense.add': ['owner', 'manager', 'accounts'],
  'expense.void': ['owner'],
  'account.opening': ['owner'],
  'account.transfer': ['owner', 'accounts'],
  'sale.return': ['owner', 'manager'],
  'purchase.return': ['owner', 'manager'],
  'stock.defect': ['owner', 'manager'],
  'repair.add': ['owner', 'manager', 'repairer'],
  'repair.update': ['owner', 'manager', 'repairer'],
  'repair.deliver': ['owner', 'manager', 'accounts'],
  'repair.comeback': ['owner', 'manager', 'accounts'],
};

// ---------- PIN hashing & tokens ----------
function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return salt + ':' + h;
}
function checkPin(pin, stored) {
  const [salt, h] = String(stored || '').split(':');
  if (!salt || !h) return false;
  const t = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(t), Buffer.from(h));
}
function sign(payload) {
  const b = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const s = crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
  return b + '.' + s;
}
function verify(token) {
  if (!token) return null;
  const [b, s] = token.split('.');
  if (!b || !s) return null;
  const t = crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
  if (t.length !== s.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(s))) return null;
  try {
    const p = JSON.parse(Buffer.from(b, 'base64url').toString());
    if (p.exp && Date.now() > p.exp) return null;
    return p;
  } catch { return null; }
}

// ---------- Storage ----------
function makePgStore(url) {
  const { Pool } = require('pg');
  const clean = url.replace(/[?&](sslmode|channel_binding)=[^&]*/g, '').replace(/\?&/, '?').replace(/\?$/, '');
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || /sslmode=disable/.test(url);
  const pool = new Pool({ connectionString: clean, ssl: local ? false : { rejectUnauthorized: false }, max: 5 });
  return {
    kind: 'postgres',
    async init() {
      await pool.query(`create table if not exists users(
        id text primary key, username text unique not null, name text, role text not null,
        pin_hash text not null, active boolean not null default true, created_at timestamptz default now())`);
      await pool.query(`create table if not exists events(
        seq bigserial primary key, id text unique not null, type text not null, data jsonb not null,
        user_id text, user_name text, device_ts bigint, created_at timestamptz default now())`);
    },
    async users() { return (await pool.query('select * from users order by created_at')).rows; },
    async addUser(u) {
      await pool.query('insert into users(id,username,name,role,pin_hash,active) values($1,$2,$3,$4,$5,true)',
        [u.id, u.username, u.name, u.role, u.pin_hash]);
    },
    async updateUser(id, f) {
      const cur = (await pool.query('select * from users where id=$1', [id])).rows[0];
      if (!cur) return;
      const n = { ...cur, ...f };
      await pool.query('update users set name=$2, role=$3, pin_hash=$4, active=$5 where id=$1',
        [id, n.name, n.role, n.pin_hash, n.active]);
    },
    async insert(ev) {
      const r = await pool.query(
        `insert into events(id,type,data,user_id,user_name,device_ts) values($1,$2,$3,$4,$5,$6)
         on conflict (id) do nothing returning seq`,
        [ev.id, ev.type, ev.data, ev.user_id, ev.user_name, ev.ts || null]);
      return r.rowCount > 0;
    },
    async after(seq, limit) {
      const r = await pool.query(
        'select seq,id,type,data,user_id,user_name,device_ts as ts,created_at from events where seq>$1 order by seq limit $2',
        [seq, limit]);
      return r.rows.map(x => ({ ...x, seq: Number(x.seq), ts: x.ts ? Number(x.ts) : null }));
    },
    async count() { return Number((await pool.query('select count(*) c from events')).rows[0].c); },
  };
}

function makeFileStore(file) {
  let mem = { users: [], events: [], seq: 0 };
  const save = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(mem)); fs.renameSync(file + '.tmp', file); };
  return {
    kind: 'file',
    async init() { if (fs.existsSync(file)) mem = JSON.parse(fs.readFileSync(file, 'utf8')); },
    async users() { return mem.users; },
    async addUser(u) { mem.users.push({ ...u, active: true, created_at: new Date().toISOString() }); save(); },
    async updateUser(id, f) { const u = mem.users.find(x => x.id === id); if (u) { Object.assign(u, f); save(); } },
    async insert(ev) {
      if (mem.events.some(e => e.id === ev.id)) return false;
      mem.seq++;
      mem.events.push({ seq: mem.seq, id: ev.id, type: ev.type, data: ev.data, user_id: ev.user_id, user_name: ev.user_name, ts: ev.ts || null, created_at: new Date().toISOString() });
      save(); return true;
    },
    async after(seq, limit) { return mem.events.filter(e => e.seq > seq).slice(0, limit); },
    async count() { return mem.events.length; },
  };
}

const store = process.env.DATABASE_URL ? makePgStore(process.env.DATABASE_URL) : makeFileStore(path.join(__dirname, 'data', 'store.json'));

let userCache = [];
async function refreshUsers() { userCache = await store.users(); }
const publicUser = u => ({ id: u.id, username: u.username, name: u.name, role: u.role, active: u.active });

// ---------- App ----------
const app = express();
app.use(express.json({ limit: '5mb' }));

/* ---------- PokitBio usage tracking (reports wake-ups, awake time and app opens to PokitBio Engine) ---------- */
const PB = (e, p = '') => fetch('https://pokitbio-leaddesk.onrender.com/beacon?k=e864638caa071184df4e4102&e=' + e
  + '&app=' + encodeURIComponent(process.env.RENDER_SERVICE_NAME || 'mobile-shop-app')
  + '&u=' + encodeURIComponent(process.env.RENDER_EXTERNAL_URL || '')
  + '&p=' + encodeURIComponent(p), { method: 'POST' }).catch(() => {});
PB('start'); // no 5-min 'alive' beacon: it kept Lead Desk awake on Render's free plan
app.use((req, res, next) => {
  if (req.method === 'GET' && (req.get('accept') || '').includes('text/html')
    && !req.path.split('/').pop().includes('.') && !/PokitBio-Monitor|Render|bot|crawl|spider/i.test(req.get('user-agent') || '')) PB('view', req.path);
  next();
});


function auth(req, res, next) {
  const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
  const p = verify(tok);
  if (!p) return res.status(401).json({ error: 'Please log in again' });
  const u = userCache.find(x => x.id === p.uid);
  if (!u || !u.active) return res.status(401).json({ error: 'Account disabled' });
  req.user = u; next();
}
const ownerOnly = (req, res, next) => req.user.role === 'owner' ? next() : res.status(403).json({ error: 'Owner only' });

app.get('/health', async (req, res) => res.json({ ok: true, app: APP_NAME, store: store.kind }));
app.get('/api/config', (req, res) => res.json({ app: APP_NAME, shop: SHOP_NAME }));

app.post('/api/login', async (req, res) => {
  const { username, pin } = req.body || {};
  const u = userCache.find(x => x.username.toLowerCase() === String(username || '').trim().toLowerCase());
  if (!u || !u.active || !checkPin(pin, u.pin_hash)) return res.status(401).json({ error: 'Wrong username or PIN' });
  const token = sign({ uid: u.id, exp: Date.now() + 1000 * 60 * 60 * 24 * 90 });
  res.json({ token, user: publicUser(u) });
});

app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

app.post('/api/me/pin', auth, async (req, res) => {
  const { oldPin, newPin } = req.body || {};
  if (!checkPin(oldPin, req.user.pin_hash)) return res.status(400).json({ error: 'Old PIN is wrong' });
  if (!/^\d{4,8}$/.test(String(newPin || ''))) return res.status(400).json({ error: 'PIN must be 4–8 digits' });
  await store.updateUser(req.user.id, { pin_hash: hashPin(newPin) });
  await refreshUsers(); res.json({ ok: true });
});

// Staff list is visible to everyone (needed for assigning repairs); management is owner-only.
app.get('/api/users', auth, (req, res) => res.json({ users: userCache.map(publicUser) }));

app.post('/api/users', auth, ownerOnly, async (req, res) => {
  const { username, name, role, pin } = req.body || {};
  const un = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,20}$/.test(un)) return res.status(400).json({ error: 'Username: 3–20 letters/numbers, no spaces' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role' });
  if (!/^\d{4,8}$/.test(String(pin || ''))) return res.status(400).json({ error: 'PIN must be 4–8 digits' });
  if (userCache.some(u => u.username.toLowerCase() === un)) return res.status(400).json({ error: 'Username already exists' });
  await store.addUser({ id: crypto.randomUUID(), username: un, name: String(name || un).slice(0, 60), role, pin_hash: hashPin(pin) });
  await refreshUsers(); res.json({ ok: true, users: userCache.map(publicUser) });
});

// One tap: add ready-made staff logins (skips any username that already exists)
app.post('/api/users/demo', auth, ownerOnly, async (req, res) => {
  const list = [['manager', 'Manager', 'manager', '2222'], ['accounts', 'Accounts', 'accounts', '3333'], ['repair1', 'Repairer 1', 'repairer', '4444'], ['repair2', 'Repairer 2', 'repairer', '5555']];
  const added = [];
  for (const [username, name, role, pin] of list) {
    if (userCache.some(u => u.username.toLowerCase() === username)) continue;
    await store.addUser({ id: crypto.randomUUID(), username, name, role, pin_hash: hashPin(pin) });
    added.push({ username, name, role, pin });
  }
  await refreshUsers(); res.json({ ok: true, added, users: userCache.map(publicUser) });
});

app.patch('/api/users/:id', auth, ownerOnly, async (req, res) => {
  const u = userCache.find(x => x.id === req.params.id);
  if (!u) return res.status(404).json({ error: 'Not found' });
  const f = {};
  const { name, role, pin, active } = req.body || {};
  if (name !== undefined) f.name = String(name).slice(0, 60);
  if (role !== undefined) { if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role' }); f.role = role; }
  if (pin) { if (!/^\d{4,8}$/.test(String(pin))) return res.status(400).json({ error: 'PIN must be 4–8 digits' }); f.pin_hash = hashPin(pin); }
  if (active !== undefined) f.active = !!active;
  if (u.id === req.user.id && (f.active === false || (f.role && f.role !== 'owner'))) return res.status(400).json({ error: 'You cannot disable or demote yourself' });
  await store.updateUser(u.id, f);
  await refreshUsers(); res.json({ ok: true, users: userCache.map(publicUser) });
});

app.get('/api/events', auth, async (req, res) => {
  const after = Math.max(0, parseInt(req.query.after || '0', 10) || 0);
  const rows = await store.after(after, 3000);
  res.json({ events: rows, more: rows.length === 3000 });
});

app.post('/api/events', auth, async (req, res) => {
  const list = Array.isArray(req.body && req.body.events) ? req.body.events.slice(0, 500) : [];
  const accepted = [], rejected = [];
  for (const ev of list) {
    if (!ev || typeof ev.id !== 'string' || ev.id.length > 64 || typeof ev.type !== 'string' || typeof ev.data !== 'object') { rejected.push({ id: ev && ev.id, reason: 'bad record' }); continue; }
    const allowed = PERMS[ev.type];
    if (!allowed) { rejected.push({ id: ev.id, reason: 'unknown type' }); continue; }
    if (!allowed.includes(req.user.role)) { rejected.push({ id: ev.id, reason: 'not allowed for ' + req.user.role }); continue; }
    try {
      await store.insert({ id: ev.id, type: ev.type, data: ev.data, user_id: req.user.id, user_name: req.user.name, ts: Number(ev.ts) || Date.now() });
      accepted.push(ev.id);
    } catch (e) { console.error(e); rejected.push({ id: ev.id, reason: 'save error' }); }
  }
  res.json({ accepted, rejected });
});

app.get('/api/stats', auth, async (req, res) => res.json({ events: await store.count() }));

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], setHeaders: (res, p) => { if (p.endsWith('sw.js') || p.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); } }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

(async () => {
  await store.init();
  await refreshUsers();
  // one-time rename of the old owner label
  for (const u of userCache) if (u.name === 'Ateeq (Owner)') await store.updateUser(u.id, { name: 'Owner' });
  await refreshUsers();
  if (!userCache.length) {
    await store.addUser({ id: crypto.randomUUID(), username: 'owner', name: 'Owner', role: 'owner', pin_hash: hashPin(process.env.OWNER_PIN || '1234') });
    if (process.env.SUPPORT_PIN) await store.addUser({ id: crypto.randomUUID(), username: 'pokitbio', name: 'PokitBio Support', role: 'owner', pin_hash: hashPin(process.env.SUPPORT_PIN) });
    await refreshUsers();
    console.log('Created first login: owner / ' + (process.env.OWNER_PIN ? '(OWNER_PIN)' : '1234'));
  }
  app.listen(PORT, () => console.log(`${APP_NAME}${SHOP_NAME ? ' — ' + SHOP_NAME : ''} running on port ${PORT} using ${store.kind}`));
})().catch(e => { console.error('Startup failed:', e); process.exit(1); });
