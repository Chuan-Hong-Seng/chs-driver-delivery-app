import { t, getLang, setLang } from './i18n.js';
import * as S from './store.js';
import { PAYNOW, paynowPayload, qrSvg } from './paynow.js';

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const $app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fmt = n => r2(n).toFixed(2);
const money = n => '$' + fmt(n);
const fmtQty = n => String(r2(n));
const go = h => { if (location.hash === h) render(); else location.hash = h; };
const fmtTime = iso => iso ? new Date(iso).toLocaleTimeString(getLang() === 'zh' ? 'zh-SG' : 'en-SG', { hour: '2-digit', minute: '2-digit' }) : '';
const fmtDT = iso => iso ? new Date(iso).toLocaleString(getLang() === 'zh' ? 'zh-SG' : 'en-SG', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const mapUrl = p => p ? `https://www.google.com/maps?q=${p.lat},${p.lng}` : '';
const gpsCell = e => e.pos ? `<a href="${mapUrl(e.pos)}" target="_blank">📍 ${e.pos.lat}, ${e.pos.lng}</a> <span class="muted">±${e.pos.acc}m</span>` : `<span class="muted">${t(e.gps === 'pending' ? 'gpsPending' : 'gpsNone')}</span>`;
const COMPANY = 'Chuan Hong Seng';

let H = {};          // handlers of the current view
let ui = {};         // transient UI state of the current route
let lastRoute = '';

function toast(msg, kind = '') {
  const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = msg;
  document.body.appendChild(el); setTimeout(() => el.remove(), 2800);
}

const METHODS = ['cash', 'paynow', 'transfer', 'cheque'];
const NEEDS_PHOTO = { paynow: true, transfer: true };
const REASONS = ['damaged', 'expired', 'wrong', 'refused', 'other'];
const DENOMS = [
  { k: 'c5', v: 0.05, label: '5¢' }, { k: 'c10', v: 0.10, label: '10¢' }, { k: 'c20', v: 0.20, label: '20¢' },
  { k: 'c50', v: 0.50, label: '50¢' }, { k: 'c100', v: 1, label: '$1' },
  { k: 'n2', v: 2, label: '$2' }, { k: 'n5', v: 5, label: '$5' }, { k: 'n10', v: 10, label: '$10' },
  { k: 'n50', v: 50, label: '$50' }, { k: 'n100', v: 100, label: '$100' }, { k: 'n1000', v: 1000, label: '$1000' },
];

const addrLines = i => (i.address || []).map(s => (s || '').trim()).filter(s => s && s !== i.customerName);
const addr = i => addrLines(i).join(', ');
const addrForMap = i => addrLines(i).filter(s => !/送货|time|pm|am/i.test(s)).join(' ') + (/singapore/i.test(addr(i)) ? '' : ' Singapore');
const telNo = p => (p || '').replace(/[^\d+]/g, '');
function waPhone(p) {
  let d = (p || '').replace(/\D/g, '');
  if (d.length === 8) d = '65' + d;
  return d.length >= 10 ? d : '';
}

// ---------- money logic ----------
function calc(inv, st) {
  const sumSub = inv.lines.reduce((a, l) => a + l.sub, 0) || 1;
  const factor = inv.total / sumSub; // converts line subtotals to invoice-total basis (handles GST-inclusive or exclusive pricing)
  let returns = 0;
  for (const [lid, r] of Object.entries(st.rejections || {})) {
    const l = inv.lines.find(x => x.id === lid);
    if (l && l.qty) returns += l.sub / l.qty * r.qty * factor;
  }
  returns = r2(returns);
  const gross = r2(inv.total - returns);
  const cn = r2(Math.min(gross, (st.cn || []).reduce((a, c) => a + c.amount, 0)));
  const due = r2(gross - cn);
  const by = { cash: 0, paynow: 0, transfer: 0, cheque: 0 };
  (st.payments || []).forEach(p => { by[p.method] = r2(by[p.method] + p.amount); });
  const paid = r2(by.cash + by.paynow + by.transfer + by.cheque);
  const owe = r2(Math.max(0, due - paid));
  return { total: inv.total, returns, cn, due, paid, owe, by };
}
function statusOf(inv) {
  const st = S.stop(inv.no);
  if (st.status !== 'done') return 'pending';
  const c = calc(inv, st);
  if (c.owe <= 0) return 'paid';
  return c.paid > 0 ? 'partial' : 'owe';
}
function cnUsedElsewhere(cnNo, exceptNo, invoices) {
  return r2(invoices.filter(i => i.no !== exceptNo).reduce((a, i) => a + (S.stop(i.no).cn || []).filter(c => c.no === cnNo).reduce((x, c) => x + c.amount, 0), 0));
}

// ---------- shared UI pieces ----------
function syncLabel() {
  const n = S.pendingCount();
  if (!navigator.onLine) return { cls: 'offline', txt: t('offline') + (n ? ` · ${n}` : '') };
  return n ? { cls: 'pending', txt: t('pendingSync', n) } : { cls: 'ok', txt: t('synced') };
}
function updateSync() { const el = $('#sync'); if (!el) return; const s = syncLabel(); el.className = 'sync ' + s.cls; el.textContent = s.txt; }
function shell(title, body, opt = {}) {
  const u = S.session(); const s = syncLabel();
  return `<header class="top no-print">
    ${opt.back ? `<a class="icon-btn" href="${opt.back}" aria-label="back">‹</a>` : `<img src="logo.svg" class="logo" alt="">`}
    <div class="title">${esc(title)}</div>
    ${u ? `<span id="sync" class="sync ${s.cls}">${esc(s.txt)}</span>` : ''}
    <button class="icon-btn" data-act="lang">${getLang() === 'zh' ? 'EN' : '中'}</button>
    ${u ? `<button class="icon-btn" data-act="logout" title="${t('logout')}">⏻</button>` : ''}
  </header>${S.REMOTE ? '' : `<div class="demo-bar no-print">${t('demoBar')}</div>`}<main class="${opt.wide ? 'wide' : ''}">${body}</main>`;
}
const photoInput = (key, label, have, camera = true) => `<label class="photo ${have ? 'has' : ''}">
  ${have ? `<img src="${have}" alt="">` : '<span class="cam">📷</span>'}<span>${esc(label)}</span>
  <input type="file" accept="image/*" ${camera ? 'capture="environment"' : ''} data-change="photo" data-key="${key}" hidden></label>`;

// Photos are stored as "ph:<id>"; shown from the phone's cache or fetched from the server.
function pimg(ref, cls = 'thumb', zoom = true) {
  if (!ref) return '';
  const local = S.photoLocal(ref);
  const id = esc(String(ref).replace(/^ph:/, ''));
  return `<img class="${cls}" ${local ? `src="${local}"` : `data-photo="${id}"`} ${zoom ? 'data-act="zoom"' : ''} alt="">`;
}
function hydratePhotos() {
  document.querySelectorAll('img[data-photo]:not([src])').forEach(img => {
    S.fetchPhoto(img.dataset.photo).then(d => { if (d) img.src = d; else img.alt = '—'; });
  });
}

function readPhoto(file) {
  return new Promise((res, rej) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 1000; let w = img.width, h = img.height; const sc = Math.min(1, max / Math.max(w, h));
      w = Math.round(w * sc); h = Math.round(h * sc);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.6));
    };
    img.onerror = rej; img.src = url;
  });
}
const F = () => (ui.f ||= {});
const COMMON_H = {
  lang() { setLang(getLang() === 'zh' ? 'en' : 'zh'); render(); },
  async install() {
    const ev = window.__installEvt; if (!ev) return;
    ev.prompt();
    const r = await ev.userChoice.catch(() => null);
    window.__installEvt = null;
    if (r && r.outcome === 'accepted') toast(t('installDone'), 'ok');
    render();
  },
  logout() {
    if (S.pendingCount() && !confirm(t('logoutPending', S.pendingCount()))) return;
    if (confirm(t('confirmLogout'))) { S.logout(); go('#/login'); }
  },
  print() { window.print(); },
  back() { history.back(); },
  zoom(el) {
    const o = document.createElement('div'); o.className = 'zoom'; o.innerHTML = `<img src="${el.getAttribute('src')}">`;
    o.onclick = () => o.remove(); document.body.appendChild(o);
  },
  field(el) { F()[el.dataset.key] = el.value; },
  async photo(el) {
    const f = el.files[0]; if (!f) return;
    try { (ui.photos ||= {})[el.dataset.key] = await readPhoto(f); render(); } catch { toast(t('photoError'), 'err'); }
  },
};

