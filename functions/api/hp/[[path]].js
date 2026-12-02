// Cloudflare Pages Function: House Points API (/api/hp/...)
// Needs a D1 database bound to this Pages project with the variable name DB.
// Tables are created automatically on first use. First admin login: "IT Admin", PIN 0000 (change it straight away).

const HOUSES = ['emerald', 'sapphire', 'ruby', 'diamond'];
const AMOUNTS = [1, 2, 3, 5, 10, 20];
const DEFAULT_CLASSES = ['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5', 'Year 6'];
const TOKEN_DAYS = 30;
const MAX_FAILS = 5, LOCK_MS = 5 * 60 * 1000;
const enc = new TextEncoder();

const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (m, s = 400) => json({ error: m }, s);
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const uid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}

let SECRET = null;
const pinHash = (id, pin) => sha(`${SECRET}:${id}:${pin}`);

async function setting(db, k) { const r = await db.prepare('SELECT v FROM hp_settings WHERE k=?').bind(k).first(); return r ? r.v : null; }

async function init(db) {
  if (SECRET) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS hp_teachers(id TEXT PRIMARY KEY, name TEXT NOT NULL, pin_hash TEXT NOT NULL, admin INTEGER DEFAULT 0, active INTEGER DEFAULT 1, fails INTEGER DEFAULT 0, locked_until INTEGER DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS hp_classes(name TEXT PRIMARY KEY, pos INTEGER DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS hp_entries(id TEXT PRIMARY KEY, t INTEGER NOT NULL, by_id TEXT, by_name TEXT, cls TEXT, h TEXT, p INTEGER, r TEXT)'),
    db.prepare('CREATE INDEX IF NOT EXISTS hp_entries_t ON hp_entries(t)'),
    db.prepare('CREATE TABLE IF NOT EXISTS hp_settings(k TEXT PRIMARY KEY, v TEXT)'),
    db.prepare("CREATE TABLE IF NOT EXISTS hp_students(id TEXT PRIMARY KEY, name TEXT NOT NULL, cls TEXT NOT NULL, h TEXT DEFAULT '', active INTEGER DEFAULT 1)"),
    db.prepare('CREATE INDEX IF NOT EXISTS hp_students_cls ON hp_students(cls)'),
    db.prepare('CREATE TABLE IF NOT EXISTS hp_att(date TEXT NOT NULL, session TEXT NOT NULL, student_id TEXT NOT NULL, student_name TEXT, cls TEXT, status TEXT NOT NULL, by_id TEXT, by_name TEXT, t INTEGER, PRIMARY KEY(date, session, student_id))'),
    db.prepare('CREATE INDEX IF NOT EXISTS hp_att_st ON hp_att(student_id, date)'),
    db.prepare('CREATE TABLE IF NOT EXISTS hp_reg(date TEXT NOT NULL, session TEXT NOT NULL, cls TEXT NOT NULL, by_id TEXT, by_name TEXT, first_t INTEGER, t INTEGER, PRIMARY KEY(date, session, cls))'),
  ]);
  const tcols = (await db.prepare('PRAGMA table_info(hp_teachers)').all()).results.map(c => c.name);
  if (!tcols.includes('office')) await db.prepare('ALTER TABLE hp_teachers ADD COLUMN office INTEGER DEFAULT 0').run().catch(() => {});
  const cols = (await db.prepare('PRAGMA table_info(hp_entries)').all()).results.map(c => c.name);
  if (!cols.includes('student_id')) {
    await db.batch([
      db.prepare('ALTER TABLE hp_entries ADD COLUMN student_id TEXT'),
      db.prepare('ALTER TABLE hp_entries ADD COLUMN student_name TEXT'),
    ]).catch(() => {});
    await db.prepare('CREATE INDEX IF NOT EXISTS hp_entries_st ON hp_entries(student_id)').run().catch(() => {});
  }
  await db.prepare("INSERT OR IGNORE INTO hp_settings(k,v) VALUES('secret',?)").bind(b64u(crypto.getRandomValues(new Uint8Array(32)))).run();
  SECRET = await setting(db, 'secret');
  const seeded = await setting(db, 'seeded');
  if (!seeded) {
    const now = Date.now();
    await db.batch([
      db.prepare("INSERT OR IGNORE INTO hp_settings(k,v) VALUES('seeded','1')"),
      db.prepare("INSERT OR IGNORE INTO hp_settings(k,v) VALUES('termStart',?)").bind(String(now)),
      db.prepare('INSERT OR IGNORE INTO hp_teachers(id,name,pin_hash,admin) VALUES(?,?,?,1)').bind('admin', 'IT Admin', await pinHash('admin', '0000')),
      ...DEFAULT_CLASSES.map((c, i) => db.prepare('INSERT OR IGNORE INTO hp_classes(name,pos) VALUES(?,?)').bind(c, i)),
    ]);
  }
}

