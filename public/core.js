// PokitBio Mobile Shop Management — core: storage, sync, business logic. Developed by PokitBio.
'use strict';
const METHODS = { cash: 'Cash', bank: 'Bank', jazzcash: 'JazzCash', easypaisa: 'Easypaisa' };
const ROLE_LABEL = { owner: 'Owner', manager: 'Manager', accounts: 'Accounts', repairer: 'Repairer' };
const KIND_LABEL = { phone: 'Mobile phone', accessory: 'Accessory', part: 'Spare part' };
const PART_CATS = ['LCD / Screen', 'Battery', 'Charging port / flex', 'Back glass / housing', 'Camera', 'Speaker / mic', 'Buttons / flex', 'IC / board parts', 'Tools & machines', 'Other'];
const ACC_CATS = ['Charger / cable', 'Handsfree / earbuds', 'Cover / case', 'Glass protector', 'Power bank', 'Other'];
const priceFor = (p, level) => p ? (level === 'wholesale' && num(p.wprice) ? num(p.wprice) : num(p.price)) : 0;
const REPAIR_STATUS = { received: 'Received', in_progress: 'In repair', ready: 'Ready', delivered: 'Delivered', returned: 'Returned (not fixed)' };
const EXP_CATS = ['Rent', 'Salaries', 'Electricity', 'Internet / Phone', 'Tea / Food', 'Transport', 'Shop maintenance', 'Marketing', 'Outside repair', 'Other'];