// ---------- views ----------
// "Install the app" card: one-tap button where the browser offers it (Android Chrome, desktop Chrome/Edge),
// step-by-step text where it doesn't (iPhone/iPad Safari, others). Hidden once running as an installed app.
function installCard() {
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (installed) return '';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const how = window.__installEvt ? `<button class="btn primary block" data-act="install">⬇ ${t('installBtn')}</button>`
    : `<p class="hint">${ios ? t('installIos') : t('installOther')}</p>`;
  return `<div class="card install no-print"><img src="icons/icon-192.png" alt=""><div><b>${t('installTitle')}</b>
    <p class="hint">${t('installWhy')}</p>${how}</div></div>`;
}

function viewLogin() {
  const drivers = S.users().filter(u => u.role === 'driver');
  return {
    html: shell(t('appName'), `
      <form class="card login" data-form="login">
        <img src="logo.svg" class="biglogo" alt="">
        <h1>${t('appName')}</h1>
        <label>${t('user')}
          <select id="lu">
            <optgroup label="${t('driver')}">${drivers.map(d => `<option value="${esc(d.username)}">${d.code ? esc(d.code) + ' · ' : ''}${esc(d.username)}</option>`).join('')}</optgroup>
            <optgroup label="${t('admin')}"><option value="admin">admin</option></optgroup>
          </select></label>
        <label>${t('password')}<input id="lp" type="password" autocomplete="current-password"></label>
        <button class="btn primary block big" data-act="login">${t('login')}</button>
        <p class="hint">${t('loginHint')}</p>
      </form>${installCard()}`),
    after() { if (!ui.dl) { ui.dl = 1; S.loadDrivers().then(ch => { if (ch) render(); }).catch(() => {}); } },
    h: {
      async login(el) {
        el.disabled = true;
        let u;
        try { u = await S.login($('#lu').value, $('#lp').value); }
        catch (e) { el.disabled = false; return toast(e.message === 'bad_login' ? t('badLogin') : t('needInternet'), 'err'); }
        S.log('login');
        go(u.mustChange ? '#/password' : home());
      },
    },
  };
}

function viewPassword() {
  const s = S.session();
  return {
    html: shell(t('changePw'), `
      <div class="card">
        ${s.mustChange ? `<p class="warn">${t('mustChangePw')}</p>` : ''}
        <label>${t('newPw')}<input id="p1" type="password" autocomplete="new-password"></label>
        <label>${t('confirmPw')}<input id="p2" type="password" autocomplete="new-password"></label>
        <button class="btn primary block" data-act="save">${t('save')}</button>
      </div>`, { back: s.mustChange ? null : home() }),
    h: {
      async save() {
        const a = $('#p1').value, b = $('#p2').value;
        if (a.length < 4) return toast(t('pwTooShort'), 'err');
        if (a !== b) return toast(t('pwMismatch'), 'err');
        try { await S.changePassword(a); } catch { return toast(t('needInternet'), 'err'); }
        S.log('passwordChange');
        toast(t('saved'), 'ok'); go(home());
      },
    },
  };
}

function stopCard(i) {
  const s = statusOf(i); const c = calc(i, S.stop(i.no));
  return `<a class="card stop ${s}" href="#/stop/${encodeURIComponent(i.no)}">
    <div class="row between"><b class="cust">${esc(i.customerName)}</b><span class="badge ${s}">${t('st_' + s)}</span></div>
    <div class="muted">${esc(addr(i))}</div>
    <div class="row between"><span>${esc(i.no)} · ${i.lines.length} ${t('items')}</span><b>${money(s === 'pending' ? i.total : c.due)}</b></div>
  </a>`;
}

function viewStops() {
  const me = S.me();
  const day = +(sessionStorage.getItem('chs.day') || 0);
  const date = S.dayStr(day);
  const data = S.cached(me.username);
  const list = data.invoices.filter(i => i.date === date);
  const done = list.filter(i => S.stop(i.no).status === 'done').length;
  let cash = 0, other = 0, owe = 0;
  list.forEach(i => { const st = S.stop(i.no); if (st.status === 'done') { const c = calc(i, st); cash += c.by.cash; other += c.paid - c.by.cash; owe += c.owe; } });
  const rep = S.dayReport(me.username, S.dayStr(0));
  return {
    html: shell(me.username, `
      <div class="tabs">
        <button class="tab ${day === 0 ? 'on' : ''}" data-act="day" data-d="0">${t('today')}<small>${S.dayStr(0)}</small></button>
        <button class="tab ${day === 1 ? 'on' : ''}" data-act="day" data-d="1">${t('tomorrow')}<small>${S.dayStr(1)}</small></button>
      </div>
      <div class="row between">
        <span class="muted">${data.fetchedAt ? t('lastRefresh', fmtDT(data.fetchedAt)) : t('neverRefreshed')}</span>
        <button class="btn" data-act="refresh">⟳ ${t('refresh')}</button>
      </div>
      ${day === 0 ? `<div class="stats">
        <div><b>${done}/${list.length}</b><span>${t('delivered')}</span></div>
        <div><b>${money(cash)}</b><span>${t('m_cash')}</span></div>
        <div><b>${money(other)}</b><span>${t('nonCash')}</span></div>
        <div><b>${money(owe)}</b><span>${t('owe')}</span></div></div>` : ''}
      ${list.length ? list.map(stopCard).join('') : `<div class="empty">${data.fetchedAt ? t('noInvoices') : t('tapRefresh')}</div>`}
      ${day === 0 ? `<a class="btn primary block big" href="#/eod">${rep?.locked ? '✓ ' + t('eodSubmitted') : '🧮 ' + t('endOfDay')}</a>` : ''}
    `),
    h: {
      day(el) { sessionStorage.setItem('chs.day', el.dataset.d); render(); },
      async refresh(el) {
        el.disabled = true; el.textContent = t('refreshing');
        try { const d = await S.refresh(me); S.log('refresh', { count: d.invoices.length }); toast(t('refreshed', d.invoices.length), 'ok'); }
        catch { toast(t('offlineCached'), 'warn'); }
        render();
      },
    },
  };
}

