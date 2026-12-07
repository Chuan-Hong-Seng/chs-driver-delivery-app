// Data layer. Offline-first: every change is saved on the phone, put in an outbox,
// and sent to the server (Supabase, or the local stand-in in demo mode) when online.
// Invoices still come from sample data until the Inistate connection is added.
import { sampleInvoices, sampleCreditNotes } from './data-sample.js';
import { CONFIG } from './config.js';
import { localRpc } from './backend-local.js';

export const REMOTE = !!(CONFIG.supabaseUrl && CONFIG.supabaseKey);
const P = 'chs.';
export const ld = (k, d) => { try { const v = localStorage.getItem(P + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
export const sv = (k, v) => {
  try { localStorage.setItem(P + k, JSON.stringify(v)); }
  catch (e) { prunePhotoCache(); localStorage.setItem(P + k, JSON.stringify(v)); }
};
const notify = (name = 'chs:sync') => window.dispatchEvent(new Event(name));

export const dayStr = (off = 0) => { const d = new Date(); d.setDate(d.getDate() + off); return d.toLocaleDateString('en-CA'); };
export const localDate = iso => new Date(iso).toLocaleDateString('en-CA');
export const driverNameFromShipVia = v => (v || '').replace(/^D\s+/, '').trim();

// ---------- server calls ----------
async function rpc(fn, args = {}) {
  if (!REMOTE) return localRpc(fn, args);
  if (!navigator.onLine) throw new Error('offline');
  const headers = { apikey: CONFIG.supabaseKey, 'Content-Type': 'application/json' };
  if (!CONFIG.supabaseKey.startsWith('sb_')) headers.Authorization = 'Bearer ' + CONFIG.supabaseKey;
  let r;
  try { r = await fetch(`${CONFIG.supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) }); }
  catch { throw new Error('network'); }
  const txt = await r.text(); let body = null;
  try { body = txt ? JSON.parse(txt) : null; } catch { body = txt; }
  if (!r.ok) throw new Error(body?.message || ('http_' + r.status));
  return body;
}
function guard(e) { if (e.message === 'invalid_session') { localStorage.removeItem(P + 'session'); notify('chs:expired'); } throw e; }
const tok = () => session()?.token;

// ---------- sample invoices (stand-in for Inistate) ----------
export const serverInvoices = () => sampleInvoices();
export const serverCreditNotes = () => sampleCreditNotes();

// ---------- users & session ----------
export const users = () => ld('users', []);
export const session = () => ld('session', null);
export const me = () => session();
export async function loadDrivers() {
  const list = await rpc('list_drivers');
  const old = users();
  const merged = list.map(d => ({ ...(old.find(o => o.username === d.username) || {}), ...d }));
  const changed = JSON.stringify(merged) !== JSON.stringify(old);
  if (changed) sv('users', merged);
  return changed;
}
export async function login(username, pw) {
  const r = await rpc('login', { p_username: username, p_password: pw });
  const { settings: st, ...s } = r;
  if (st) sv('settings', st);
  const prev = session();
  if (prev && prev.username !== s.username) { sv('outbox', []); } // different person on this phone
  sv('session', s);
  startSync();
  return s;
}
export async function logout() {
  const s = session();
  if (s) rpc('logout', { p_token: s.token }).catch(() => {});
  localStorage.removeItem(P + 'session');
}
export async function changePassword(pw) {
  await rpc('change_password', { p_token: tok(), p_new: pw }).catch(guard);
  const s = session(); s.mustChange = false; sv('session', s);
}
export function driverInfo(shipVia) {
  const s = session();
  if (s?.shipVia === shipVia) return s;
  return users().find(u => u.shipVia === shipVia) || { username: driverNameFromShipVia(shipVia) };
}

// ---------- driver: invoices + their saved work ----------
export const cached = username => ld('inv.' + username, { invoices: [], creditNotes: [], fetchedAt: null });
export async function refresh(user) {
  if (!navigator.onLine) throw new Error('offline');
  const dates = [dayStr(0), dayStr(1)];
  const invoices = serverInvoices().filter(i => i.shipVia === user.shipVia && dates.includes(i.date));
  const codes = new Set(invoices.map(i => i.customerCode));
  const creditNotes = serverCreditNotes().filter(c => codes.has(c.customerCode) && c.unapplied > 0);
  const pulled = await rpc('pull_driver', { p_token: tok(), p_dates: dates }).catch(guard);
  const pendingStops = new Set(outbox().filter(o => o.kind === 'stop').map(o => o.invoiceNo));
  const pendingEod = new Set(outbox().filter(o => o.kind === 'eod').map(o => o.date));
  (pulled.stops || []).forEach(s => { if (!pendingStops.has(s.invoiceNo)) sv('stop.' + s.invoiceNo, s.data); });
  (pulled.eods || []).forEach(e => { if (!pendingEod.has(e.date)) sv(`eod.${user.username}.${e.date}`, { ...e.data, locked: e.locked }); });
  if (pulled.settings) sv('settings', pulled.settings);
  const data = { invoices, creditNotes, fetchedAt: new Date().toISOString() };
  sv('inv.' + user.username, data);
  sync();
  return data;
}
export function findInvoiceAny(no) {
  const s = session();
  const i = s && cached(s.username).invoices.find(x => x.no === no);
  return i || serverInvoices().find(x => x.no === no) || null;
}

// ---------- stops ----------
const blankStop = () => ({ status: 'open', rejections: {}, cn: [], payments: [], signature: null });
export const stop = no => ld('stop.' + no, null) || blankStop();
export function saveStop(no, st, invDate) {
  st.updatedAt = new Date().toISOString();
  sv('stop.' + no, st);
  enqueue({ kind: 'stop', invoiceNo: no, invDate: invDate || dayStr(0), data: st });
}

// ---------- photos ----------
export function putPhoto(dataUrl) {
  if (!dataUrl || !dataUrl.startsWith('data:')) return dataUrl;
  const id = crypto.randomUUID();
  sv('photo.' + id, dataUrl);
  enqueue({ kind: 'photo', id });
  return 'ph:' + id;
}
export const photoLocal = ref => ref?.startsWith('data:') ? ref : ld('photo.' + String(ref).replace(/^ph:/, ''), null);
const photoFetching = new Map();
export function fetchPhoto(ref) {
  const id = String(ref).replace(/^ph:/, '');
  if (!photoFetching.has(id)) {
    photoFetching.set(id, rpc('get_photo', { p_token: tok(), p_id: id }).then(d => { if (d) sv('photo.' + id, d); return d; }).catch(() => null));
  }
  return photoFetching.get(id);
}
function prunePhotoCache() { // free space: drop cached photos that are already on the server
  const pending = new Set(outbox().filter(o => o.kind === 'photo').map(o => o.id));
  Object.keys(localStorage).filter(k => k.startsWith(P + 'photo.') && !pending.has(k.slice(P.length + 6))).forEach(k => localStorage.removeItem(k));
}

// ---------- activity log with GPS ----------
export function getPos() {
  return new Promise(res => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(
      p => res({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy) }),
      () => res(null), { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
  });
}
export function log(type, data = {}) {
  const u = session();
  const ev = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), user: u?.username, role: u?.role, type, ts: new Date().toISOString(), pos: null, gps: 'pending', ...data };
  const evs = ld('events', []); evs.push(ev); sv('events', evs.slice(-500));
  enqueue({ kind: 'event', id: ev.id, ts: ev.ts, type, data: ev });
  getPos().then(pos => {
    ev.pos = pos; ev.gps = pos ? 'ok' : 'unavailable';
    const all = ld('events', []); const i = all.findIndex(x => x.id === ev.id); if (i >= 0) { all[i] = ev; sv('events', all); }
    enqueue({ kind: 'event', id: ev.id, ts: ev.ts, type, data: ev });
  });
  return ev;
}
export const events = () => ld('events', []);

// ---------- outbox + sync ----------
const outbox = () => ld('outbox', []);
export const pendingCount = () => outbox().length;
let lastError = null;
export const syncError = () => lastError;
function enqueue(op) {
  const ob = outbox();
  const same = o => o.kind === op.kind && (
    (op.kind === 'stop' && o.invoiceNo === op.invoiceNo) || (op.kind === 'eod' && o.date === op.date) || (op.kind === 'event' && o.id === op.id));
  const i = ob.findIndex(same); if (i >= 0) ob.splice(i, 1);
  ob.push({ ...op, qid: crypto.randomUUID() });
  sv('outbox', ob);
  notify();
  clearTimeout(enqueue.t); enqueue.t = setTimeout(sync, 700);
}
let syncing = false;
export async function sync() {
  const s = session();
  if (!s || syncing || !navigator.onLine || !outbox().length) { notify(); return; }
  syncing = true;
  try {
    for (let guardN = 0; guardN < 200 && outbox().length; guardN++) {
      const ob = outbox();
      const ph = ob.find(o => o.kind === 'photo');
      let batch;
      if (ph) {
        batch = [ph];
        const data = ld('photo.' + ph.id, null);
        if (data) await rpc('push', { p_token: s.token, p_ops: [{ kind: 'photo', id: ph.id, data }] });
      } else {
        batch = ob.slice(0, 40);
        await rpc('push', { p_token: s.token, p_ops: batch.map(({ qid, ...o }) => o) });
      }
      const sent = new Set(batch.map(o => o.qid));
      sv('outbox', outbox().filter(o => !sent.has(o.qid)));
      notify();
    }
    lastError = null;
  } catch (e) {
    lastError = e.message;
    if (e.message === 'invalid_session') { localStorage.removeItem(P + 'session'); notify('chs:expired'); }
  } finally { syncing = false; notify(); }
}
let timer = null;
export function startSync() { if (!timer) timer = setInterval(sync, 30000); sync(); }

// ---------- end of day ----------
export const dayReport = (driver, date) => ld(`eod.${driver}.${date}`, null);
export function saveDayReport(driver, date, r) { sv(`eod.${driver}.${date}`, r); enqueue({ kind: 'eod', date, data: r }); }
export const eodDraft = (driver, date) => ld(`eoddraft.${driver}.${date}`, { denoms: {}, expenses: [], reason: '' });
export const saveEodDraft = (driver, date, d) => sv(`eoddraft.${driver}.${date}`, d);
export const settings = () => ld('settings', { float: 0 });
export const returnChecks = date => ld('retchk.' + date, {});

// ---------- admin (needs internet) ----------
export async function adminPull(date) {
  const r = await rpc('admin_overview', { p_token: tok(), p_date: date }).catch(guard);
  if (r.users) sv('users', r.users);
  (r.stops || []).forEach(s => sv('stop.' + s.invoiceNo, s.data));
  (r.eods || []).forEach(e => sv(`eod.${e.driver}.${date}`, { ...e.data, locked: e.locked }));
  const mine = outbox().filter(o => o.kind === 'event').map(o => o.data);
  sv('events', [...(r.events || []), ...mine]);
  sv('retchk.' + date, r.checks || {});
  if (r.settings) sv('settings', r.settings);
  sv('adminPulledAt', new Date().toISOString());
  return r;
}
export async function adminResetPassword(username, pw) { await rpc('admin_reset_password', { p_token: tok(), p_username: username, p_new: pw }).catch(guard); }
export async function adminUnlock(driver, date) {
  await rpc('admin_unlock', { p_token: tok(), p_driver: driver, p_date: date }).catch(guard);
  const r = dayReport(driver, date); if (r) sv(`eod.${driver}.${date}`, { ...r, locked: false });
}
export async function saveSettings(st) { await rpc('admin_save_settings', { p_token: tok(), p_data: st }).catch(guard); sv('settings', st); }
export async function setReturnCheck(date, key, checked) {
  const c = returnChecks(date); c[key] = checked; sv('retchk.' + date, c);
  await rpc('admin_set_check', { p_token: tok(), p_date: date, p_key: key, p_checked: checked }).catch(guard);
}

window.addEventListener('online', () => sync());
if (session()) startSync();