// ---------- small helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : 0; };
const money = n => 'Rs ' + Math.round(num(n)).toLocaleString('en-PK');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2));
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${+d} ${MONTHS[+m - 1]} ${y}`; };
const fmtTime = ts => { if (!ts) return ''; const d = new Date(ts); return fmtDate(new Date(ts - d.getTimezoneOffset() * 60000).toISOString()) + ' ' + d.toTimeString().slice(0, 5); };
const pad = (n, w = 4) => String(n).padStart(w, '0');
const pname = p => p ? [p.brand, p.model, p.variant].filter(Boolean).join(' ') : '(deleted item)';
const cleanImei = s => String(s || '').replace(/\s+/g, '').toUpperCase();

// ---------- local database (IndexedDB) ----------
const idb = {
  db: null,
  open() { return new Promise((res, rej) => { const r = indexedDB.open('mobile-parts-shop', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { this.db = r.result; res(); }; r.onerror = () => rej(r.error); }); },
  get(k) { return new Promise(res => { try { const q = this.db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); } catch { res(undefined); } }); },
  set(k, v) { return new Promise(res => { try { const tx = this.db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => res(); } catch { res(); } }); },
};

// ---------- app state ----------
const S = {
  token: localStorage.getItem('mb_token') || '',
  user: JSON.parse(localStorage.getItem('mb_user') || 'null'),
  users: [], events: [], outbox: [], seq: 0, st: null,
  view: 'home', online: navigator.onLine, syncing: false, lastSync: 0,
  ui: {}, cart: null,
};
// Shop name shown everywhere; the owner can edit it in Settings.
const shopName = () => (S.st && S.st.settings.shop) || S.cfgShop || 'PokitBio Mobile Shop Management';
// Name from the server's SHOP_NAME. The old 'mb_shop' browser cache is dropped so a previous shop's name never shows again.
try { localStorage.removeItem('mb_shop'); } catch { }
S.cfgShop = '';
const role = () => S.user ? S.user.role : '';
const is = (...r) => r.includes(role());
const canProfit = () => is('owner', 'accounts');
const canSell = () => is('owner', 'manager');
const canMoney = () => is('owner', 'manager', 'accounts');

async function api(method, url, body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.token }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch { }
  if (!r.ok) { const e = new Error(j.error || ('Error ' + r.status)); e.status = r.status; throw e; }
  return j;
}

function toast(msg, err) {
  const d = document.createElement('div'); d.textContent = msg; if (err) d.className = 'e';
  $('#toast').appendChild(d); setTimeout(() => d.remove(), err ? 5000 : 2600);
}

// ---------- writing records (works offline) ----------
async function emit(type, data) {
  const ev = { id: uid(), type, data, ts: Date.now(), user_id: S.user.id, user_name: S.user.name };
  S.outbox.push(ev);
  await idb.set('outbox', S.outbox);
  rebuild();
  setTimeout(sync, 50);
  return ev;
}
async function emitMany(list) {
  for (const [type, data] of list) S.outbox.push({ id: uid(), type, data, ts: Date.now(), user_id: S.user.id, user_name: S.user.name });
  await idb.set('outbox', S.outbox);
  rebuild(); setTimeout(sync, 50);
}

async function sync(force) {
  if (S.syncing || !S.token) return;
  S.syncing = true; paintSync();
  let changed = false;
  try {
    while (S.outbox.length) {
      const batch = S.outbox.slice(0, 200);
      const r = await api('POST', '/api/events', { events: batch.map(({ id, type, data, ts }) => ({ id, type, data, ts })) });
      const done = new Set([...r.accepted, ...r.rejected.map(x => x.id)]);
      if (r.rejected.length) toast('Not saved: ' + r.rejected[0].reason, true);
      S.outbox = S.outbox.filter(e => !done.has(e.id));
      await idb.set('outbox', S.outbox);
      if (!done.size) break;
    }
    let more = true;
    while (more) {
      const r = await api('GET', '/api/events?after=' + S.seq);
      for (const e of r.events) { S.events.push(e); S.seq = e.seq; }
      if (r.events.length) changed = true;
      more = r.more;
    }
    if (changed) { await idb.set('events', S.events); await idb.set('seq', S.seq); }
    if (force || !S.users.length || Date.now() - S.lastSync > 60000) {
      const u = await api('GET', '/api/users'); S.users = u.users; await idb.set('users', S.users);
      const me = S.users.find(x => x.id === S.user.id);
      if (me && (me.role !== S.user.role || me.name !== S.user.name)) { S.user = me; localStorage.setItem('mb_user', JSON.stringify(me)); changed = true; }
    }
    S.online = true; S.lastSync = Date.now();
  } catch (e) {
    if (e.status === 401) { S.syncing = false; return logout(e.message); }
    S.online = false;
  }
  S.syncing = false;
  if (changed) { rebuild(true); }
  paintSync();
}

// ---------- business logic: build current state from all records ----------
function reduce(evs) {
  const st = {
    settings: { shop: '', address: '', phone: '', terms: 'Sold items are checked in front of the customer.\nWarranty as written on the invoice. No warranty on water damage, broken screens or opened sets.', warranty: '7 days checking warranty', printMode: 'a4' },
    products: {}, units: {}, parties: {}, sales: {}, purchases: {}, payments: {}, expenses: {}, repairs: {}, returns: {}, preturns: {}, defect: {},
    ledger: {}, cash: [], qty: {}, avg: {}, moves: {}, nums: { INV: 0, PUR: 0, UP: 0, JOB: 0, RCV: 0, SR: 0, PR: 0 },
  };
  const ledger = (pid, en) => { if (!pid) return; (st.ledger[pid] = st.ledger[pid] || []).push(en); };
  const cash = (m, amt, date, desc, ref, kind) => { if (!amt) return; st.cash.push({ m: METHODS[m] ? m : 'cash', amt, date, desc, ref, kind }); };
  const qty = (pid, n, cost, date, desc, ref) => {
    const cur = st.qty[pid] || 0;
    if (n > 0 && cost != null) { const base = Math.max(cur, 0); st.avg[pid] = (base + n) > 0 ? ((st.avg[pid] || 0) * base + cost * n) / (base + n) : cost; }
    st.qty[pid] = cur + n;
    (st.moves[pid] = st.moves[pid] || []).push({ date, n, desc, ref });
  };
  const hist = (u, date, text, ref) => { u.hist.push({ date, text, ref }); };
  const seeNum = no => { const m = String(no || '').match(/^([A-Z]+)-(\d+)$/); if (m && st.nums[m[1]] != null) st.nums[m[1]] = Math.max(st.nums[m[1]], +m[2]); };
  const partyName = id => st.parties[id] ? st.parties[id].name : '';

  for (const e of evs) {
    const d = e.data || {}; const by = e.user_name; const pending = !e.seq;
    switch (e.type) {
      case 'settings.set': Object.assign(st.settings, d); break;
      case 'product.add': st.products[d.id] = { kind: 'phone', price: 0, min: 0, ...d, by }; break;
      case 'product.update': if (st.products[d.id]) Object.assign(st.products[d.id], d); break;
      case 'party.add':
        st.parties[d.id] = { ...d, by };
        if (num(d.opening)) ledger(d.id, { date: d.date || e.ts && new Date(e.ts).toISOString().slice(0, 10), ref: 'Opening', desc: 'Opening balance', dr: num(d.opening) > 0 ? num(d.opening) : 0, cr: num(d.opening) < 0 ? -num(d.opening) : 0 });
        break;
      case 'party.update': if (st.parties[d.id]) Object.assign(st.parties[d.id], d); break;

      case 'purchase.add': {
        seeNum(d.no);
        let total = 0;
        const items = (d.items || []).map(it => {
          const p = st.products[it.product_id];
          if (p && p.kind === 'phone') {
            const ims = (it.imeis || []).filter(x => x.imei);
            for (const x of ims) {
              const im = cleanImei(x.imei);
              const old = st.units[im];
              const u = { imei: im, imei2: cleanImei(x.imei2), color: x.color || '', product_id: it.product_id, cost: num(it.cost), price: num(it.price) || (p.price || 0), condition: it.condition || 'new', notes: it.notes || x.notes || '', details: it.details || null, status: 'in_stock', purchase_id: d.id, date: d.date, hist: old ? old.hist : [] };
              st.units[im] = u;
              hist(u, d.date, (d.mode === 'used' ? 'Bought used from ' + (d.seller && d.seller.name || 'customer') : 'Purchased from ' + (partyName(d.party_id) || 'supplier')) + ' for ' + money(it.cost), d.no);
            }
            total += num(it.cost) * ims.length;
            return { ...it, count: ims.length };
          } else {
            qty(it.product_id, num(it.qty), num(it.cost), d.date, 'Purchase ' + d.no, d.no);
            total += num(it.cost) * num(it.qty);
            return { ...it, count: num(it.qty) };
          }
        });
        total = Math.round(total * 100) / 100;
        const pur = st.purchases[d.id] = { ...d, items, total, by, pending, at: e.ts };
        const who = d.mode === 'used' ? 'Used phone from ' + (d.seller && d.seller.name || 'customer') : 'Purchase from ' + (partyName(d.party_id) || 'supplier');
        cash(d.method, -num(d.paid), d.date, who, d.no, d.mode === 'used' ? 'used-buy' : 'purchase');
        if (d.party_id) { ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Purchase (' + items.reduce((a, b) => a + b.count, 0) + ' items)', dr: 0, cr: total }); if (num(d.paid)) ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Paid on purchase (' + (METHODS[d.method] || 'Cash') + ')', dr: num(d.paid), cr: 0 }); }
        pur.due = total - num(d.paid);
        break;
      }
      case 'purchase.void': {
        const p = st.purchases[d.id]; if (!p || p.void) break;
        p.void = true; p.voidReason = d.reason;
        for (const it of p.items) {
          const pr = st.products[it.product_id];
          if (pr && pr.kind === 'phone') for (const x of it.imeis || []) { const u = st.units[cleanImei(x.imei)]; if (u && u.purchase_id === p.id && u.status === 'in_stock') { u.status = 'void'; hist(u, d.date || today(), 'Purchase cancelled', p.no); } }
          else qty(it.product_id, -num(it.qty), null, d.date || p.date, 'Cancelled ' + p.no, p.no);
        }
        cash(p.method, num(p.paid), d.date || p.date, 'Cancelled ' + p.no, p.no, 'void');
        if (p.party_id) ledger(p.party_id, { date: d.date || p.date, ref: p.no, desc: 'Purchase cancelled', dr: p.total - num(p.paid), cr: 0 });
        break;
      }

      case 'sale.add': {
        seeNum(d.no);
        let sub = 0, cost = 0;
        const items = (d.items || []).map(it => {
          if (it.t === 'unit') {
            const im = cleanImei(it.imei); const u = st.units[im];
            const c = u ? u.cost : 0;
            if (u) { if (u.status !== 'in_stock') u.conflict = true; u.status = 'sold'; u.sale_id = d.id; u.sold_price = num(it.price); hist(u, d.date, 'Sold to ' + (partyName(d.party_id) || (d.walkin && d.walkin.name) || 'walk-in') + ' for ' + money(it.price), d.no); }
            sub += num(it.price); cost += c;
            return { ...it, imei: im, product_id: u ? u.product_id : it.product_id, cost: c, condition: u ? u.condition : '', imei2: u ? u.imei2 : '', color: u ? u.color : '' };
          } else {
            const c = (st.avg[it.product_id] || 0) * num(it.qty);
            qty(it.product_id, -num(it.qty), null, d.date, 'Sale ' + d.no, d.no);
            sub += num(it.price) * num(it.qty); cost += c;
            return { ...it, cost: c };
          }
        });
        let ti = null;
        if (d.tradein && cleanImei(d.tradein.imei)) {
          const im = cleanImei(d.tradein.imei); const old = st.units[im];
          const u = { imei: im, imei2: cleanImei(d.tradein.imei2), color: d.tradein.color || '', product_id: d.tradein.product_id, cost: num(d.tradein.value), price: num(d.tradein.price) || 0, condition: 'used', notes: d.tradein.notes || '', status: 'in_stock', purchase_id: d.id, tradein: true, date: d.date, hist: old ? old.hist : [] };
          st.units[im] = u; hist(u, d.date, 'Taken in exchange from ' + (partyName(d.party_id) || (d.walkin && d.walkin.name) || 'customer') + ' for ' + money(d.tradein.value), d.no);
          ti = { ...d.tradein, imei: im, value: num(d.tradein.value) };
        }
        const total = Math.round((sub - num(d.discount)) * 100) / 100;
        const tiv = ti ? ti.value : 0;
        const s = st.sales[d.id] = { ...d, items, tradein: ti, sub, total, cost, profit: total - cost, due: total - tiv - num(d.paid), by, pending, at: e.ts };
        cash(d.method, num(d.paid), d.date, 'Sale ' + d.no + ' — ' + (partyName(d.party_id) || (d.walkin && d.walkin.name) || 'Walk-in'), d.no, 'sale');
        if (d.party_id) {
          ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Sale invoice', dr: total, cr: 0 });
          if (tiv) ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Phone taken in exchange', dr: 0, cr: tiv });
          if (num(d.paid)) ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Paid on invoice (' + (METHODS[d.method] || 'Cash') + ')', dr: 0, cr: num(d.paid) });
        }
        break;
      }
      case 'sale.void': {
        const s = st.sales[d.id]; if (!s || s.void) break;
        s.void = true; s.voidReason = d.reason;
        const dt = d.date || today();
        for (const it of s.items) {
          if (it.t === 'unit') { const u = st.units[it.imei]; if (u && u.sale_id === s.id) { u.status = 'in_stock'; delete u.sale_id; hist(u, dt, 'Returned / invoice cancelled', s.no); } }
          else qty(it.product_id, num(it.qty), st.avg[it.product_id] || 0, dt, 'Cancelled ' + s.no, s.no);
        }
        if (s.tradein) { const u = st.units[s.tradein.imei]; if (u && u.purchase_id === s.id && u.status === 'in_stock') { u.status = 'void'; hist(u, dt, 'Exchange cancelled', s.no); } }
        cash(s.method, -num(s.paid), dt, 'Cancelled ' + s.no, s.no, 'void');
        if (s.party_id) ledger(s.party_id, { date: dt, ref: s.no, desc: 'Invoice cancelled', dr: 0, cr: s.total - (s.tradein ? s.tradein.value : 0) - num(s.paid) });
        break;
      }

      case 'payment.add': {
        seeNum(d.no);
        st.payments[d.id] = { ...d, by, pending, at: e.ts };
        const nm = partyName(d.party_id);
        if (d.dir === 'in') { cash(d.method, num(d.amount), d.date, 'Received from ' + nm + (d.note ? ' — ' + d.note : ''), d.no, 'pay-in'); ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Payment received (' + (METHODS[d.method] || 'Cash') + ')' + (d.note ? ' — ' + d.note : ''), dr: 0, cr: num(d.amount) }); }
        else { cash(d.method, -num(d.amount), d.date, 'Paid to ' + nm + (d.note ? ' — ' + d.note : ''), d.no, 'pay-out'); ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Payment given (' + (METHODS[d.method] || 'Cash') + ')' + (d.note ? ' — ' + d.note : ''), dr: num(d.amount), cr: 0 }); }
        break;
      }
      case 'payment.void': {
        const p = st.payments[d.id]; if (!p || p.void) break; p.void = true;
        if (p.dir === 'in') { cash(p.method, -num(p.amount), d.date || p.date, 'Cancelled ' + p.no, p.no, 'void'); ledger(p.party_id, { date: d.date || p.date, ref: p.no, desc: 'Payment cancelled', dr: num(p.amount), cr: 0 }); }
        else { cash(p.method, num(p.amount), d.date || p.date, 'Cancelled ' + p.no, p.no, 'void'); ledger(p.party_id, { date: d.date || p.date, ref: p.no, desc: 'Payment cancelled', dr: 0, cr: num(p.amount) }); }
        break;
      }
      case 'expense.add': st.expenses[d.id] = { ...d, by, pending, at: e.ts }; cash(d.method, -num(d.amount), d.date, 'Expense: ' + d.cat + (d.note ? ' — ' + d.note : ''), 'EXP', 'expense'); break;
      case 'expense.void': { const x = st.expenses[d.id]; if (!x || x.void) break; x.void = true; cash(x.method, num(x.amount), d.date || x.date, 'Cancelled expense: ' + x.cat, 'EXP', 'void'); break; }
      case 'account.opening': cash(d.method, num(d.amount), d.date, d.note || 'Opening balance / adjustment', 'ADJ', 'adjust'); break;
      case 'account.transfer': cash(d.from, -num(d.amount), d.date, 'Transfer to ' + METHODS[d.to] + (d.note ? ' — ' + d.note : ''), 'TRF', 'transfer'); cash(d.to, num(d.amount), d.date, 'Transfer from ' + METHODS[d.from] + (d.note ? ' — ' + d.note : ''), 'TRF', 'transfer'); break;

      case 'stock.adjust': qty(d.product_id, num(d.qty), d.qty > 0 ? (d.cost != null ? num(d.cost) : (st.avg[d.product_id] || 0)) : null, d.date, 'Adjustment: ' + (d.reason || ''), 'ADJ'); break;
      case 'unit.update': {
        const u = st.units[cleanImei(d.imei)]; if (!u) break;
        if (d.price != null) u.price = num(d.price);
        if (d.notes != null) u.notes = d.notes;
        if (d.status && d.status !== u.status) { hist(u, d.date || today(), { in_stock: 'Back in stock', returned: 'Returned to supplier', lost: 'Marked lost / damaged', faulty: 'Marked faulty' }[d.status] + (d.reason ? ' — ' + d.reason : ''), ''); u.status = d.status; }
        break;
      }

      // ---- returns & faulty stock (wholesale parts) ----
      case 'sale.return': {
        seeNum(d.no);
        let value = 0, cost = 0;
        const who = partyName(d.party_id) || (d.walkin && d.walkin.name) || 'customer';
        const items = (d.items || []).map(it => {
          const faulty = it.cond === 'faulty';
          if (it.t === 'unit') {
            const im = cleanImei(it.imei); const u = st.units[im]; const c = u ? u.cost : 0;
            if (u) { u.status = faulty ? 'faulty' : 'in_stock'; delete u.sale_id; hist(u, d.date, 'Returned by ' + who + (faulty ? ' (faulty)' : '') + ' — ' + money(it.price), d.no); }
            value += num(it.price); cost += c;
            return { ...it, imei: im, product_id: u ? u.product_id : it.product_id, cost: c };
          }
          const n = num(it.qty), c = (st.avg[it.product_id] || 0) * n;
          if (faulty) { st.defect[it.product_id] = (st.defect[it.product_id] || 0) + n; (st.moves[it.product_id] = st.moves[it.product_id] || []).push({ date: d.date, n: 0, desc: n + ' faulty returned by ' + who + ' (' + d.no + ')', ref: d.no }); }
          else qty(it.product_id, n, st.avg[it.product_id] || 0, d.date, 'Returned by ' + who, d.no);
          value += num(it.price) * n; cost += c;
          return { ...it, cost: c };
        });
        st.returns[d.id] = { ...d, items, value, cost, by, pending, at: e.ts };
        if (num(d.refund)) cash(d.method, -num(d.refund), d.date, 'Refund on return ' + d.no + ' — ' + who, d.no, 'refund');
        if (d.party_id) { ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Goods returned', dr: 0, cr: value }); if (num(d.refund)) ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Refund given (' + (METHODS[d.method] || 'Cash') + ')', dr: num(d.refund), cr: 0 }); }
        break;
      }
      case 'purchase.return': {
        seeNum(d.no);
        let value = 0;
        const sup = partyName(d.party_id) || 'supplier';
        const items = (d.items || []).map(it => {
          if (it.t === 'unit') {
            const im = cleanImei(it.imei); const u = st.units[im];
            if (u) { u.status = 'returned'; hist(u, d.date, 'Returned to ' + sup + ' for ' + money(it.cost), d.no); }
            value += num(it.cost); return { ...it, imei: im, product_id: u ? u.product_id : it.product_id };
          }
          const n = num(it.qty);
          if (it.from === 'faulty') { st.defect[it.product_id] = (st.defect[it.product_id] || 0) - n; (st.moves[it.product_id] = st.moves[it.product_id] || []).push({ date: d.date, n: 0, desc: n + ' faulty returned to ' + sup + ' (' + d.no + ')', ref: d.no }); }
          else qty(it.product_id, -n, null, d.date, 'Returned to ' + sup, d.no);
          value += num(it.cost) * n; return it;
        });
        st.preturns[d.id] = { ...d, items, value, by, pending, at: e.ts };
        if (num(d.refund)) cash(d.method, num(d.refund), d.date, 'Refund from ' + sup + ' on ' + d.no, d.no, 'refund');
        if (d.party_id) { ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Goods returned to supplier', dr: value, cr: 0 }); if (num(d.refund)) ledger(d.party_id, { date: d.date, ref: d.no, desc: 'Refund received (' + (METHODS[d.method] || 'Cash') + ')', dr: 0, cr: num(d.refund) }); }
        break;
      }
      case 'stock.defect': {
        const n = num(d.qty), pid = d.product_id;
        if (d.action === 'mark') { qty(pid, -n, null, d.date, 'Moved to faulty: ' + (d.reason || ''), 'FLT'); st.defect[pid] = (st.defect[pid] || 0) + n; }
        else if (d.action === 'fix') { st.defect[pid] = (st.defect[pid] || 0) - n; qty(pid, n, st.avg[pid] || 0, d.date, 'Faulty checked OK / repaired: ' + (d.reason || ''), 'FLT'); }
        else if (d.action === 'scrap') { st.defect[pid] = (st.defect[pid] || 0) - n; (st.moves[pid] = st.moves[pid] || []).push({ date: d.date, n: 0, desc: n + ' faulty scrapped: ' + (d.reason || ''), ref: 'FLT' }); }
        break;
      }

      case 'repair.add': {
        seeNum(d.no);
        st.repairs[d.id] = { ...d, status: 'received', parts: [], bills: [], comebacks: 0, comebackLog: [], done_by: '', charge: 0, paid: 0, log: [{ at: e.ts, by, text: 'Job received' }], by, pending, at: e.ts };
        if (num(d.advance)) cash(d.method, num(d.advance), d.date, 'Repair advance ' + d.no + ' — ' + d.name, d.no, 'repair');
        break;
      }
      case 'repair.update': {
        const r = st.repairs[d.id]; if (!r) break;
        if (d.cantfix !== undefined) r.cantFix = !!d.cantfix;
        if (d.status && d.status !== r.status) {
          r.status = d.status; r.log.push({ at: e.ts, by, text: d.status === 'ready' ? (r.cantFix ? 'Could not fix — ready to return' : 'Work completed — ready') : 'Status: ' + REPAIR_STATUS[d.status] });
          if (d.status === 'ready') { r.done_by = r.assigned_to || e.user_id || ''; r.doneAt = e.ts ? new Date(e.ts).toISOString().slice(0, 10) : today(); }
        }
        if (d.assigned_to !== undefined && d.assigned_to !== r.assigned_to) { r.assigned_to = d.assigned_to; const u = S.users.find(x => x.id === d.assigned_to); r.log.push({ at: e.ts, by, text: 'Assigned to ' + (u ? u.name : 'nobody') }); }
        if (d.estimate != null && num(d.estimate) !== num(r.estimate)) { r.estimate = num(d.estimate); r.log.push({ at: e.ts, by, text: 'Estimate: ' + money(d.estimate) }); }
        if (d.note) r.log.push({ at: e.ts, by, text: d.note });
        for (const p of d.parts || []) {
          const c = (st.avg[p.product_id] || 0) * num(p.qty);
          qty(p.product_id, -num(p.qty), null, e.ts ? new Date(e.ts).toISOString().slice(0, 10) : today(), 'Used in repair ' + r.no, r.no);
          r.parts.push({ ...p, cost: c });
          r.log.push({ at: e.ts, by, text: 'Part used: ' + num(p.qty) + ' × ' + pname(st.products[p.product_id]) });
        }
        break;
      }
      case 'repair.comeback': {
        const r = st.repairs[d.id]; if (!r || !['delivered', 'returned'].includes(r.status)) break;
        const tech = d.assigned_to || r.done_by || r.assigned_to || '';
        r.status = 'received'; r.comebacks = (r.comebacks || 0) + 1; r.warrantyFree = !!d.free; r.comebackReason = d.reason || '';
        r.comebackLog.push({ date: d.date, reason: d.reason || '', tech: r.done_by || '', free: !!d.free });
        r.assigned_to = tech;
        const u = S.users.find(x => x.id === tech);
        r.log.push({ at: e.ts, by, text: 'Came back' + (d.free ? ' (free — warranty)' : '') + ': ' + (d.reason || '') + ' — sent back to ' + (u ? u.name : 'technician') });
        break;
      }
      case 'repair.deliver': {
        const r = st.repairs[d.id]; if (!r || r.status === 'delivered' || r.status === 'returned') break;
        // a job can be delivered more than once if it came back; each delivery is its own bill
        const first = !r.bills.length, adv = first ? num(r.advance) : 0;
        r.status = d.returned ? 'returned' : 'delivered';
        r.bills.push({ date: d.date, charge: num(d.charge), paid: num(d.paid), method: d.method, comeback: !first, tech: r.done_by || r.assigned_to || '' });
        r.charge = r.bills.reduce((a, b) => a + b.charge, 0); r.paid = r.bills.reduce((a, b) => a + b.paid, 0);
        r.lastCharge = num(d.charge); r.lastPaid = num(d.paid); r.lastAdvance = adv; r.payMethod = d.method; r.deliveredOn = d.date; r.cantFix = false;
        r.log.push({ at: e.ts, by, text: (d.returned ? 'Returned to customer' : 'Delivered') + (first ? '' : ' (after comeback)') + ' — bill ' + money(d.charge) });
        if (num(d.paid)) cash(d.method, num(d.paid), d.date, 'Repair ' + r.no + ' — ' + r.name, r.no, 'repair');
        if (r.party_id) {
          if (num(d.charge)) ledger(r.party_id, { date: d.date, ref: r.no, desc: 'Repair: ' + r.device + (first ? '' : ' (comeback)'), dr: num(d.charge), cr: 0 });
          const got = adv + num(d.paid);
          if (got) ledger(r.party_id, { date: d.date, ref: r.no, desc: 'Paid for repair', dr: 0, cr: got });
        }
        break;
      }
    }
  }
  // balances
  st.bal = {};
  for (const id in st.ledger) st.bal[id] = st.ledger[id].reduce((a, x) => a + x.dr - x.cr, 0);
  st.cashBal = {}; for (const m in METHODS) st.cashBal[m] = 0;
  for (const c of st.cash) st.cashBal[c.m] = (st.cashBal[c.m] || 0) + c.amt;
  // phone stock counts
  st.pstock = {};
  for (const im in st.units) { const u = st.units[im]; if (u.status !== 'in_stock') continue; const k = st.pstock[u.product_id] = st.pstock[u.product_id] || { new: 0, used: 0, cost: 0 }; k[u.condition === 'used' ? 'used' : 'new']++; k.cost += u.cost; }
  return st;
}

function rebuild(fromSync) {
  S.st = reduce(S.events.concat(S.outbox));
  document.title = 'PokitBio Mobile Shop Management';
  if (typeof render === 'function') {
    const a = document.activeElement;
    const typing = fromSync && a && $('#main') && $('#main').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName);
    if (!typing) render(); else S.ui.dirty = true;
  }
}
const nextNo = k => k + '-' + pad(S.st.nums[k] + 1); // pending (offline) records are already counted
function stockOf(pid) { const p = S.st.products[pid]; if (!p) return 0; if (p.kind === 'phone') { const k = S.st.pstock[pid]; return k ? k.new + k.used : 0; } return S.st.qty[pid] || 0; }
const unitsOf = (pid, status = 'in_stock') => Object.values(S.st.units).filter(u => u.product_id === pid && (!status || u.status === status));
const userName = id => { const u = S.users.find(x => x.id === id); return u ? u.name : ''; };

// ---------- modal ----------
function openModal(title, body, opts = {}) {
  const wrap = document.createElement('div'); wrap.className = 'mb';
  wrap.innerHTML = `<div class="md ${opts.wide ? 'wide' : ''}"><div class="mh"><h3>${esc(title)}</h3><button class="close" type="button" aria-label="Close">×</button></div><div class="mbody">${body}</div></div>`;
  $('#modals').appendChild(wrap);
  const close = () => { wrap.remove(); if (S.ui.dirty && !$('#modals').children.length) { S.ui.dirty = false; render(); } };
  $('.close', wrap).onclick = close;
  wrap.addEventListener('mousedown', ev => { if (ev.target === wrap) wrap._down = true; });
  wrap.addEventListener('click', ev => { if (ev.target === wrap && wrap._down && !opts.sticky) close(); wrap._down = false; });
  wrap.close = close; wrap.body = $('.mbody', wrap);
  if (opts.onMount) opts.onMount(wrap);
  const f = $('input:not([type=hidden]),select,textarea', wrap); if (f && opts.focus !== false && window.innerWidth > 700) setTimeout(() => f.focus(), 30);
  return wrap;
}
function closeAllModals() { $('#modals').innerHTML = ''; }
function formData(form) { const o = {}; new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; }); return o; }
function confirmBox(text, yes = 'Yes', danger) {
  return new Promise(res => {
    const m = openModal('Please confirm', `<p>${esc(text)}</p><div class="mf"><button class="btn" data-n>Cancel</button><button class="btn ${danger ? 'd' : 'p'}" data-y>${esc(yes)}</button></div>`, { focus: false });
    $('[data-n]', m).onclick = () => { m.close(); res(false); }; $('[data-y]', m).onclick = () => { m.close(); res(true); };
  });
}
const methodSelect = (name = 'method', val = 'cash') => `<select name="${name}">${Object.entries(METHODS).map(([k, v]) => `<option value="${k}" ${k === val ? 'selected' : ''}>${v}</option>`).join('')}</select>`;

// ---------- printing / PDF ----------
function printDoc(html, mode) {
  mode = mode || S.st.settings.printMode || 'a4';
  $('#pagestyle').textContent = mode === 'thermal' ? '@page{size:80mm auto;margin:3mm}' : '@page{size:A4;margin:12mm}';
  const p = $('#print'); p.className = mode === 'thermal' ? 'thermal' : ''; p.innerHTML = `<div class="doc">${html}</div>`;
  setTimeout(() => window.print(), 80);
}
function printChoice(title, html, allowThermal = true) {
  const m = openModal(title, `<p class="small mut">Choose <b>Save as PDF</b> as the printer to get a PDF file, or pick your printer.</p>
    <div class="row"><button class="btn p grow" data-a4>A4 / PDF</button>${allowThermal ? '<button class="btn grow" data-th>Thermal 80mm</button>' : ''}</div>`, { focus: false });
  $('[data-a4]', m).onclick = () => { m.close(); printDoc(html, 'a4'); };
  if (allowThermal) $('[data-th]', m).onclick = () => { m.close(); printDoc(html, 'thermal'); };
}
function docHead(title, no, date, extra = '') {
  const s = S.st.settings;
  return `<div class="d-head"><div><div class="d-shop">${esc(shopName())}</div>${s.address ? `<div>${esc(s.address)}</div>` : ''}${s.phone ? `<div>Ph: ${esc(s.phone)}</div>` : ''}</div>
  <div class="d-title"><b>${esc(title)}</b>${no ? `<div>No: ${esc(no)}</div>` : ''}${date ? `<div>Date: ${fmtDate(date)}</div>` : ''}${extra}</div></div>`;
}
const docFoot = (terms = true) => `${terms && S.st.settings.terms ? `<div class="d-foot">${esc(S.st.settings.terms)}</div>` : ''}<div class="d-pb">Software by PokitBio</div>`;