function viewStop(no) {
  const me = S.me();
  const data = S.cached(me.username);
  const inv = data.invoices.find(i => i.no === no);
  if (!inv) return { html: shell(no, `<div class="empty">${t('notFound')}</div>`, { back: '#/stops' }) };
  const st = S.stop(no);
  const locked = !!S.dayReport(me.username, inv.date)?.locked;
  const done = st.status === 'done';
  const ro = done || locked;
  const c = calc(inv, st);
  const f = F();
  const save = (s) => S.saveStop(no, s, inv.date);

  // items
  const rejForm = l => `<div class="rej-form">
      ${/不能退/.test(l.d1) ? `<div class="warn">⚠ ${t('nonReturnable')}</div>` : ''}
      <label>${t('rejectQty')} (${t('max')} ${fmtQty(l.qty)} ${esc(l.uom)})
        <input type="number" inputmode="decimal" min="0" max="${l.qty}" step="any" value="${esc(f.rq ?? l.qty)}" data-input="field" data-key="rq"></label>
      <label>${t('reason')}<select data-change="field" data-key="rr"><option value="">—</option>
        ${REASONS.map(r => `<option value="${r}" ${f.rr === r ? 'selected' : ''}>${t('reason_' + r)}</option>`).join('')}</select></label>
      <label>${t('note')}<input value="${esc(f.rn || '')}" data-input="field" data-key="rn"></label>
      ${photoInput('rej', t('photoRequired'), ui.photos?.rej)}
      <div class="row"><button class="btn" data-act="cancelRej">${t('cancel')}</button>
        <button class="btn danger" data-act="saveRej" data-id="${l.id}">${t('saveReturn')}</button></div>
    </div>`;
  const items = inv.lines.map((l, ix) => {
    const r = st.rejections[l.id]; const open = ui.rej === l.id;
    return `<div class="item ${r ? 'rejected' : ''}">
      <div class="row between top-align">
        <div class="item-main">
          <div class="d1"><span class="ix">${ix + 1}.</span> ${esc(l.d1)}</div>
          ${l.d2 ? `<div class="d2">${esc(l.d2).replace(/\n/g, '<br>')}</div>` : ''}
          <div class="qty"><b>${fmtQty(l.qty)}</b> ${esc(l.uom)} <span class="muted">@ ${money(l.price)}</span></div>
        </div>
        <div class="item-side"><b>${money(l.sub)}</b>
          ${!ro && !r && !open ? `<button class="btn small outline-danger" data-act="openRej" data-id="${l.id}">↩ ${t('reject')}</button>` : ''}</div>
      </div>
      ${r ? `<div class="rej-info">↩ ${t('returnedQty')}: <b>${fmtQty(r.qty)} ${esc(l.uom)}</b> · ${t('reason_' + r.reason)}${r.note ? ' · ' + esc(r.note) : ''}
        ${r.photo ? `${pimg(r.photo)}` : ''}
        ${!ro ? `<button class="link danger" data-act="unreject" data-id="${l.id}">${t('undo')}</button>` : ''}</div>` : ''}
      ${open ? rejForm(l) : ''}
    </div>`;
  }).join('');

  // credit notes
  const cns = data.creditNotes.filter(x => x.customerCode === inv.customerCode);
  const cnRows = cns.map(cn => {
    const used = st.cn.find(x => x.no === cn.no);
    const avail = r2(cn.unapplied - cnUsedElsewhere(cn.no, no, data.invoices));
    if (avail <= 0 && !used) return '';
    const amt = used ? used.amount : avail;
    return `<label class="cn ${used ? 'on' : ''}">
      <input type="checkbox" ${used ? 'checked' : ''} ${ro ? 'disabled' : ''} data-change="cn" data-no="${esc(cn.no)}" data-avail="${amt}">
      <div class="grow"><b>${esc(cn.no)}</b> <span class="badge ${cn.kind}">${t(cn.kind === 'return' ? 'cnReturn' : 'cnDiscount')}</span>
        <div class="muted small">${esc(cn.date)} · ${esc(cn.reason || '')}</div>
        ${cn.lines.map(l => `<div class="small">${esc(l.d1)}${l.code ? ` × ${fmtQty(l.qty)} ${esc(l.uom)}` : ''} = ${money(l.sub)}</div>`).join('')}</div>
      <b>-${money(amt)}</b></label>`;
  }).join('');

  // payments
  const pays = st.payments.map((p, ix) => `<div class="pay">
      <span class="badge m-${p.method}">${t('m_' + p.method)}</span> <b>${money(p.amount)}</b>
      ${p.ref ? `<span class="muted">${esc(p.ref)}</span>` : ''}
      ${p.photo ? `${pimg(p.photo)}` : ''}
      ${!ro ? `<button class="link danger" data-act="delPay" data-ix="${ix}">✕</button>` : ''}</div>`).join('');
  const m = f.pm || 'cash';
  const payForm = (!ro && c.owe > 0) ? `<div class="payform">
      <div class="seg">${METHODS.map(x => `<button class="${m === x ? 'on' : ''}" data-act="pm" data-m="${x}">${t('m_' + x)}</button>`).join('')}</div>
      <label>${t('amount')}<input type="number" inputmode="decimal" step="0.01" min="0" value="${esc(f.pa ?? fmt(c.owe))}" data-input="payAmt" data-key="pa"></label>
      ${m === 'paynow' ? `<div class="paynow" id="pnqr">${paynowBlock(f.pa ?? c.owe, no)}</div>` : ''}
      ${m !== 'cash' ? `<label>${m === 'cheque' ? t('chequeNo') : t('refNo')}<input value="${esc(f.pr || '')}" data-input="field" data-key="pr"></label>` : ''}
      ${m !== 'cash' ? photoInput('pay', NEEDS_PHOTO[m] ? t('screenshotRequired') : t('chequePhoto'), ui.photos?.pay, m === 'cheque') : ''}
      <button class="btn primary block" data-act="addPay">+ ${t('addPayment')}</button>
    </div>` : '';

  const sigHtml = st.signature
    ? `${pimg(st.signature, "sig", false)}${!ro ? `<button class="link" data-act="resign">${t('resign')}</button>` : ''}`
    : (!ro ? `<canvas id="sig" class="sigpad"></canvas><div class="row between"><span class="muted small">${t(c.owe > 0 ? 'signRequiredHint' : 'signHint')}</span><button class="link" data-act="clearSig">${t('clear')}</button></div>`
      : `<span class="muted">${t('noSignature')}</span>`);

  const share = done ? `<div class="card share">
      <div class="ok-big">✓ ${t('completedAt', fmtDT(st.completedAt))}</div>
      <div class="grid2">
        <button class="btn wa" data-act="wa" data-t="dn">WhatsApp ${t('dn')}</button>
        <button class="btn wa" data-act="wa" data-t="rc" ${c.paid ? '' : 'disabled'}>WhatsApp ${t('receipt')}</button>
        <button class="btn" data-act="mail" data-t="dn">✉ ${t('dn')}</button>
        <button class="btn" data-act="mail" data-t="rc" ${c.paid ? '' : 'disabled'}>✉ ${t('receipt')}</button>
        <a class="btn" href="#/doc/dn/${encodeURIComponent(no)}">📄 ${t('viewDn')}</a>
        <a class="btn" href="#/doc/rc/${encodeURIComponent(no)}" ${c.paid ? '' : 'hidden'}>📄 ${t('viewReceipt')}</a>
      </div>
      ${!locked ? `<button class="link" data-act="reopen">✎ ${t('edit')}</button>` : `<div class="muted small">${t('dayLocked')}</div>`}
    </div>` : '';

  const html = shell(inv.no, `
    ${share}
    <div class="card contact">
      <div class="cust big">${esc(inv.customerName)}</div>
      <div>${addrLines(inv).map(esc).join('<br>')}</div>
      ${inv.attention ? `<div class="muted">${t('contact')}: ${esc(inv.attention)}</div>` : ''}
      <div class="row wrap gap">
        ${inv.phone?.trim() ? `<a class="btn" href="tel:${esc(telNo(inv.phone))}" data-act="call">📞 ${esc(inv.phone.trim())}</a>` : `<span class="muted">${t('noPhone')}</span>`}
        <a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addrForMap(inv))}">🧭 ${t('navigate')}</a>
      </div>
      <div class="meta"><span>${t('invoiceNo')}: <b>${esc(inv.no)}</b></span><span>${esc(inv.date)}</span><span>${esc(inv.terms || '')}</span></div>
      <div class="row between big"><span>${t('invTotal')}</span><b>${money(inv.total)}</b></div>
    </div>

    <h3>${t('products')} (${inv.lines.length})</h3>
    <div class="card list">${items}</div>

    ${cnRows ? `<h3>${t('creditNotes')}</h3><div class="card list">${cnRows}<div class="muted small">${t('cnHint')}</div></div>` : ''}

    <h3>${t('payment')}</h3>
    <div class="card sum">
      <div class="row between"><span>${t('invTotal')}</span><b>${money(c.total)}</b></div>
      ${c.returns ? `<div class="row between"><span>${t('lessReturns')}</span><b>-${money(c.returns)}</b></div>` : ''}
      ${c.cn ? `<div class="row between"><span>${t('lessCN')}</span><b>-${money(c.cn)}</b></div>` : ''}
      <div class="row between big"><span>${t('amountDue')}</span><b>${money(c.due)}</b></div>
      ${pays ? `<div class="pays">${pays}</div>` : ''}
      <div class="row between big ${c.owe > 0 ? 'danger' : 'ok'}"><span>${c.owe > 0 ? t('balanceOwe') : t('fullyPaid')}</span><b>${money(c.owe)}</b></div>
      ${payForm}
    </div>

    <h3>${t('signature')}</h3>
    <div class="card">${sigHtml}</div>

    ${!ro ? `<button class="btn primary block big" data-act="complete">✓ ${c.owe > 0 ? t('completeOwe', money(c.owe)) : t('complete')}</button>` : ''}
  `, { back: '#/stops' });

  return {
    html,
    after() {
      const cv = $('#sig'); if (!cv) return;
      const r = cv.getBoundingClientRect(); cv.width = r.width * 2; cv.height = r.height * 2;
      const ctx = cv.getContext('2d'); ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.strokeStyle = '#111';
      if (ui.sigData) { const im = new Image(); im.onload = () => ctx.drawImage(im, 0, 0); im.src = ui.sigData; }
      let drawing = false;
      const pt = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * 2, (e.clientY - b.top) * 2]; };
      cv.addEventListener('pointerdown', e => { drawing = true; cv.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pt(e)); });
      cv.addEventListener('pointermove', e => { if (!drawing) return; ctx.lineTo(...pt(e)); ctx.stroke(); });
      const end = () => { if (drawing) { drawing = false; ui.sigData = cv.toDataURL('image/png'); } };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    },
    h: {
      openRej(el) { ui.rej = el.dataset.id; ui.f = { pm: f.pm }; ui.photos = {}; render(); },
      cancelRej() { ui.rej = null; render(); },
      saveRej(el) {
        const l = inv.lines.find(x => x.id === el.dataset.id);
        const qty = parseFloat(F().rq ?? l.qty);
        if (!(qty > 0) || qty > l.qty) return toast(t('badQty'), 'err');
        if (!F().rr) return toast(t('needReason'), 'err');
        if (!ui.photos?.rej) return toast(t('needPhoto'), 'err');
        const s = S.stop(no);
        s.rejections[l.id] = { qty, reason: F().rr, note: F().rn || '', photo: S.putPhoto(ui.photos.rej), at: new Date().toISOString() };
        save(s);
        S.log('reject', { invoice: no, item: l.code, desc: l.d1, qty, uom: l.uom, reason: F().rr });
        ui.rej = null; ui.f = {}; ui.photos = {}; render();
      },
      unreject(el) {
        const s = S.stop(no); const r = s.rejections[el.dataset.id]; delete s.rejections[el.dataset.id]; save(s);
        S.log('unreject', { invoice: no, item: inv.lines.find(x => x.id === el.dataset.id)?.code, qty: r?.qty });
        render();
      },
      cn(el) {
        const s = S.stop(no);
        s.cn = s.cn.filter(x => x.no !== el.dataset.no);
        if (el.checked) s.cn.push({ no: el.dataset.no, amount: +el.dataset.avail });
        save(s);
        S.log(el.checked ? 'cnApply' : 'cnRemove', { invoice: no, cn: el.dataset.no, amount: +el.dataset.avail });
        render();
      },
      pm(el) { F().pm = el.dataset.m; delete F().pr; if (ui.photos) delete ui.photos.pay; if (el.dataset.m === 'paynow') S.log('paynowQr', { invoice: no }); render(); },
      payAmt(el) { F().pa = el.value; const q = $('#pnqr'); if (q) q.innerHTML = paynowBlock(el.value, no); },
      addPay() {
        const s = S.stop(no); const cc = calc(inv, s);
        const method = F().pm || 'cash';
        const amount = r2(parseFloat(F().pa ?? cc.owe));
        if (!(amount > 0)) return toast(t('badAmount'), 'err');
        if (amount > cc.owe + 0.001) return toast(t('overpaid'), 'err');
        const ref = (F().pr || '').trim();
        if (method === 'cheque' && !ref) return toast(t('needChequeNo'), 'err');
        if (NEEDS_PHOTO[method] && !ui.photos?.pay) return toast(t('needScreenshot'), 'err');
        s.payments.push({ method, amount, ref, photo: S.putPhoto(ui.photos?.pay) || null, at: new Date().toISOString() });
        save(s);
        S.log('payment', { invoice: no, method, amount, ref });
        ui.f = { pm: method }; ui.photos = {}; render();
      },
      delPay(el) {
        const s = S.stop(no); const [p] = s.payments.splice(+el.dataset.ix, 1); save(s);
        S.log('paymentRemove', { invoice: no, method: p.method, amount: p.amount });
        render();
      },
      clearSig() { ui.sigData = null; render(); },
      resign() { const s = S.stop(no); s.signature = null; save(s); ui.sigData = null; render(); },
      complete() {
        const s = S.stop(no); const cc = calc(inv, s);
        if (cc.paid > cc.due + 0.001) return toast(t('overpaid'), 'err');
        const sig = s.signature || ui.sigData || null;
        if (cc.owe > 0 && !sig) return toast(t('signRequired'), 'err');
        if (cc.owe > 0 && !confirm(t('confirmOwe', money(cc.owe)))) return;
        s.signature = S.putPhoto(sig); s.status = 'done'; s.completedAt = new Date().toISOString();
        save(s);
        S.log('complete', { invoice: no, customer: inv.customerName, total: cc.total, returns: cc.returns, cn: cc.cn, due: cc.due, paid: cc.paid, owe: cc.owe, by: cc.by });
        ui = {}; toast(t('saved'), 'ok'); window.scrollTo(0, 0); render();
      },
      reopen() {
        if (!confirm(t('confirmReopen'))) return;
        const s = S.stop(no); s.status = 'open'; save(s);
        S.log('reopen', { invoice: no }); render();
      },
      call() { S.log('call', { invoice: no, phone: inv.phone }); },
      wa(el) {
        const type = el.dataset.t; const p = waPhone(inv.phone);
        window.open(`https://wa.me/${p}?text=${encodeURIComponent(docText(type, inv, S.stop(no)))}`, '_blank');
        S.log('whatsapp', { invoice: no, doc: type, to: p || '-' });
      },
      mail(el) {
        const type = el.dataset.t;
        const to = prompt(t('emailTo'), inv.email || ''); if (to === null) return;
        if (!/^\S+@\S+\.\S+$/.test(to.trim())) return toast(t('badEmail'), 'err');
        const subj = `${COMPANY} ${type === 'dn' ? 'Delivery Notice 送货单' : 'Payment Receipt 收据'} ${no}`;
        location.href = `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(docText(type, inv, S.stop(no)))}`;
        S.log('email', { invoice: no, doc: type, to: to.trim() });
      },
    },
  };
}

