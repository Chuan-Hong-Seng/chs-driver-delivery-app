// Stand-in for the Supabase functions in supabase/setup.sql, used when config.js is empty.
// Same function names, arguments and answers, kept in this browser under "srv.".
// Demo passwords: drivers 1234, admin admin1234.
import { DRIVER_ROSTER } from './drivers.js';

const P = 'srv.';
const ld = (k, d) => { try { const v = localStorage.getItem(P + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const sv = (k, v) => localStorage.setItem(P + k, JSON.stringify(v));
const sgDate = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' });
async function hash(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('srv:' + s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
async function users() {
  let u = ld('users', null);
  if (!u) {
    u = [{ username: 'admin', role: 'admin', shipVia: null, code: null, phone: null, pw: await hash('admin1234'), mustChange: false }];
    for (const r of DRIVER_ROSTER) u.push({ username: r.shipVia.replace(/^D\s+/, ''), role: 'driver', shipVia: r.shipVia, code: r.code, phone: r.phone, pw: await hash('1234'), mustChange: true });
    sv('users', u);
  }
  return u;
}
async function who(token) {
  const s = ld('sessions', {})[token];
  const u = s && (await users()).find(x => x.username === s);
  if (!u) throw new Error('invalid_session');
  return u;
}
async function admin(token) { const u = await who(token); if (u.role !== 'admin') throw new Error('not_admin'); return u; }
const pub = u => ({ username: u.username, role: u.role, shipVia: u.shipVia, code: u.code, phone: u.phone, mustChange: u.mustChange });
const settings = () => ld('settings', { float: 0 });

const FN = {
  async list_drivers() { return (await users()).map(u => ({ username: u.username, code: u.code, role: u.role })); },
  async login({ p_username, p_password }) {
    const u = (await users()).find(x => x.username === p_username);
    if (!u || u.pw !== await hash(p_password)) throw new Error('bad_login');
    const token = crypto.randomUUID(); const s = ld('sessions', {}); s[token] = u.username; sv('sessions', s);
    return { token, ...pub(u), settings: settings() };
  },
  async logout({ p_token }) { const s = ld('sessions', {}); delete s[p_token]; sv('sessions', s); },
  async change_password({ p_token, p_new }) {
    const u = await who(p_token); if ((p_new || '').length < 4) throw new Error('pw_too_short');
    const all = await users(); const x = all.find(a => a.username === u.username); x.pw = await hash(p_new); x.mustChange = false; sv('users', all);
  },
  async push({ p_token, p_ops }) {
    const u = await who(p_token);
    const stops = ld('stops', {}), eods = ld('eods', {}), events = ld('events', {}), photos = ld('photos', {});
    for (const op of p_ops) {
      if (op.kind === 'event') events[op.id] = { username: u.username, ts: op.ts, data: op.data };
      else if (op.kind === 'photo') { if (!photos[op.id]) photos[op.id] = { username: u.username, data: op.data }; }
      else if (op.kind === 'stop' && u.role === 'driver') {
        if (eods[u.username + '|' + op.invDate]?.locked) continue;
        const cur = stops[op.invoiceNo]; if (cur && cur.driver !== u.username) continue;
        stops[op.invoiceNo] = { driver: u.username, date: op.invDate, data: op.data };
      } else if (op.kind === 'eod' && u.role === 'driver') {
        const k = u.username + '|' + op.date; if (eods[k]?.locked) continue;
        eods[k] = { driver: u.username, date: op.date, data: op.data, locked: !!op.data?.locked };
      }
    }
    sv('stops', stops); sv('eods', eods); sv('events', events); sv('photos', photos);
    return { ok: p_ops.length };
  },
  async pull_driver({ p_token, p_dates }) {
    const u = await who(p_token);
    return {
      stops: Object.entries(ld('stops', {})).filter(([, s]) => s.driver === u.username && p_dates.includes(s.date)).map(([invoiceNo, s]) => ({ invoiceNo, data: s.data })),
      eods: Object.values(ld('eods', {})).filter(e => e.driver === u.username && p_dates.includes(e.date)).map(e => ({ date: e.date, data: e.data, locked: e.locked })),
      settings: settings(),
    };
  },
  async get_photo({ p_token, p_id }) {
    const u = await who(p_token); const p = ld('photos', {})[p_id];
    return p && (p.username === u.username || u.role === 'admin') ? p.data : null;
  },
  async admin_overview({ p_token, p_date }) {
    await admin(p_token);
    return {
      users: (await users()).map(pub),
      stops: Object.entries(ld('stops', {})).filter(([, s]) => s.date === p_date).map(([invoiceNo, s]) => ({ invoiceNo, driver: s.driver, data: s.data })),
      eods: Object.values(ld('eods', {})).filter(e => e.date === p_date).map(e => ({ driver: e.driver, data: e.data, locked: e.locked })),
      events: Object.values(ld('events', {})).filter(e => sgDate(e.ts) === p_date).sort((a, b) => a.ts.localeCompare(b.ts)).map(e => ({ ...e.data, synced: true })),
      checks: Object.fromEntries(Object.entries(ld('checks', {})).filter(([k]) => k.startsWith(p_date + '|')).map(([k, v]) => [k.slice(11), v])),
      settings: settings(),
    };
  },
  async admin_reset_password({ p_token, p_username, p_new }) {
    await admin(p_token); if ((p_new || '').length < 4) throw new Error('pw_too_short');
    const all = await users(); const x = all.find(a => a.username === p_username); if (!x) return;
    x.pw = await hash(p_new); x.mustChange = true; sv('users', all);
    const s = ld('sessions', {}); for (const k of Object.keys(s)) if (s[k] === p_username) delete s[k]; sv('sessions', s);
  },
  async admin_unlock({ p_token, p_driver, p_date }) {
    await admin(p_token); const eods = ld('eods', {}); const e = eods[p_driver + '|' + p_date];
    if (e) { e.locked = false; e.data = { ...e.data, locked: false }; sv('eods', eods); }
  },
  async admin_save_settings({ p_token, p_data }) { await admin(p_token); sv('settings', p_data); },
  async admin_set_check({ p_token, p_date, p_key, p_checked }) { await admin(p_token); const c = ld('checks', {}); c[p_date + '|' + p_key] = p_checked; sv('checks', c); },
};

export async function localRpc(fn, args) {
  if (!navigator.onLine) throw new Error('offline');
  await new Promise(r => setTimeout(r, 150));
  if (!FN[fn]) throw new Error('unknown function ' + fn);
  return JSON.parse(JSON.stringify((await FN[fn](args || {})) ?? null));
}