async function whoIs(db, req) {
  const m = (req.headers.get('authorization') || '').match(/^Bearer (.+)$/);
  if (!m) return null;
  const [id, exp, sig] = m[1].split('.');
  if (!id || !exp || !sig || +exp < Date.now()) return null;
  if (sig !== await hmac(SECRET, `${id}.${exp}`)) return null;
  return db.prepare('SELECT id,name,admin,office FROM hp_teachers WHERE id=? AND active=1').bind(id).first();
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const classes = async db => (await db.prepare('SELECT name FROM hp_classes').all()).results.map(r => r.name).sort(collator.compare);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Pick the house with the fewest students in `counts`, breaking ties at random.
function balancedHouse(counts) {
  const min = Math.min(...HOUSES.map(h => counts[h]));
  const h = shuffle(HOUSES.filter(x => counts[x] === min))[0];
  counts[h]++;
  return h;
}
async function classCounts(db, cls) {
  const counts = Object.fromEntries(HOUSES.map(h => [h, 0]));
  const rows = (await db.prepare("SELECT h, COUNT(*) AS n FROM hp_students WHERE cls=? AND active=1 AND h<>'' GROUP BY h").bind(cls).all()).results;
  rows.forEach(r => { if (r.h in counts) counts[r.h] = r.n; });
  return counts;
}
const termStart = async db => +(await setting(db, 'termStart')) || 0;

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return fail('setup', 503);
  try { await init(db); } catch (e) { return fail('Database error: ' + e.message, 500); }

  const url = new URL(request.url);
  const parts = [].concat(params.path || []);
  const route = parts[0] || '';
  const method = request.method;
  const body = method === 'POST' || method === 'PATCH' ? await request.json().catch(() => ({})) : {};
  const now = Date.now();

  // ---------- public ----------
  if (route === 'public' && method === 'GET') {
    const teachers = (await db.prepare('SELECT id,name FROM hp_teachers WHERE active=1 ORDER BY name').all()).results;
    return json({ classes: await classes(db), teachers, termStart: await termStart(db) });
  }

  if (route === 'board' && method === 'GET') {
    const ts = await termStart(db);
    const s = url.searchParams.get('since');
    const since = s === 'term' ? ts : Math.max(0, +s || 0);
    const rows = (await db.prepare('SELECT cls, h, SUM(p) AS pts, COUNT(*) AS n FROM hp_entries WHERE t >= ? GROUP BY cls, h').bind(since).all()).results;
    return json({ rows, classes: await classes(db), termStart: ts, since });
  }

  if (route === 'login' && method === 'POST') {
    const t = await db.prepare('SELECT * FROM hp_teachers WHERE id=? AND active=1').bind(clean(body.id, 40)).first();
    if (!t) return fail('Choose your name from the list');
    if (t.locked_until > now) return fail(`Too many wrong PINs. Try again in ${Math.ceil((t.locked_until - now) / 60000)} min`, 429);
    if (await pinHash(t.id, String(body.pin || '')) !== t.pin_hash) {
      const fails = t.fails + 1;
      await db.prepare('UPDATE hp_teachers SET fails=?, locked_until=? WHERE id=?')
        .bind(fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? now + LOCK_MS : 0, t.id).run();
      return fail(fails >= MAX_FAILS ? 'Too many wrong PINs. Locked for 5 minutes' : 'Wrong PIN, try again', 401);
    }
    await db.prepare('UPDATE hp_teachers SET fails=0, locked_until=0 WHERE id=?').bind(t.id).run();
    const exp = now + TOKEN_DAYS * 864e5;
    const token = `${t.id}.${exp}.${await hmac(SECRET, `${t.id}.${exp}`)}`;
    return json({ token, me: { id: t.id, name: t.name, admin: !!t.admin, office: !!t.office } });
  }

  // ---------- signed-in teachers ----------
  const me = await whoIs(db, request);
  if (!me) return fail('Please sign in again', 401);

  if (route === 'me' && method === 'GET') return json({ me: { id: me.id, name: me.name, admin: !!me.admin, office: !!me.office } });

  if (route === 'give' && method === 'POST') {
    const cls = clean(body.cls, 30), p = +body.p, r = clean(body.r, 40);
    if (!AMOUNTS.includes(p)) return fail('Unknown amount');
    if (!(await classes(db)).includes(cls)) return fail('Unknown class');
    const ids = [].concat(body.students || []).map(String).slice(0, 60);
    let list;
    if (ids.length) {
      const sts = (await db.prepare(`SELECT id,name,h FROM hp_students WHERE active=1 AND id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results;
      const ok = sts.filter(x => HOUSES.includes(x.h));
      if (!ok.length) return fail('These students have no house yet. Ask the IT admin to give them one.');
      list = ok.map(x => ({ id: uid(), t: now, by_id: me.id, by_name: me.name, cls, h: x.h, p, r, student_id: x.id, student_name: x.name }));
    } else {
      const h = String(body.h);
      if (!HOUSES.includes(h)) return fail('Unknown house');
      list = [{ id: uid(), t: now, by_id: me.id, by_name: me.name, cls, h, p, r, student_id: null, student_name: null }];
    }
    await db.batch(list.map(e => db.prepare('INSERT INTO hp_entries(id,t,by_id,by_name,cls,h,p,r,student_id,student_name) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .bind(e.id, e.t, e.by_id, e.by_name, e.cls, e.h, e.p, e.r, e.student_id, e.student_name)));
    return json({ entries: list, entry: list[0] });
  }

  if (route === 'mine' && method === 'GET') {
    const entries = (await db.prepare('SELECT * FROM hp_entries WHERE by_id=? ORDER BY t DESC LIMIT 10').bind(me.id).all()).results;
    return json({ entries });
  }

  if (route === 'entry' && method === 'DELETE' && parts[1]) {
    const e = await db.prepare('SELECT by_id FROM hp_entries WHERE id=?').bind(parts[1]).first();
    if (!e) return json({ ok: true });
    if (e.by_id !== me.id && !me.admin) return fail('You can only remove your own points', 403);
    await db.prepare('DELETE FROM hp_entries WHERE id=?').bind(parts[1]).run();
    return json({ ok: true });
  }

  if (route === 'students' && method === 'GET') {
    const cls = url.searchParams.get('cls') || '';
    if (!cls && !me.admin) return fail('Choose a class');
    const q = cls ? db.prepare('SELECT id,name,cls,h FROM hp_students WHERE active=1 AND cls=?').bind(cls)
                  : db.prepare('SELECT id,name,cls,h FROM hp_students WHERE active=1');
    const students = (await q.all()).results.sort((a, b) => collator.compare(a.cls, b.cls) || collator.compare(a.name, b.name));
    return json({ students });
  }

  if (route === 'att') return attendance(db, me, parts, method, url, body, now);

  // ---------- admins ----------
  if (!me.admin) return fail('Admins only', 403);

  if (route === 'students' && method === 'POST') {
    const cls = clean(body.cls, 30);
    if (!(await classes(db)).includes(cls)) return fail('Unknown class');
    const names = [].concat(body.names || []).map(n => clean(n, 60)).filter(Boolean).slice(0, 200);
    if (!names.length) return fail('Enter at least one name');
    const mode = String(body.h || '');
    if (mode && mode !== 'random' && !HOUSES.includes(mode)) return fail('Unknown house');
    const counts = await classCounts(db, cls);
    const list = mode === 'random' ? shuffle([...names]) : names;
    await db.batch(list.map(n => db.prepare('INSERT INTO hp_students(id,name,cls,h) VALUES(?,?,?,?)')
      .bind(uid(), n, cls, mode === 'random' ? balancedHouse(counts) : mode)));
    return json({ ok: true, added: names.length });
  }

  if (route === 'student' && parts[1] && method === 'PATCH') {
    const st = await db.prepare('SELECT * FROM hp_students WHERE id=? AND active=1').bind(parts[1]).first();
    if (!st) return fail('Student not found', 404);
    const h = 'h' in body ? String(body.h || '') : st.h;
    if (h && !HOUSES.includes(h)) return fail('Unknown house');
    const cls = 'cls' in body ? clean(body.cls, 30) : st.cls;
    if (cls !== st.cls && !(await classes(db)).includes(cls)) return fail('Unknown class');
    const name = 'name' in body ? clean(body.name, 60) || st.name : st.name;
    await db.prepare('UPDATE hp_students SET h=?, cls=?, name=? WHERE id=?').bind(h, cls, name, st.id).run();
    return json({ ok: true });
  }

  if (route === 'student' && parts[1] && method === 'DELETE') {
    await db.prepare('UPDATE hp_students SET active=0 WHERE id=?').bind(parts[1]).run();
    return json({ ok: true });
  }

  if (route === 'import' && method === 'POST') {
    const lc = x => x.toLowerCase();
    const have = new Set(await classes(db));
    const stIn = [].concat(body.students || []).slice(0, 3000)
      .map(x => ({ name: clean(x.name, 60), cls: clean(x.cls, 30), h: HOUSES.includes(x.h) ? x.h : '' }))
      .filter(x => x.name && x.cls);
    const clsIn = [...new Set([...[].concat(body.classes || []), ...stIn.map(x => x.cls)].map(c => clean(c, 30)).filter(Boolean))].slice(0, 300);
    const newCls = clsIn.filter(c => !have.has(c));
    const stmts = newCls.map(c => db.prepare('INSERT OR IGNORE INTO hp_classes(name,pos) VALUES(?,0)').bind(c));

    // teachers: skip names that already exist; make a PIN when none (or a bad one) was given
    const tNames = new Set((await db.prepare('SELECT name FROM hp_teachers WHERE active=1').all()).results.map(r => lc(r.name)));
    const madePins = [], tSkipped = [];
    let tAdded = 0;
    for (const t of [].concat(body.teachers || []).slice(0, 300)) {
      const name = clean(t.name, 40);
      if (!name) continue;
      if (tNames.has(lc(name))) { tSkipped.push(name); continue; }
      tNames.add(lc(name));
      let pin = String(t.pin || '');
      if (!/^\d{4}$/.test(pin)) { do pin = String(Math.floor(Math.random() * 10000)).padStart(4, '0'); while (pin === '0000'); madePins.push({ name, pin }); }
      const id = uid();
      stmts.push(db.prepare('INSERT INTO hp_teachers(id,name,pin_hash,admin,office) VALUES(?,?,?,?,?)').bind(id, name, await pinHash(id, pin), t.admin ? 1 : 0, !t.admin && t.office ? 1 : 0));
      tAdded++;
    }

    // students: skip the same name already in the same class; blank house -> balanced random if asked
    const ex = (await db.prepare('SELECT name,cls,h FROM hp_students WHERE active=1').all()).results;
    const seen = new Set(ex.map(r => lc(r.name) + '|' + r.cls));
    const counts = {};
    const cc = c => counts[c] || (counts[c] = Object.fromEntries(HOUSES.map(h => [h, 0])));
    ex.forEach(r => { if (r.h) cc(r.cls)[r.h]++; });
    const fresh = [];
    let sSkipped = 0;
    for (const x of stIn) { const k = lc(x.name) + '|' + x.cls; if (seen.has(k)) { sSkipped++; continue; } seen.add(k); fresh.push(x); }
    fresh.forEach(x => { if (x.h) cc(x.cls)[x.h]++; });
    shuffle(fresh.filter(x => !x.h)).forEach(x => { if (body.random) x.h = balancedHouse(cc(x.cls)); });
    fresh.forEach(x => stmts.push(db.prepare('INSERT INTO hp_students(id,name,cls,h) VALUES(?,?,?,?)').bind(uid(), x.name, x.cls, x.h)));

    for (let i = 0; i < stmts.length; i += 90) await db.batch(stmts.slice(i, i + 90));
    return json({ classesAdded: newCls.length, teachersAdded: tAdded, teachersSkipped: tSkipped, madePins,
      studentsAdded: fresh.length, studentsSkipped: sSkipped, unassigned: fresh.filter(x => !x.h).length });
  }

  if (route === 'report' && method === 'GET') {
    const ts = await termStart(db);
    const s = url.searchParams.get('since');
    const since = s === 'term' ? ts : Math.max(0, +s || 0);
    const sts = (await db.prepare('SELECT id,name,cls,h FROM hp_students WHERE active=1').all()).results;
    const agg = (await db.prepare('SELECT student_id AS id, MAX(student_name) AS name, MAX(cls) AS cls, SUM(p) AS pts, COUNT(*) AS n, MAX(t) AS last FROM hp_entries WHERE t >= ? AND student_id IS NOT NULL GROUP BY student_id').bind(since).all()).results;
    const why = (await db.prepare("SELECT student_id AS id, r, COUNT(*) AS n FROM hp_entries WHERE t >= ? AND student_id IS NOT NULL AND r <> '' GROUP BY student_id, r").bind(since).all()).results;
    const byH = (await db.prepare('SELECT student_id AS id, h, SUM(p) AS pts FROM hp_entries WHERE t >= ? AND student_id IS NOT NULL GROUP BY student_id, h').bind(since).all()).results;
    const top = {}; why.forEach(w => { if (!top[w.id] || w.n > top[w.id].n) top[w.id] = w; });
    const forH = {}; byH.forEach(x => { (forH[x.id] = forH[x.id] || {})[x.h] = x.pts; });
    const map = new Map(sts.map(x => [x.id, { ...x, pts: 0, n: 0, last: null, active: true }]));
    agg.forEach(a => {
      const row = map.get(a.id) || { id: a.id, name: a.name, cls: a.cls, h: '', active: false };
      map.set(a.id, Object.assign(row, { pts: a.pts, n: a.n, last: a.last }));
    });
    const students = [...map.values()].map(x => ({ ...x, top: top[x.id] ? top[x.id].r : '', forHouses: forH[x.id] || {} }));
    const unnamed = (await db.prepare('SELECT SUM(p) AS pts, COUNT(*) AS n FROM hp_entries WHERE t >= ? AND student_id IS NULL').bind(since).first());
    return json({ students, unnamed: { pts: unnamed.pts || 0, n: unnamed.n || 0 }, classes: await classes(db), termStart: ts });
  }

  if (route === 'randomise' && method === 'POST') {
    const cls = clean(body.cls, 30), all = !!body.all;
    const rows = (await db.prepare('SELECT id,h FROM hp_students WHERE cls=? AND active=1').bind(cls).all()).results;
    const todo = shuffle(rows.filter(r => all || !r.h));
    if (!todo.length) return json({ ok: true, changed: 0 });
    const counts = all ? Object.fromEntries(HOUSES.map(h => [h, 0])) : await classCounts(db, cls);
    await db.batch(todo.map(r => db.prepare('UPDATE hp_students SET h=? WHERE id=?').bind(balancedHouse(counts), r.id)));
    return json({ ok: true, changed: todo.length });
  }

  if (route === 'admin' && method === 'GET') {
    const rows = (await db.prepare('SELECT id,name,admin,office,pin_hash FROM hp_teachers WHERE active=1 ORDER BY name').all()).results;
    const teachers = await Promise.all(rows.map(async t => ({ id: t.id, name: t.name, admin: !!t.admin, office: !!t.office, defaultPin: t.pin_hash === await pinHash(t.id, '0000') })));
    return json({ teachers, classes: await classes(db), termStart: await termStart(db) });
  }

  if (route === 'teacher' && method === 'POST') {
    const name = clean(body.name, 40), pin = String(body.pin || '');
    if (!name || !/^\d{4}$/.test(pin)) return fail('Enter a name and a 4-digit PIN');
    const id = uid();
    await db.prepare('INSERT INTO hp_teachers(id,name,pin_hash,admin) VALUES(?,?,?,0)').bind(id, name, await pinHash(id, pin)).run();
    return json({ ok: true });
  }

  if (route === 'teacher' && parts[1] && method === 'PATCH') {
    const id = parts[1];
    if ('admin' in body || 'role' in body) {
      if (id === me.id) return fail('You cannot change your own role');
      const role = 'role' in body ? String(body.role) : (body.admin ? 'admin' : 'teacher');
      if (!['teacher', 'office', 'admin'].includes(role)) return fail('Unknown role');
      await db.prepare('UPDATE hp_teachers SET admin=?, office=? WHERE id=?').bind(role === 'admin' ? 1 : 0, role === 'office' ? 1 : 0, id).run();
    }
    if ('pin' in body) {
      if (!/^\d{4}$/.test(String(body.pin))) return fail('PIN must be 4 digits');
      await db.prepare('UPDATE hp_teachers SET pin_hash=?, fails=0, locked_until=0 WHERE id=?').bind(await pinHash(id, String(body.pin)), id).run();
    }
    return json({ ok: true });
  }

  if (route === 'teacher' && parts[1] && method === 'DELETE') {
    if (parts[1] === me.id) return fail('You cannot remove yourself');
    await db.prepare('UPDATE hp_teachers SET active=0 WHERE id=?').bind(parts[1]).run();
    return json({ ok: true });
  }

  if (route === 'class' && method === 'POST') {
    const names = [].concat(body.names || body.name || []).map(n => clean(n, 30)).filter(Boolean).slice(0, 50);
    if (!names.length) return fail('Enter a class name');
    await db.batch(names.map(n => db.prepare('INSERT OR IGNORE INTO hp_classes(name,pos) VALUES(?,0)').bind(n)));
    return json({ ok: true });
  }

  if (route === 'class' && parts[1] && method === 'DELETE') {
    const n = (await db.prepare('SELECT COUNT(*) AS n FROM hp_students WHERE cls=? AND active=1').bind(decodeURIComponent(parts[1])).first()).n;
    if (n) return fail(`This class still has ${n} student${n > 1 ? 's' : ''}. Move or remove them first.`);
    await db.prepare('DELETE FROM hp_classes WHERE name=?').bind(decodeURIComponent(parts[1])).run();
    return json({ ok: true });
  }

  if (route === 'log' && method === 'GET') {
    const cls = url.searchParams.get('cls') || '';
    const q = cls ? db.prepare('SELECT * FROM hp_entries WHERE cls=? ORDER BY t DESC LIMIT 100').bind(cls)
                  : db.prepare('SELECT * FROM hp_entries ORDER BY t DESC LIMIT 100');
    return json({ entries: (await q.all()).results });
  }

  if (route === 'export' && method === 'GET') {
    return json({ entries: (await db.prepare('SELECT * FROM hp_entries ORDER BY t').all()).results });
  }

  if (route === 'term' && method === 'POST') {
    await db.prepare("INSERT OR REPLACE INTO hp_settings(k,v) VALUES('termStart',?)").bind(String(now)).run();
    return json({ ok: true });
  }

  return fail('Not found', 404);
}

// ---------------- Attendance ----------------
const TZ = 'Asia/Famagusta';
const SESS = ['am', 'pm'];
const STATUSES = ['P', 'A', 'L'];
const okDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
function localParts(ms = Date.now()) {
  let f;
  try { f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
  catch (e) { f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Nicosia', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
async function attDeadlines(db) {
  return { am: (await setting(db, 'att_am')) || '09:00', pm: (await setting(db, 'att_pm')) || '13:00' };
}
async function runBatches(db, stmts) { for (let i = 0; i < stmts.length; i += 90) await db.batch(stmts.slice(i, i + 90)); }

async function attendance(db, me, parts, method, url, body, now) {
  const sub = parts[1] || '';
  const isOffice = !!(me.admin || me.office);
  const L = localParts(now), dl = await attDeadlines(db);
  const info = { today: L.date, now: L.time, session: L.time < '12:00' ? 'am' : 'pm', deadlines: dl };
  const qp = k => url.searchParams.get(k) || '';
  const regLate = (reg, date, session) => { const f = localParts(reg.first_t); return f.date > date || (f.date === date && f.time > dl[session]); };

  if (sub === 'register' && method === 'GET') {
    const cls = qp('cls'), date = okDate(qp('date')) ? qp('date') : L.date;
    const session = SESS.includes(qp('session')) ? qp('session') : info.session;
    if (date !== L.date && !isOffice) return fail('Only the office can open registers for other days', 403);
    const sent = (await db.prepare('SELECT cls FROM hp_reg WHERE date=? AND session=?').bind(date, session).all()).results.map(r => r.cls);
    const counts = {};
    (await db.prepare('SELECT cls, COUNT(*) AS n FROM hp_students WHERE active=1 GROUP BY cls').all()).results.forEach(r => { counts[r.cls] = r.n; });
    info.sent = sent; info.counts = counts;
    if (!cls) return json({ ...info, date, session, students: [], marks: {}, reg: null });
    const students = (await db.prepare('SELECT id,name,h FROM hp_students WHERE active=1 AND cls=?').bind(cls).all()).results.sort((a, b) => collator.compare(a.name, b.name));
    const marks = {};
    (await db.prepare('SELECT student_id,status FROM hp_att WHERE date=? AND session=? AND cls=?').bind(date, session, cls).all()).results.forEach(r => { marks[r.student_id] = r.status; });
    const reg = await db.prepare('SELECT by_name,first_t,t FROM hp_reg WHERE date=? AND session=? AND cls=?').bind(date, session, cls).first();
    return json({ ...info, date, session, cls, students, marks,
      reg: reg && { by: reg.by_name, first: localParts(reg.first_t).time, last: localParts(reg.t).time, late: regLate(reg, date, session) } });
  }

  if (sub === 'register' && method === 'POST') {
    const cls = clean(body.cls, 30), session = String(body.session), date = okDate(body.date) ? body.date : L.date;
    if (!SESS.includes(session)) return fail('Choose morning or afternoon');
    if (date !== L.date && !isOffice) return fail('Only the office can change registers for other days', 403);
    if (date > L.date) return fail("You can't take a register for a future day");
    if (!(await classes(db)).includes(cls)) return fail('Unknown class');
    const students = (await db.prepare('SELECT id,name FROM hp_students WHERE active=1 AND cls=?').bind(cls).all()).results;
    if (!students.length) return fail('This class has no students yet');
    const marks = body.marks || {};
    const stmts = students.map(x => db.prepare('INSERT OR REPLACE INTO hp_att(date,session,student_id,student_name,cls,status,by_id,by_name,t) VALUES(?,?,?,?,?,?,?,?,?)')
      .bind(date, session, x.id, x.name, cls, STATUSES.includes(marks[x.id]) ? marks[x.id] : 'P', me.id, me.name, now));
    stmts.push(db.prepare('INSERT INTO hp_reg(date,session,cls,by_id,by_name,first_t,t) VALUES(?,?,?,?,?,?,?) ON CONFLICT(date,session,cls) DO UPDATE SET by_id=excluded.by_id, by_name=excluded.by_name, t=excluded.t')
      .bind(date, session, cls, me.id, me.name, now, now));
    await runBatches(db, stmts);
    return json({ ok: true, late: date === L.date && L.time > dl[session], count: students.length });
  }

  if (!isOffice) return fail('Office staff only', 403);

  if (sub === 'board' && method === 'GET') {
    const date = okDate(qp('date')) ? qp('date') : L.date;
    const cnt = {};
    (await db.prepare('SELECT cls, COUNT(*) AS n FROM hp_students WHERE active=1 GROUP BY cls').all()).results.forEach(r => { cnt[r.cls] = r.n; });
    const regs = (await db.prepare('SELECT * FROM hp_reg WHERE date=?').bind(date).all()).results;
    const tally = {};
    (await db.prepare('SELECT cls, session, status, COUNT(*) AS n FROM hp_att WHERE date=? GROUP BY cls, session, status').bind(date).all()).results
      .forEach(r => { const k = r.cls + '|' + r.session; (tally[k] = tally[k] || { P: 0, A: 0, L: 0 })[r.status] = r.n; });
    const list = (await classes(db)).filter(c => cnt[c] || regs.some(r => r.cls === c)).map(c => {
      const row = { cls: c, students: cnt[c] || 0 };
      for (const ss of SESS) {
        const r = regs.find(x => x.cls === c && x.session === ss);
        row[ss] = r ? { by: r.by_name, first: localParts(r.first_t).time, late: regLate(r, date, ss), ...(tally[c + '|' + ss] || { P: 0, A: 0, L: 0 }) } : null;
      }
      return row;
    });
    const absent = (await db.prepare("SELECT student_id, student_name, cls, session, status FROM hp_att WHERE date=? AND status<>'P'").bind(date).all()).results;
    return json({ ...info, date, classes: list, absent });
  }

  if (sub === 'register' && method === 'DELETE') {
    if (!me.admin) return fail('Admins only', 403);
    const date = qp('date'), session = qp('session'), cls = qp('cls');
    if (!okDate(date) || !SESS.includes(session) || !cls) return fail('Bad request');
    await db.batch([
      db.prepare('DELETE FROM hp_att WHERE date=? AND session=? AND cls=?').bind(date, session, cls),
      db.prepare('DELETE FROM hp_reg WHERE date=? AND session=? AND cls=?').bind(date, session, cls),
    ]);
    return json({ ok: true });
  }

  if (sub === 'regs' && method === 'GET') {
    if (!me.admin) return fail('Admins only', 403);
    return json({ regs: (await db.prepare('SELECT date, session, cls, by_name FROM hp_reg ORDER BY date DESC').all()).results });
  }

  if (sub === 'mark' && method === 'PATCH') {
    const { date, session, student_id: sid, status } = body;
    if (!okDate(date) || !SESS.includes(session) || !STATUSES.includes(status)) return fail('Bad request');
    const r = await db.prepare('UPDATE hp_att SET status=?, by_id=?, by_name=?, t=? WHERE date=? AND session=? AND student_id=?').bind(status, me.id, me.name, now, date, session, String(sid)).run();
    if (!r.meta.changes) return fail('That register has not been taken yet');
    return json({ ok: true });
  }

  if (sub === 'settings' && method === 'POST') {
    if (!me.admin) return fail('Admins only', 403);
    const ok = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v));
    if (!ok(body.am) || !ok(body.pm)) return fail('Use times like 09:00');
    await db.batch([
      db.prepare("INSERT OR REPLACE INTO hp_settings(k,v) VALUES('att_am',?)").bind(body.am),
      db.prepare("INSERT OR REPLACE INTO hp_settings(k,v) VALUES('att_pm',?)").bind(body.pm),
    ]);
    return json({ ok: true });
  }

  if (sub === 'report' && method === 'GET') {
    const from = qp('from') === 'term' ? localParts(await termStart(db)).date : okDate(qp('from')) ? qp('from') : '2000-01-01', to = okDate(qp('to')) ? qp('to') : L.date;
    const sts = (await db.prepare('SELECT id,name,cls,h FROM hp_students WHERE active=1').all()).results;
    const agg = (await db.prepare("SELECT student_id AS id, MAX(student_name) AS name, MAX(cls) AS cls, SUM(status='P') AS p, SUM(status='A') AS a, SUM(status='L') AS l FROM hp_att WHERE date BETWEEN ? AND ? GROUP BY student_id").bind(from, to).all()).results;
    const map = new Map(sts.map(x => [x.id, { ...x, p: 0, a: 0, l: 0, active: true }]));
    agg.forEach(r => { const row = map.get(r.id) || { id: r.id, name: r.name, cls: r.cls, h: '', active: false }; map.set(r.id, Object.assign(row, { p: r.p, a: r.a, l: r.l })); });
    const days = (await db.prepare('SELECT COUNT(DISTINCT date) AS n FROM hp_reg WHERE date BETWEEN ? AND ?').bind(from, to).first()).n;
    return json({ ...info, from, to, days, students: [...map.values()], classes: await classes(db), termStart: await termStart(db) });
  }

  if (sub === 'student' && parts[2] && method === 'GET') {
    const from = okDate(qp('from')) ? qp('from') : '2000-01-01', to = okDate(qp('to')) ? qp('to') : L.date;
    const rows = (await db.prepare("SELECT date, session, status, by_name FROM hp_att WHERE student_id=? AND date BETWEEN ? AND ? AND status<>'P' ORDER BY date DESC, session").bind(parts[2], from, to).all()).results;
    return json({ rows });
  }

  return fail('Not found', 404);
}