function paynowBlock(amount, invNo) {
  const a = r2(parseFloat(amount));
  if (!(a > 0)) return `<div class="muted">${t('enterAmount')}</div>`;
  return `${qrSvg(paynowPayload(a, invNo), 240)}
    <div class="pn-amt">${money(a)}</div>
    <div class="small">${esc(PAYNOW.name)} · UEN ${esc(PAYNOW.uen)}</div>
    <div class="small">${t('pnRef')}: <b>${esc(invNo)}</b></div>
    <div class="muted small">${t('pnHint')}</div>`;
}

function docLink(type, no) { return location.origin + location.pathname + '#/doc/' + type + '/' + encodeURIComponent(no); }
function docText(type, inv, st) {
  const c = calc(inv, st); const L = [];
  L.push(type === 'dn' ? `*${COMPANY} 送货单 Delivery Notice*` : `*${COMPANY} 收据 Payment Receipt*`);
  L.push(`${inv.no} · ${inv.date}`, inv.customerName, '');
  if (type === 'dn') {
    inv.lines.forEach(l => { const q = r2(l.qty - (st.rejections[l.id]?.qty || 0)); if (q > 0) L.push(`• ${l.d1} × ${fmtQty(q)} ${l.uom}`); });
    const rej = inv.lines.filter(l => st.rejections[l.id]);
    if (rej.length) { L.push('', '退货 Returned:'); rej.forEach(l => L.push(`• ${l.d1} × ${fmtQty(st.rejections[l.id].qty)} ${l.uom}`)); }
    L.push('');
  }
  L.push(`发票 Invoice: ${money(c.total)}`);
  if (c.returns) L.push(`退货 Returns: -${money(c.returns)}`);
  if (c.cn) L.push(`减项 Credit note: -${money(c.cn)}`);
  L.push(`应付 Amount due: ${money(c.due)}`);
  if (c.paid) { L.push(`已付 Paid: ${money(c.paid)}`); st.payments.forEach(p => L.push(`  - ${t('m_' + p.method)} ${money(p.amount)}${p.ref ? ' (' + p.ref + ')' : ''}`)); }
  if (c.owe) L.push(`*欠款 Balance owing: ${money(c.owe)}*`);
  L.push('', docLink(type, inv.no));
  return L.join('\n');
}

function viewDoc(type, no) {
  const inv = S.findInvoiceAny(no);
  if (!inv) return { html: shell(no, `<div class="empty">${t('notFound')}</div>`, { back: 'javascript:history.back()' }) };
  const st = S.stop(no); const c = calc(inv, st);
  const done = S.events().filter(e => e.type === 'complete' && e.invoice === no).pop();
  const rows = inv.lines.map((l, ix) => {
    const r = st.rejections[l.id]?.qty || 0;
    return `<tr><td>${ix + 1}</td><td>${esc(l.d1)}${l.d2 ? `<div class="d2">${esc(l.d2).replace(/\n/g, '<br>')}</div>` : ''}</td><td>${esc(l.uom)}</td>
      <td class="n">${fmtQty(l.qty)}</td><td class="n">${r ? fmtQty(r) : ''}</td><td class="n"><b>${fmtQty(l.qty - r)}</b></td><td class="n">${money(l.sub)}</td></tr>`;
  }).join('');
  const html = shell(type === 'dn' ? t('dn') : t('receipt'), `
    <div class="no-print row gap"><button class="btn" data-act="back">‹ ${t('back')}</button><button class="btn" data-act="print">🖨 ${t('print')}</button></div>
    <div class="doc">
      <div class="doc-head"><img src="logo.svg" class="doclogo" alt=""><div class="grow"><h2>${COMPANY}</h2></div>
        <div class="doc-title">${type === 'dn' ? '送货单<br>DELIVERY NOTICE' : '收据<br>PAYMENT RECEIPT'}</div></div>
      <div class="kv">
        <div><span>Customer 客户</span><b>${esc(inv.customerName)}</b><div>${addrLines(inv).map(esc).join('<br>')}</div></div>
        <div><span>Invoice 发票</span><b>${esc(inv.no)}</b><span>Date 日期</span><b>${esc(inv.date)}</b><span>Driver 司机</span><b>${esc(S.driverNameFromShipVia(inv.shipVia))}${S.driverInfo(inv.shipVia).phone ? ' · ' + esc(S.driverInfo(inv.shipVia).phone) : ''}</b></div>
      </div>
      ${type === 'dn' ? `<table class="tbl"><thead><tr><th>#</th><th>Description 货品</th><th>UOM</th><th class="n">Qty 数量</th><th class="n">Returned 退</th><th class="n">Delivered 交</th><th class="n">Amount</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
      <table class="tbl totals">
        <tr><td>Invoice total 发票总额</td><td class="n">${money(c.total)}</td></tr>
        ${c.returns ? `<tr><td>Less returns 退货</td><td class="n">-${money(c.returns)}</td></tr>` : ''}
        ${st.cn.map(x => `<tr><td>Less credit note 减项 ${esc(x.no)}</td><td class="n">-${money(x.amount)}</td></tr>`).join('')}
        <tr class="strong"><td>Amount due 应付</td><td class="n">${money(c.due)}</td></tr>
        ${st.payments.map(p => `<tr><td>Paid 已付 · ${t('m_' + p.method)}${p.ref ? ' · ' + esc(p.ref) : ''}</td><td class="n">${money(p.amount)}</td></tr>`).join('')}
        <tr class="strong ${c.owe ? 'danger' : ''}"><td>${c.owe ? 'Balance owing 欠款' : 'Balance 余额'}</td><td class="n">${money(c.owe)}</td></tr>
      </table>
      <div class="sigbox">${st.signature ? pimg(st.signature, "", false) : ''}<div>Customer signature 客户签名</div>
        <div class="muted small">${st.completedAt ? fmtDT(st.completedAt) : t('notCompleted')}${done?.pos ? ` · GPS ${done.pos.lat}, ${done.pos.lng}` : ''}</div></div>
    </div>`, { back: 'javascript:history.back()' });
  return { html };
}

// ---------- end of day ----------
function eodData(invoices, date) {
  const rows = [], pending = [];
  const tot = { total: 0, returns: 0, cn: 0, due: 0, cash: 0, paynow: 0, transfer: 0, cheque: 0, owe: 0 };
  invoices.filter(i => i.date === date).forEach(i => {
    const st = S.stop(i.no);
    if (st.status !== 'done') { pending.push({ no: i.no, customer: i.customerName, total: i.total }); return; }
    const c = calc(i, st);
    const row = {
      no: i.no, customer: i.customerName, total: c.total, returns: c.returns, cn: c.cn, cnNos: st.cn.map(x => x.no).join(', '), due: c.due, ...c.by, owe: c.owe,
      refs: st.payments.filter(p => p.method !== 'cash' && p.ref).map(p => p.ref).join(', '),
    };
    rows.push(row);
    Object.keys(tot).forEach(k => { tot[k] = r2(tot[k] + row[k]); });
  });
  return { rows, pending, tot };
}
function calcEod(dr, tot, float) {
  const counted = r2(DENOMS.reduce((a, d) => a + (dr.denoms[d.k] || 0) * d.v, 0));
  const net = r2(counted - float);
  const exp = r2(dr.expenses.reduce((a, e) => a + e.amount, 0));
  const expected = r2(tot.cash - exp);
  return { counted, net, exp, expected, diff: r2(net - expected) };
}
const eodCalcHtml = (k, float, tot) => `
  <div class="row between"><span>${t('countedTotal')}</span><b>${money(k.counted)}</b></div>
  <div class="row between"><span>${t('lessFloat')}</span><b>-${money(float)}</b></div>
  <div class="row between"><span>${t('cashCounted')}</span><b>${money(k.net)}</b></div>
  <hr>
  <div class="row between"><span>${t('cashCollected')}</span><b>${money(tot.cash)}</b></div>
  <div class="row between"><span>${t('lessExpenses')}</span><b>-${money(k.exp)}</b></div>
  <div class="row between"><span>${t('expectedCash')}</span><b>${money(k.expected)}</b></div>
  <div class="tally ${k.diff === 0 ? 'ok' : 'bad'}">${k.diff === 0 ? '✓ ' + t('tally') : (k.diff > 0 ? t('over', money(k.diff)) : t('short', money(-k.diff)))}</div>`;

function viewEod() {
  const me = S.me(); const date = S.dayStr(0);
  if (S.dayReport(me.username, date)?.locked) return viewReport(me.username, date);
  const data = S.cached(me.username);
  const { rows, pending, tot } = eodData(data.invoices, date);
  const float = S.settings().float || 0;
  const dr = S.eodDraft(me.username, date);
  const k = calcEod(dr, tot, float);
  const f = F();
  const html = shell(t('endOfDay'), `
    <div class="card">
      <div class="row between"><b>${esc(me.username)}</b><span>${date}</span></div>
      <div class="stats">
        <div><b>${money(tot.cash)}</b><span>${t('m_cash')}</span></div>
        <div><b>${money(tot.paynow + tot.transfer)}</b><span>PayNow / ${t('m_transfer')}</span></div>
        <div><b>${money(tot.cheque)}</b><span>${t('m_cheque')}</span></div>
        <div><b>${money(tot.owe)}</b><span>${t('owe')}</span></div>
      </div>
      <div class="muted small">${t('stopsDone', rows.length, rows.length + pending.length)}</div>
      ${pending.length ? `<div class="warn">${t('pendingStops', pending.length)}: ${pending.map(p => esc(p.no)).join(', ')}</div>` : ''}
    </div>

    <h3>${t('countCash')}</h3>
    <div class="card denoms">
      ${DENOMS.map(d => `<div class="denom"><span class="dl">${d.label}</span><span>×</span>
        <input type="number" inputmode="numeric" min="0" step="1" value="${dr.denoms[d.k] || ''}" placeholder="0" data-input="denom" data-k="${d.k}">
        <b id="dt-${d.k}">${money((dr.denoms[d.k] || 0) * d.v)}</b></div>`).join('')}
    </div>

    <h3>${t('expenses')}</h3>
    <div class="card">
      <div class="muted small">${t('expensesHint')}</div>
      ${dr.expenses.map((e, ix) => `<div class="pay"><span class="grow">${esc(e.desc)}</span><b>${money(e.amount)}</b>
        ${e.photo ? `${pimg(e.photo)}` : ''}<button class="link danger" data-act="delExp" data-ix="${ix}">✕</button></div>`).join('')}
      <label>${t('expDesc')}<input value="${esc(f.ed || '')}" data-input="field" data-key="ed"></label>
      <label>${t('amount')}<input type="number" inputmode="decimal" step="0.01" value="${esc(f.ea || '')}" data-input="field" data-key="ea"></label>
      ${photoInput('exp', t('receiptPhoto'), ui.photos?.exp)}
      <button class="btn block" data-act="addExp">+ ${t('addExpense')}</button>
    </div>

    <h3>${t('reconcile')}</h3>
    <div class="card sum" id="eodcalc">${eodCalcHtml(k, float, tot)}</div>
    <label class="card">${t('diffReason')}<textarea rows="3" data-input="reason">${esc(dr.reason)}</textarea></label>
    <button class="btn primary block big" data-act="submit">${t('submitDay')}</button>
  `, { back: '#/stops' });

  const persist = () => S.saveEodDraft(me.username, date, dr);
  return {
    html,
    h: {
      denom(el) {
        dr.denoms[el.dataset.k] = Math.max(0, parseInt(el.value, 10) || 0); persist();
        const d = DENOMS.find(x => x.k === el.dataset.k);
        $('#dt-' + d.k).textContent = money(dr.denoms[d.k] * d.v);
        $('#eodcalc').innerHTML = eodCalcHtml(calcEod(dr, tot, float), float, tot);
      },
      reason(el) { dr.reason = el.value; persist(); },
      addExp() {
        const desc = (F().ed || '').trim(); const amount = r2(parseFloat(F().ea));
        if (!desc) return toast(t('needDesc'), 'err');
        if (!(amount > 0)) return toast(t('badAmount'), 'err');
        if (!ui.photos?.exp) return toast(t('needReceipt'), 'err');
        dr.expenses.push({ desc, amount, photo: S.putPhoto(ui.photos.exp) }); persist();
        S.log('expense', { desc, amount });
        ui.f = {}; ui.photos = {}; render();
      },
      delExp(el) { dr.expenses.splice(+el.dataset.ix, 1); persist(); render(); },
      submit() {
        const kk = calcEod(dr, tot, float);
        if (pending.length && !confirm(t('confirmPending', pending.length))) return;
        if (kk.diff !== 0 && !dr.reason.trim()) return toast(t('needDiffReason'), 'err');
        if (!confirm(t('confirmSubmit'))) return;
        const returns = collectReturns(data.invoices.filter(i => i.date === date));
        const rep = { driver: me.username, date, float, denoms: { ...dr.denoms }, expenses: dr.expenses, reason: dr.reason, ...kk, tot, rows, pending, returns, submittedAt: new Date().toISOString(), locked: true };
        S.saveDayReport(me.username, date, rep);
        S.log('eodSubmit', { date, cash: tot.cash, counted: kk.counted, diff: kk.diff });
        toast(t('submitted'), 'ok'); render();
      },
    },
  };
}

function collectReturns(invoices) {
  const out = [];
  invoices.forEach(i => {
    const st = S.stop(i.no);
    for (const [lid, r] of Object.entries(st.rejections || {})) {
      const l = i.lines.find(x => x.id === lid); if (!l) continue;
      out.push({ key: `${lid}`, driver: S.driverNameFromShipVia(i.shipVia), invoice: i.no, customer: i.customerName, code: l.code, d1: l.d1, d2: l.d2, uom: l.uom, qty: r.qty, reason: r.reason, note: r.note, photo: r.photo, done: st.status === 'done' });
    }
  });
  return out;
}

function viewReport(driver, date) {
  const s = S.session();
  if (s.role !== 'admin' && s.username !== driver) return { html: shell('—', `<div class="empty">${t('noAccess')}</div>`, { back: home() }) };
  const isAdmin = s.role === 'admin';
  const rep = S.dayReport(driver, date);
  const u = S.users().find(x => x.username === driver);
  let body;
  if (!rep) {
    const inv = S.serverInvoices().filter(i => i.shipVia === u?.shipVia);
    const { rows, pending, tot } = eodData(inv, date);
    body = `<div class="warn">${t('notSubmitted')}</div>${reportTable(rows, tot)}
      ${pending.length ? `<h4>${t('notDelivered')}</h4><div>${pending.map(p => esc(p.no + ' ' + p.customer)).join('<br>')}</div>` : ''}`;
  } else {
    const denomRows = DENOMS.filter(d => rep.denoms[d.k]).map(d => `<tr><td>${d.label}</td><td class="n">${rep.denoms[d.k]}</td><td class="n">${money(rep.denoms[d.k] * d.v)}</td></tr>`).join('');
    body = `
      ${reportTable(rep.rows, rep.tot)}
      <div class="grid2 print-2">
        <div><h4>${t('cashCount')}</h4>
          <table class="tbl"><thead><tr><th>${t('denom')}</th><th class="n">${t('qty')}</th><th class="n">${t('amount')}</th></tr></thead>
          <tbody>${denomRows || `<tr><td colspan="3" class="muted">—</td></tr>`}</tbody>
          <tfoot><tr><td colspan="2">${t('countedTotal')}</td><td class="n">${money(rep.counted)}</td></tr></tfoot></table></div>
        <div><h4>${t('reconcile')}</h4>
          <table class="tbl">
            <tr><td>${t('cashCollected')}</td><td class="n">${money(rep.tot.cash)}</td></tr>
            ${rep.expenses.map(e => `<tr><td>${t('lessExpense')}: ${esc(e.desc)} ${e.photo ? `${pimg(e.photo)}` : ''}</td><td class="n">-${money(e.amount)}</td></tr>`).join('')}
            <tr class="strong"><td>${t('expectedCash')}</td><td class="n">${money(rep.expected)}</td></tr>
            <tr><td>${t('countedTotal')}</td><td class="n">${money(rep.counted)}</td></tr>
            <tr><td>${t('lessFloat')}</td><td class="n">-${money(rep.float)}</td></tr>
            <tr class="strong"><td>${t('cashCounted')}</td><td class="n">${money(rep.net)}</td></tr>
            <tr class="strong ${rep.diff ? 'danger' : 'ok'}"><td>${t('difference')}</td><td class="n">${rep.diff > 0 ? '+' : ''}${money(rep.diff)}</td></tr>
          </table>
          ${rep.reason ? `<p><b>${t('reasonLabel')}:</b> ${esc(rep.reason)}</p>` : ''}</div>
      </div>
      ${rep.returns?.length ? `<h4>${t('returnsList')}</h4><table class="tbl"><thead><tr><th>${t('invoiceNo')}</th><th>${t('item')}</th><th class="n">${t('qty')}</th><th>UOM</th><th>${t('reason')}</th></tr></thead>
        <tbody>${rep.returns.map(r => `<tr><td>${esc(r.invoice)}</td><td>${esc(r.d1)}</td><td class="n">${fmtQty(r.qty)}</td><td>${esc(r.uom)}</td><td>${t('reason_' + r.reason)}${r.note ? ' · ' + esc(r.note) : ''}</td></tr>`).join('')}</tbody></table>` : ''}
      ${rep.pending?.length ? `<h4>${t('notDelivered')}</h4><div>${rep.pending.map(p => esc(`${p.no} ${p.customer} (${money(p.total)})`)).join('<br>')}</div>` : ''}
      <p class="muted small">${t('submittedAt', fmtDT(rep.submittedAt))}${rep.locked ? '' : ' · ' + t('unlocked')}</p>`;
  }
  const html = shell(t('dailyReport'), `
    <div class="no-print row gap"><button class="btn" data-act="print">🖨 ${t('print')}</button>
      ${isAdmin && rep?.locked ? `<button class="btn" data-act="unlock">🔓 ${t('unlockDay')}</button>` : ''}</div>
    <div class="doc report">
      <div class="doc-head"><img src="logo.svg" class="doclogo" alt=""><div class="grow"><h2>${COMPANY}</h2></div>
        <div class="doc-title">每日收款报告<br>DAILY COLLECTION REPORT</div></div>
      <div class="kv"><div><span>${t('driver')}</span><b>${esc(driver)}</b></div><div><span>${t('date')}</span><b>${esc(date)}</b></div></div>
      ${body}
    </div>`, { back: isAdmin ? '#/admin' : '#/stops', wide: true });
  return {
    html,
    after: isAdmin ? adminAuto(date) : null,
    h: {
      unlock() {
        if (!confirm(t('confirmUnlock'))) return;
        S.adminUnlock(driver, date).then(() => { S.log('eodUnlock', { driver, date }); toast(t('saved'), 'ok'); render(); })
          .catch(() => toast(t('needInternet'), 'err'));
      },
    },
  };
}
function reportTable(rows, tot) {
  const cell = v => v ? money(v) : '';
  return `<table class="tbl report-tbl"><thead><tr>
      <th>${t('invoiceNo')}</th><th>${t('customer')}</th><th class="n">${t('invTotalShort')}</th><th class="n">${t('returnsShort')}</th><th class="n">${t('cnShort')}</th>
      <th class="n">${t('netDue')}</th><th class="n">${t('m_cash')}</th><th class="n">PayNow</th><th class="n">${t('m_transfer')}</th><th class="n">${t('m_cheque')}</th><th class="n">${t('owe')}</th><th>${t('refShort')}</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${esc(r.no)}</td><td>${esc(r.customer)}</td><td class="n">${money(r.total)}</td><td class="n">${cell(r.returns)}</td>
      <td class="n">${cell(r.cn)}${r.cnNos ? `<div class="small muted">${esc(r.cnNos)}</div>` : ''}</td><td class="n">${money(r.due)}</td><td class="n">${cell(r.cash)}</td><td class="n">${cell(r.paynow)}</td>
      <td class="n">${cell(r.transfer)}</td><td class="n">${cell(r.cheque)}</td><td class="n ${r.owe ? 'danger' : ''}">${cell(r.owe)}</td><td class="small">${esc(r.refs)}</td></tr>`).join('') || `<tr><td colspan="12" class="muted">—</td></tr>`}</tbody>
    <tfoot><tr><td colspan="2">${t('total')}</td><td class="n">${money(tot.total)}</td><td class="n">${money(tot.returns)}</td><td class="n">${money(tot.cn)}</td><td class="n">${money(tot.due)}</td>
      <td class="n">${money(tot.cash)}</td><td class="n">${money(tot.paynow)}</td><td class="n">${money(tot.transfer)}</td><td class="n">${money(tot.cheque)}</td><td class="n">${money(tot.owe)}</td><td></td></tr></tfoot></table>`;
}

// ---------- admin ----------
const adminDate = () => sessionStorage.getItem('chs.adate') || S.dayStr(0);
function evText(e) {
  const p = [t('ev_' + e.type)];
  if (e.invoice) p.push(e.invoice);
  switch (e.type) {
    case 'complete': p.push(`${t('paid')} ${money(e.paid)}`, `${t('owe')} ${money(e.owe)}`); break;
    case 'payment': case 'paymentRemove': p.push(`${t('m_' + e.method)} ${money(e.amount)}${e.ref ? ' ' + e.ref : ''}`); break;
    case 'reject': p.push(`${e.desc} × ${e.qty} ${e.uom} (${t('reason_' + e.reason)})`); break;
    case 'cnApply': case 'cnRemove': p.push(`${e.cn} ${money(e.amount)}`); break;
    case 'whatsapp': case 'email': p.push(`${e.doc === 'dn' ? t('dn') : t('receipt')} → ${e.to}`); break;
    case 'expense': p.push(`${e.desc} ${money(e.amount)}`); break;
    case 'eodSubmit': p.push(`${t('m_cash')} ${money(e.cash)} · ${t('difference')} ${money(e.diff)}`); break;
    case 'passwordReset': p.push(e.target); break;
    case 'eodUnlock': p.push(`${e.driver} ${e.date}`); break;
    case 'refresh': p.push(`${e.count}`); break;
  }
  return p.map(esc).join(' · ');
}

function adminAuto(date) {
  return () => {
    if (ui.pulled === date) return;
    ui.pulled = date;
    S.adminPull(date).then(() => render()).catch(() => toast(t('needInternet'), 'err'));
  };
}

function viewAdmin() {
  const date = adminDate();
  const inv = S.serverInvoices().filter(i => i.date === date);
  const drivers = S.users().filter(u => u.role === 'driver');
  const evs = S.events();
  const cards = drivers.map(d => {
    const mine = inv.filter(i => i.shipVia === d.shipVia);
    const { rows, tot } = eodData(mine, date);
    const last = evs.filter(e => e.user === d.username).pop();
    const rep = S.dayReport(d.username, date);
    return `<div class="card driver">
      <div class="row between"><b class="big">${esc(d.username)}</b><span class="badge ${rep?.locked ? 'paid' : 'pending'}">${rep?.locked ? t('eodDone') : t('eodNotYet')}</span></div>
      <div class="muted small">${d.code ? esc(d.code) + ' · ' : ''}Ship Via: ${esc(d.shipVia)}${d.phone ? ` · <a href="tel:${esc(telNo(d.phone))}">${esc(d.phone)}</a>` : ''}${d.mustChange ? ' · ' + t('tempPw') : ''}</div>
      <div class="stats">
        <div><b>${rows.length}/${mine.length}</b><span>${t('delivered')}</span></div>
        <div><b>${money(tot.cash)}</b><span>${t('m_cash')}</span></div>
        <div><b>${money(tot.paynow + tot.transfer + tot.cheque)}</b><span>${t('nonCash')}</span></div>
        <div><b>${money(tot.owe)}</b><span>${t('owe')}</span></div>
      </div>
      <div class="small">${last ? `${t('lastActivity')}: ${fmtDT(last.ts)} · ${evText(last)}<br>${gpsCell(last)}` : `<span class="muted">${t('noActivity')}</span>`}</div>
      <div class="row wrap gap">
        <a class="btn small" href="#/admin/driver/${encodeURIComponent(d.username)}">📋 ${t('activity')}</a>
        <a class="btn small" href="#/report/${encodeURIComponent(d.username)}/${date}">🧾 ${t('dailyReport')}</a>
        <button class="btn small" data-act="resetPw" data-u="${esc(d.username)}">🔑 ${t('resetPw')}</button>
      </div>
    </div>`;
  }).join('');
  const html = shell(t('adminTitle'), `
    <div class="card row wrap gap between">
      <label class="inline">${t('date')} <input type="date" value="${date}" data-change="adate"></label>
      <a class="btn" href="#/admin/returns/${date}">↩ ${t('returnsList')}</a>
      <button class="btn" data-act="reload">⟳ ${t('refresh')}</button>
    </div>
    <div class="grid-cards">${cards || `<div class="empty">${t('noDrivers')}</div>`}</div>
    <h3>${t('settings')}</h3>
    <div class="card">
      <label>${t('floatAmount')}<input id="float" type="number" step="0.01" min="0" value="${S.settings().float || 0}"></label>
      <button class="btn" data-act="saveFloat">${t('save')}</button>
      <p class="muted small">${t('autoDrivers')}</p>
      <p class="muted small">${t('demoNote')}</p>
      <button class="btn small" data-act="myPw">${t('changePw')}</button>
    </div>`, { wide: true });
  return {
    html,
    after: adminAuto(date),
    h: {
      adate(el) { sessionStorage.setItem('chs.adate', el.value || S.dayStr(0)); render(); },
      reload() { ui.pulled = null; render(); },
      async resetPw(el) {
        const u = el.dataset.u;
        const np = prompt(t('newTempPw', u), String(Math.floor(100000 + Math.random() * 900000)));
        if (np === null) return;
        if (np.length < 4) return toast(t('pwTooShort'), 'err');
        try { await S.adminResetPassword(u, np); } catch { return toast(t('needInternet'), 'err'); }
        S.log('passwordReset', { target: u });
        alert(t('pwResetDone', u, np)); render();
      },
      saveFloat() {
        S.saveSettings({ ...S.settings(), float: r2(parseFloat($('#float').value) || 0) })
          .then(() => { S.log('settings', {}); toast(t('saved'), 'ok'); }).catch(() => toast(t('needInternet'), 'err'));
      },
      myPw() { go('#/password'); },
    },
  };
}

function viewAdminDriver(name) {
  const date = adminDate();
  const evs = S.events().filter(e => e.user === name && S.localDate(e.ts) === date).reverse();
  const html = shell(`${name} · ${t('activity')}`, `
    <div class="card row gap"><label class="inline">${t('date')} <input type="date" value="${date}" data-change="adate"></label></div>
    <div class="card"><table class="tbl"><thead><tr><th>${t('time')}</th><th>${t('action')}</th><th>${t('location')}</th><th>${t('syncCol')}</th></tr></thead>
      <tbody>${evs.map(e => `<tr><td>${fmtTime(e.ts)}</td><td>${evText(e)}</td><td>${gpsCell(e)}</td><td>${e.synced ? '✓' : '…'}</td></tr>`).join('') || `<tr><td colspan="4" class="muted">${t('noActivity')}</td></tr>`}</tbody></table></div>
  `, { back: '#/admin', wide: true });
  return { html, after: adminAuto(date), h: { adate(el) { sessionStorage.setItem('chs.adate', el.value || S.dayStr(0)); render(); } } };
}

function viewReturns(date) {
  const list = collectReturns(S.serverInvoices().filter(i => i.date === date));
  const chk = S.returnChecks(date);
  const groups = new Map();
  list.forEach(r => { const k = r.code + '|' + r.uom; if (!groups.has(k)) groups.set(k, { code: r.code, d1: r.d1, uom: r.uom, qty: 0, rows: [] }); const g = groups.get(k); g.qty = r2(g.qty + r.qty); g.rows.push(r); });
  const rowsHtml = [...groups.values()].map(g => `
    <tr class="grp"><td><b>${esc(g.d1)}</b><div class="small muted">${esc(g.code)}</div></td><td>${esc(g.uom)}</td><td class="n"><b>${fmtQty(g.qty)}</b></td><td colspan="2"></td></tr>
    ${g.rows.map(r => `<tr class="sub"><td>↳ ${esc(r.driver)} · ${esc(r.invoice)} · ${esc(r.customer)}</td><td></td><td class="n">${fmtQty(r.qty)}</td>
      <td>${t('reason_' + r.reason)}${r.note ? ' · ' + esc(r.note) : ''} ${r.photo ? `${pimg(r.photo)}` : ''}</td>
      <td class="c"><input type="checkbox" ${chk[r.key] ? 'checked' : ''} data-change="chk" data-k="${esc(r.key)}"></td></tr>`).join('')}`).join('');
  const html = shell(t('returnsList'), `
    <div class="no-print card row wrap gap between">
      <label class="inline">${t('date')} <input type="date" value="${date}" data-change="rdate"></label>
      <button class="btn" data-act="print">🖨 ${t('print')}</button></div>
    <div class="doc">
      <div class="doc-head"><img src="logo.svg" class="doclogo" alt=""><div class="grow"><h2>${COMPANY}</h2></div><div class="doc-title">退货清单<br>RETURNS FOR INBOUND</div></div>
      <div class="kv"><div><span>${t('date')}</span><b>${date}</b></div><div><span>${t('lines')}</span><b>${list.length}</b></div></div>
      <table class="tbl"><thead><tr><th>${t('item')}</th><th>UOM</th><th class="n">${t('qty')}</th><th>${t('reason')}</th><th class="c">${t('received')}</th></tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="5" class="muted">${t('noReturns')}</td></tr>`}</tbody></table>
      <div class="sigbox"><div>${t('checkedBy')} ____________________</div></div>
    </div>`, { back: '#/admin', wide: true });
  return {
    html,
    after: adminAuto(date),
    h: {
      rdate(el) { go('#/admin/returns/' + (el.value || S.dayStr(0))); },
      chk(el) {
        S.setReturnCheck(date, el.dataset.k, el.checked).then(() => S.log('returnCheck', { line: el.dataset.k, checked: el.checked }))
          .catch(() => { el.checked = !el.checked; toast(t('needInternet'), 'err'); });
      },
    },
  };
}

// ---------- router ----------
const home = () => S.session()?.role === 'admin' ? '#/admin' : '#/stops';
const ROUTES = [
  [/^#\/login$/, viewLogin, null],
  [/^#\/password$/, viewPassword, 'any'],
  [/^#\/stops$/, viewStops, 'driver'],
  [/^#\/stop\/(.+)$/, viewStop, 'driver'],
  [/^#\/eod$/, viewEod, 'driver'],
  [/^#\/report\/([^/]+)\/(\d{4}-\d{2}-\d{2})$/, viewReport, 'any'],
  [/^#\/doc\/(dn|rc)\/(.+)$/, viewDoc, 'any'],
  [/^#\/admin$/, viewAdmin, 'admin'],
  [/^#\/admin\/driver\/(.+)$/, viewAdminDriver, 'admin'],
  [/^#\/admin\/returns\/(\d{4}-\d{2}-\d{2})$/, viewReturns, 'admin'],
];
function render() {
  const hash = location.hash || '#/login';
  const s = S.session();
  if (hash !== lastRoute) { ui = {}; lastRoute = hash; window.scrollTo(0, 0); }
  for (const [re, view, need] of ROUTES) {
    const m = hash.match(re); if (!m) continue;
    if (need && !s) return go('#/login');
    if (s && s.mustChange && view !== viewPassword) return go('#/password');
    if (need === 'driver' && s.role !== 'driver') return go(home());
    if (need === 'admin' && s.role !== 'admin') return go(home());
    if (view === viewLogin && s) return go(home());
    const v = view(...m.slice(1).map(decodeURIComponent));
    H = v.h || {};
    document.title = 'CHS Driver';
    $app.innerHTML = v.html;
    v.after && v.after();
    hydratePhotos();
    return;
  }
  go(s ? home() : '#/login');
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const fn = H[el.dataset.act] || COMMON_H[el.dataset.act]; if (!fn) return;
  if (el.tagName === 'BUTTON') e.preventDefault();
  fn(el, e);
});
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (!el) return; const fn = H[el.dataset.change] || COMMON_H[el.dataset.change]; fn && fn(el, e); });
document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (!el) return; const fn = H[el.dataset.input] || COMMON_H[el.dataset.input]; fn && fn(el, e); });
document.addEventListener('submit', e => e.preventDefault());
window.addEventListener('hashchange', render);
window.addEventListener('chs:installable', () => { const c = document.querySelector('.card.install'); if (c) c.outerHTML = installCard(); });
window.addEventListener('chs:sync', updateSync);
window.addEventListener('online', () => { S.sync(); toast(t('backOnline'), 'ok'); });
window.addEventListener('offline', () => { updateSync(); toast(t('nowOffline'), 'warn'); });

window.addEventListener('chs:expired', () => { toast(t('sessionExpired'), 'warn'); go('#/login'); });
render();
