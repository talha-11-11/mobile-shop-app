// PokitBio Mobile Shop Management — screens. Developed by PokitBio.
'use strict';
const VIEWS = [
  { id: 'home', label: 'Home', roles: ['owner', 'manager', 'accounts'] },
  { id: 'sell', label: 'Sell', roles: ['owner', 'manager'] },
  { id: 'invoices', label: 'Invoices', roles: ['owner', 'manager', 'accounts'] },
  { id: 'stock', label: 'Stock', roles: ['owner', 'manager', 'accounts', 'repairer'] },
  { id: 'buy', label: 'Buy', roles: ['owner', 'manager'] },
  { id: 'repairs', label: 'Repairs', roles: ['owner', 'manager', 'accounts', 'repairer'] },
  { id: 'khata', label: 'Ledger', roles: ['owner', 'manager', 'accounts'] },
  { id: 'accounts', label: 'Accounts', roles: ['owner', 'manager', 'accounts'] },
  { id: 'reports', label: 'Reports', roles: ['owner', 'manager', 'accounts'] },
  { id: 'settings', label: 'Settings', roles: ['owner', 'manager', 'accounts', 'repairer'] },
];
const myViews = () => VIEWS.filter(v => v.roles.includes(role()));
const ACT = {};
// search a product by name, code/SKU, compatible models or category
const pmatch = (p, q) => !q || (pname(p) + ' ' + (p.sku || '') + ' ' + (p.compat || '') + ' ' + (p.cat || '')).toLowerCase().includes(q);
const levelTag = p => p && p.level === 'wholesale' ? ' <span class="tag gold">Wholesale</span>' : '';

// ================= shell =================
function render() {
  const app = $('#app');
  if (!S.token || !S.user) return renderLogin(app);
  if (!myViews().some(v => v.id === S.view)) S.view = myViews()[0].id;
  const fn = { home: vHome, sell: vSell, invoices: vInvoices, stock: vStock, buy: vBuy, repairs: vRepairs, khata: vKhata, accounts: vAccounts, reports: vReports, settings: vSettings }[S.view];
  app.innerHTML = `<div class="shell">
    <nav class="nav"><div class="navbrand">${esc(shopName())}<small>${esc(S.user.name)} · ${ROLE_LABEL[role()]}</small></div>
      ${myViews().map(v => `<button data-go="${v.id}" class="${v.id === S.view ? 'on' : ''}">${v.label}</button>`).join('')}</nav>
    <header class="top"><div class="brand">${esc(shopName())}<small>${esc(S.user.name)} · ${ROLE_LABEL[role()]}</small></div>${installBtn()}<button class="sync" id="syncb" data-act="syncNow"></button></header>
    <main id="main">${fn()}</main></div>`;
  paintSync();
  if (S.ui.after) { const f = S.ui.after; S.ui.after = null; f(); }
}
function paintSync() {
  const b = $('#syncb'); if (!b) return;
  const n = S.outbox.length;
  b.className = 'sync' + (!S.online ? ' off' : n ? ' pend' : '');
  b.textContent = S.syncing ? 'Syncing…' : !S.online ? `Offline${n ? ' · ' + n + ' waiting' : ''}` : n ? n + ' waiting' : 'Synced ✓';
}
document.addEventListener('click', ev => {
  const g = ev.target.closest('[data-go]');
  if (g) { S.view = g.dataset.go; window.scrollTo(0, 0); render(); return; }
  const a = ev.target.closest('[data-act]');
  if (a && ACT[a.dataset.act]) { ev.preventDefault(); ACT[a.dataset.act](a.dataset, a); }
});
document.addEventListener('input', ev => {
  const el = ev.target;
  if (el.dataset.ui) { S.ui[el.dataset.ui] = el.value; if (S.ui.list) { const l = $('#list'); if (l) l.innerHTML = S.ui.list(); } }
});
ACT.syncNow = () => sync(true);
ACT.ui = d => { S.ui[d.k] = d.v; render(); };

function renderLogin(app) {
  app.innerHTML = `<div class="login"><form class="box" id="loginf">
    <img src="/icon.svg" class="logo" alt=""><h1>PokitBio Mobile Shop Management</h1><p class="mut small" style="margin-top:2px">Staff login</p>
    <label>Username</label><input name="username" autocomplete="username" autocapitalize="none" required>
    <label>PIN</label><input name="pin" type="password" inputmode="numeric" autocomplete="current-password" required>
    <div class="err" id="lerr"></div>
    <button class="btn p" style="width:100%;margin-top:14px">Log in</button>${installBtn(true)}
    <div class="credit">PokitBio Mobile Shop Management · Developed by PokitBio</div></form></div>`;
  $('#loginf').onsubmit = async ev => {
    ev.preventDefault(); const f = formData(ev.target);
    try {
      const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Login failed');
      S.token = j.token; S.user = j.user; localStorage.setItem('mb_token', j.token); localStorage.setItem('mb_user', JSON.stringify(j.user));
      S.view = j.user.role === 'repairer' ? 'repairs' : 'home'; rebuild(); sync(true);
    } catch (e) { $('#lerr').textContent = navigator.onLine ? e.message : 'You need internet to log in the first time.'; }
  };
}
async function logout(msg) {
  if (S.outbox.length && !msg && !(await confirmBox(S.outbox.length + ' entries are not synced yet. Logging out now may lose them. Log out anyway?', 'Log out', true))) return;
  S.token = ''; S.user = null; localStorage.removeItem('mb_token'); localStorage.removeItem('mb_user');
  closeAllModals(); render(); if (msg) toast(msg, true);
}
ACT.logout = () => logout();

// ================= HOME =================
function faultyCount() { let n = Object.values(S.st.defect).reduce((a, b) => a + Math.max(b, 0), 0); for (const u of Object.values(S.st.units)) if (u.status === 'faulty') n++; return n; }
function vHome() {
  const st = S.st, t = today();
  const sales = Object.values(st.sales).filter(s => !s.void);
  const ts = sales.filter(s => s.date === t);
  const rep = Object.values(st.repairs);
  const billsToday = []; for (const r of rep) for (const b of r.bills || []) if (b.date === t) billsToday.push({ r, b });
  const repToday = billsToday.map(x => ({ charge: x.b.charge, parts: x.b.comeback ? [] : x.r.parts }));
  const cashTotal = Object.values(st.cashBal).reduce((a, b) => a + b, 0);
  let pn = 0, pu = 0; for (const k of Object.values(st.pstock)) { pn += k.new; pu += k.used; }
  let recv = 0, pay = 0; for (const id in st.bal) { const b = st.bal[id]; if (b > 0) recv += b; else pay -= b; }
  const active = rep.filter(r => ['received', 'in_progress', 'ready'].includes(r.status));
  const low = Object.values(st.products).filter(p => num(p.min) > 0 && stockOf(p.id) <= num(p.min));
  const empty = !S.events.length && !S.outbox.length;
  return `<h2>Today · ${fmtDate(t)}</h2>
  ${!S.st.settings.shop && is('owner') ? `<div class="notice">Add your shop's name, address and phone in <a href="#" data-go="settings">Settings</a> — they are printed on every invoice.</div>` : ''}
  ${empty && is('owner') ? `<div class="notice">The shop has no records yet. Start by adding stock (Buy → New stock), or <a href="#" data-act="seed">load sample data</a> to try the app first.</div>` : ''}
  <div class="tiles">
    <div class="tile"><div class="k">Sales today</div><div class="v">${money(ts.reduce((a, s) => a + s.total, 0))}</div><div class="s">${ts.length} invoice${ts.length === 1 ? '' : 's'}</div></div>
    ${canProfit() ? `<div class="tile"><div class="k">Profit today</div><div class="v pos">${money(ts.reduce((a, s) => a + s.profit, 0) + repToday.reduce((a, r) => a + r.charge - r.parts.reduce((x, p) => x + p.cost, 0), 0))}</div><div class="s">sales + repairs</div></div>` : `<div class="tile"><div class="k">Repairs today</div><div class="v">${money(repToday.reduce((a, r) => a + r.charge, 0))}</div><div class="s">${repToday.length} delivered</div></div>`}
    <div class="tile"><div class="k">Cash + bank</div><div class="v">${money(cashTotal)}</div><div class="s">Cash ${money(st.cashBal.cash)}</div></div>
    <div class="tile"><div class="k">Phones in stock</div><div class="v">${pn + pu}</div><div class="s">${pn} new · ${pu} used</div></div>
    <div class="tile"><div class="k">Active repairs</div><div class="v">${active.length}</div><div class="s">${active.filter(r => r.status === 'ready').length} ready to deliver</div></div>
    <div class="tile"><div class="k">To receive</div><div class="v pos">${money(recv)}</div><div class="s">customers' credit</div></div>
    <div class="tile"><div class="k">To pay</div><div class="v neg">${money(pay)}</div><div class="s">suppliers</div></div>
    <div class="tile"><div class="k">Low stock</div><div class="v ${low.length ? 'neg' : ''}">${low.length}</div><div class="s">items at minimum · ${faultyCount()} faulty pcs</div></div>
  </div>
  <div class="row" style="margin-bottom:12px">
    ${canSell() ? `<button class="btn p" data-go="sell">New sale</button><button class="btn g" data-act="buyStock">Add stock / parts</button><button class="btn" data-act="buyUsed">Buy used phone</button><button class="btn" data-act="custReturn">Customer return</button>` : ''}
    <button class="btn" data-act="newJob" ${is('accounts') ? 'disabled' : ''}>New repair job</button>
    ${canMoney() ? `<button class="btn" data-act="payment" data-dir="in">Receive payment</button>` : ''}
  </div>
  ${low.length ? `<h3>Low stock</h3><div class="list">${low.map(p => `<div class="li" data-act="product" data-id="${p.id}"><div><div class="t">${esc(pname(p))}</div><div class="m">${KIND_LABEL[p.kind]}</div></div><div class="r neg">${stockOf(p.id)} left</div></div>`).join('')}</div>` : ''}
  <h3>Recent invoices</h3>${salesList(sales.sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no)).slice(0, 8))}`;
}

// ================= SELL (POS) =================
function newCart() { return { items: [], mode: 'walkin', party_id: '', wname: '', wphone: '', wcnic: '', disc: '', paid: '', paidSet: false, method: 'cash', ti: false, ti_pid: '', ti_imei: '', ti_imei2: '', ti_color: '', ti_notes: '', ti_value: '', ti_price: '', warranty: S.st.settings.warranty || '', note: '', date: today(), level: 'retail' }; }
function repriceCart() { for (const it of S.cart.items) if (it.t === 'qty') it.price = priceFor(S.st.products[it.product_id], S.cart.level) || it.price; }
function calcCart(c) {
  let sub = 0; for (const it of c.items) sub += it.t === 'unit' ? num(it.price) : num(it.price) * num(it.qty);
  const total = sub - num(c.disc); const tiv = c.ti ? num(c.ti_value) : 0;
  const before = total - tiv; const paid = c.paidSet ? num(c.paid) : Math.max(before, 0);
  return { sub, total, tiv, before, paid, bal: before - paid };
}
function vSell() {
  if (!S.cart) S.cart = newCart();
  const c = S.cart, st = S.st;
  const custs = Object.values(st.parties).filter(p => p.type === 'customer').sort((a, b) => a.name.localeCompare(b.name));
  const phones = Object.values(st.products).filter(p => p.kind === 'phone').sort((a, b) => pname(a).localeCompare(pname(b)));
  const lines = c.items.map((it, i) => {
    if (it.t === 'unit') { const u = st.units[it.imei]; const p = u && st.products[u.product_id];
      return `<div class="cartline"><div><div class="t">${esc(pname(p))} <span class="tag ${u && u.condition === 'used' ? 'used' : 'new'}">${u && u.condition === 'used' ? 'Used' : 'New'}</span></div><div class="small mut">IMEI ${esc(it.imei)}${u && u.color ? ' · ' + esc(u.color) : ''}${canProfit() && u ? ' · cost ' + money(u.cost) : ''}</div></div><div class="small mut" style="text-align:center">1</div><input inputmode="decimal" data-ci="${i}" data-cf="price" value="${esc(it.price)}"><button class="x" data-act="cartDel" data-i="${i}">×</button></div>`; }
    const p = st.products[it.product_id];
    return `<div class="cartline"><div><div class="t">${esc(pname(p))}</div><div class="small mut">${esc(p.cat || KIND_LABEL[p.kind])}${p.sku ? ' · ' + esc(p.sku) : ''} · ${stockOf(p.id)} in stock</div></div><input inputmode="numeric" data-ci="${i}" data-cf="qty" value="${esc(it.qty)}"><input inputmode="decimal" data-ci="${i}" data-cf="price" value="${esc(it.price)}"><button class="x" data-act="cartDel" data-i="${i}">×</button></div>`;
  }).join('');
  setTimeout(() => { const q = $('#sellq'); if (q && window.innerWidth > 700 && !$('#modals').children.length) q.focus(); }, 0);
  return `<div class="row between"><h2>New sale</h2><div class="row"><span class="small mut">Invoice ${nextNo('INV')}</span><button class="btn sm" data-act="cartReset">Clear</button></div></div>
  <div class="pos-grid"><div>
    <div class="card"><div class="row between"><label style="margin:0">Scan IMEI, or search part / model / code</label><div class="chips" style="margin:0"><span class="chip ${c.level !== 'wholesale' ? 'on' : ''}" data-act="cartLevel" data-v="retail">Retail price</span><span class="chip ${c.level === 'wholesale' ? 'on' : ''}" data-act="cartLevel" data-v="wholesale">Wholesale price</span></div></div>
      <input id="sellq" autocomplete="off" placeholder="e.g. 3567… or A15 LCD or Y20 battery" style="margin-top:8px">
      <div id="sugg"></div>
      <h3>Items</h3>${lines || '<div class="empty">No items yet — scan an IMEI or search above.</div>'}
      ${c.items.length ? '<div class="small mut" style="margin-top:6px">Qty · Price (each)</div>' : ''}
    </div>
    <div class="card"><label style="margin-top:0"><input type="checkbox" id="tichk" ${c.ti ? 'checked' : ''} style="width:auto;margin-right:6px">Customer is giving an old phone in exchange</label>
      ${c.ti ? `<div class="f2">
        <div class="full"><label>Old phone model</label><div class="row"><select class="grow" data-c="ti_pid"><option value="">Select model…</option>${phones.map(p => `<option value="${p.id}" ${p.id === c.ti_pid ? 'selected' : ''}>${esc(pname(p))}</option>`).join('')}</select><button class="btn sm" data-act="tiNewModel">+ New model</button></div></div>
        <div><label>IMEI 1</label><input data-c="ti_imei" value="${esc(c.ti_imei)}" inputmode="numeric"></div>
        <div><label>IMEI 2</label><input data-c="ti_imei2" value="${esc(c.ti_imei2)}" inputmode="numeric"></div>
        <div><label>Exchange value (Rs)</label><input data-c="ti_value" value="${esc(c.ti_value)}" inputmode="decimal"></div>
        <div><label>Resale price (Rs)</label><input data-c="ti_price" value="${esc(c.ti_price)}" inputmode="decimal"></div>
        <div><label>Color</label><input data-c="ti_color" value="${esc(c.ti_color)}"></div>
        <div><label>Condition / notes</label><input data-c="ti_notes" value="${esc(c.ti_notes)}" placeholder="e.g. 85% battery, PTA, no box"></div>
      </div>` : ''}
    </div>
  </div><div>
    <div class="card"><div class="chips"><span class="chip ${c.mode === 'walkin' ? 'on' : ''}" data-act="cartMode" data-v="walkin">Walk-in customer</span><span class="chip ${c.mode === 'party' ? 'on' : ''}" data-act="cartMode" data-v="party">Ledger customer</span></div>
      ${c.mode === 'walkin' ? `<div class="f2"><div><label>Name</label><input data-c="wname" value="${esc(c.wname)}"></div><div><label>Phone</label><input data-c="wphone" value="${esc(c.wphone)}" inputmode="tel"></div><div class="full"><label>CNIC (optional)</label><input data-c="wcnic" value="${esc(c.wcnic)}"></div></div>`
      : `<div class="row"><select class="grow" data-c="party_id"><option value="">Select customer…</option>${custs.map(p => `<option value="${p.id}" ${p.id === c.party_id ? 'selected' : ''}>${esc(p.name)}${p.level === 'wholesale' ? ' (wholesale)' : ''} ${p.phone ? '· ' + esc(p.phone) : ''}</option>`).join('')}</select><button class="btn sm" data-act="cartNewCust">+ New</button></div>
        ${c.party_id ? `<div class="small mut" style="margin-top:6px">Current ledger: ${balText(st.bal[c.party_id] || 0)}</div>` : ''}`}
      <div class="f2"><div><label>Discount (Rs)</label><input data-c="disc" value="${esc(c.disc)}" inputmode="decimal"></div><div><label>Date</label><input type="date" data-c="date" value="${esc(c.date)}"></div>
      <div><label>Paid now (Rs)</label><input data-c="paid" id="paidin" value="${esc(c.paidSet ? c.paid : '')}" placeholder="full" inputmode="decimal"></div><div><label>Paid by</label><select data-c="method">${Object.entries(METHODS).map(([k, v]) => `<option value="${k}" ${k === c.method ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="full"><label>Warranty</label><input data-c="warranty" value="${esc(c.warranty)}"></div>
      <div class="full"><label>Note</label><input data-c="note" value="${esc(c.note)}"></div></div>
      <div id="cartsum" style="margin-top:12px">${cartSum()}</div>
      <div class="mf"><button class="btn" data-act="saleSave">Save</button><button class="btn p" data-act="saleSave" data-print="1">Save &amp; print</button></div>
    </div></div></div>`;
}
function cartSum() {
  const k = calcCart(S.cart);
  return `<div class="sum"><span>Subtotal</span><span>${money(k.sub)}</span>${num(S.cart.disc) ? `<span>Discount</span><span>− ${money(S.cart.disc)}</span>` : ''}<span class="b">Total</span><span class="b">${money(k.total)}</span>
  ${k.tiv ? `<span>Old phone exchange</span><span>− ${money(k.tiv)}</span>` : ''}<span>Paid now</span><span>${money(k.paid)}</span>
  <span class="b">${k.bal > 0 ? 'Credit (balance)' : k.bal < 0 ? (S.cart.mode === 'party' ? 'Advance to ledger' : 'Return to customer') : 'Balance'}</span><span class="b ${k.bal > 0 ? 'neg' : ''}">${money(Math.abs(k.bal))}</span></div>
  ${k.bal > 0 && S.cart.mode === 'walkin' ? '<div class="err">Credit needs a Ledger customer. Select "Ledger customer" or take full payment.</div>' : ''}`;
}
function balText(b) { return b > 0 ? `<b class="pos">${money(b)}</b> to receive` : b < 0 ? `<b class="neg">${money(-b)}</b> to pay` : 'Settled'; }
document.addEventListener('input', ev => {
  const el = ev.target; if (!S.cart || S.view !== 'sell') return;
  if (el.id === 'sellq') return renderSugg(el.value);
  if (el.dataset.c) { S.cart[el.dataset.c] = el.value; if (el.dataset.c === 'paid') S.cart.paidSet = el.value !== ''; }
  if (el.dataset.ci) { S.cart.items[+el.dataset.ci][el.dataset.cf] = el.value; }
  const cs = $('#cartsum'); if (cs) cs.innerHTML = cartSum();
});
document.addEventListener('change', ev => {
  const el = ev.target; if (S.view !== 'sell' || !S.cart) return;
  if (el.id === 'tichk') { S.cart.ti = el.checked; render(); }
  if (el.dataset.c === 'party_id') { const p = S.st.parties[el.value]; const lv = p && p.level === 'wholesale' ? 'wholesale' : 'retail'; if (lv !== S.cart.level) { S.cart.level = lv; repriceCart(); } }
  if (el.dataset.c === 'party_id' || el.dataset.c === 'ti_pid') { S.cart[el.dataset.c] = el.value; render(); }
});
document.addEventListener('keydown', ev => {
  if (ev.target.id === 'sellq' && ev.key === 'Enter') {
    ev.preventDefault(); const q = cleanImei(ev.target.value); const u = S.st.units[q];
    if (u && u.status === 'in_stock') return addUnit(q);
    const first = $('#sugg [data-act]'); if (first) first.click();
  }
});
function renderSugg(q) {
  const box = $('#sugg'); if (!box) return; q = String(q || '').trim().toLowerCase();
  if (q.length < 2) { box.innerHTML = ''; return; }
  const st = S.st, inCart = new Set(S.cart.items.filter(i => i.t === 'unit').map(i => i.imei));
  const units = Object.values(st.units).filter(u => u.status === 'in_stock' && !inCart.has(u.imei) && (u.imei.toLowerCase().includes(q) || (u.imei2 || '').toLowerCase().includes(q) || pname(st.products[u.product_id]).toLowerCase().includes(q))).slice(0, 20);
  const items = Object.values(st.products).filter(p => p.kind !== 'phone' && pmatch(p, q)).sort((a, b) => (stockOf(b.id) > 0) - (stockOf(a.id) > 0)).slice(0, 15);
  const sold = Object.values(st.units).filter(u => u.status !== 'in_stock' && u.imei.toLowerCase() === q);
  box.innerHTML = `<div class="sugg">${units.map(u => { const p = st.products[u.product_id]; return `<div class="li" data-act="addUnit" data-imei="${esc(u.imei)}"><div><div class="t">${esc(pname(p))} <span class="tag ${u.condition === 'used' ? 'used' : 'new'}">${u.condition === 'used' ? 'Used' : 'New'}</span></div><div class="m">IMEI ${esc(u.imei)}${u.color ? ' · ' + esc(u.color) : ''}${u.notes ? ' · ' + esc(u.notes) : ''}</div></div><div class="r">${money(u.price)}</div></div>`; }).join('')}
  ${items.map(p => `<div class="li" data-act="addItem" data-id="${p.id}"><div><div class="t">${esc(pname(p))}</div><div class="m">${esc(p.cat || KIND_LABEL[p.kind])}${p.compat ? ' · fits ' + esc(p.compat) : ''} · <span class="${stockOf(p.id) > 0 ? '' : 'neg'}">${stockOf(p.id)} in stock</span></div></div><div class="r">${money(priceFor(p, S.cart.level))}${S.cart.level === 'wholesale' && num(p.wprice) ? '<div class="small mut">wholesale</div>' : ''}</div></div>`).join('')}
  ${sold.map(u => `<div class="li"><div><div class="t neg">IMEI ${esc(u.imei)} is not in stock</div><div class="m">${esc(u.hist.length ? u.hist[u.hist.length - 1].text : u.status)}</div></div></div>`).join('')}
  ${!units.length && !items.length && !sold.length ? '<div class="empty">Nothing found in stock</div>' : ''}</div>`;
}
function addUnit(imei) { const u = S.st.units[imei]; if (!u) return; if (S.cart.items.some(i => i.imei === imei)) return toast('Already added'); S.cart.items.push({ t: 'unit', imei, price: u.price || (S.st.products[u.product_id] || {}).price || '' }); render(); }
ACT.addUnit = d => addUnit(d.imei);
ACT.addItem = d => { const ex = S.cart.items.find(i => i.t === 'qty' && i.product_id === d.id); if (ex) ex.qty = num(ex.qty) + 1; else S.cart.items.push({ t: 'qty', product_id: d.id, qty: 1, price: priceFor(S.st.products[d.id], S.cart.level) || '' }); render(); };
ACT.cartLevel = d => { S.cart.level = d.v; repriceCart(); render(); };
ACT.cartDel = d => { S.cart.items.splice(+d.i, 1); render(); };
ACT.cartMode = d => { S.cart.mode = d.v; render(); };
ACT.cartReset = () => { S.cart = newCart(); render(); };
ACT.cartNewCust = () => partyModal(null, 'customer', id => { S.cart.party_id = id; const p = S.st.parties[id]; if (p && p.level === 'wholesale') { S.cart.level = 'wholesale'; repriceCart(); } render(); });
ACT.tiNewModel = () => productModal(null, { kind: 'phone', onSave: id => { S.cart.ti_pid = id; render(); } });
ACT.saleSave = async d => {
  const c = S.cart, st = S.st, k = calcCart(c);
  if (!c.items.length) return toast('Add at least one item', true);
  for (const it of c.items) {
    if (it.t === 'unit' && (!st.units[it.imei] || st.units[it.imei].status !== 'in_stock')) return toast('IMEI ' + it.imei + ' is no longer in stock', true);
    if (it.t === 'qty' && num(it.qty) <= 0) return toast('Quantity must be more than 0', true);
    if (num(it.price) < 0) return toast('Price cannot be negative', true);
  }
  if (c.mode === 'party' && !c.party_id) return toast('Select the ledger customer', true);
  if (c.mode === 'walkin' && Math.abs(k.bal) > 0.5) return toast(k.bal > 0 ? 'Credit needs a Ledger customer' : 'Paid amount is more than the bill', true);
  if (k.total < 0) return toast('Discount is more than the total', true);
  let tradein = null;
  if (c.ti) {
    const im = cleanImei(c.ti_imei);
    if (!c.ti_pid) return toast('Select the old phone model', true);
    if (!im) return toast('Enter the old phone IMEI', true);
    if (st.units[im] && st.units[im].status === 'in_stock') return toast('That IMEI is already in your stock', true);
    if (num(c.ti_value) <= 0) return toast('Enter the exchange value', true);
    tradein = { product_id: c.ti_pid, imei: im, imei2: cleanImei(c.ti_imei2), color: c.ti_color, notes: c.ti_notes, value: num(c.ti_value), price: num(c.ti_price) };
  }
  const id = uid(), no = nextNo('INV');
  await emit('sale.add', { id, no, date: c.date || today(), party_id: c.mode === 'party' ? c.party_id : null, walkin: c.mode === 'walkin' ? { name: c.wname, phone: c.wphone, cnic: c.wcnic } : null, items: c.items.map(i => i.t === 'unit' ? { t: 'unit', imei: i.imei, price: num(i.price) } : { t: 'qty', product_id: i.product_id, qty: num(i.qty), price: num(i.price) }), discount: num(c.disc), tradein, paid: k.paid, method: c.method, warranty: c.warranty, note: c.note, level: c.level || 'retail' });
  S.cart = newCart(); render(); toast('Invoice ' + no + ' saved');
  if (d.print) printChoice('Print invoice ' + no, invoiceHtml(S.st.sales[id]));
};

function balanceAfter(pid, ref) { let b = 0, at = null; for (const x of S.st.ledger[pid] || []) { b += x.dr - x.cr; if (x.ref === ref) at = b; } return at == null ? b : at; }
function invoiceHtml(s) {
  const st = S.st, p = s.party_id && st.parties[s.party_id];
  const cust = p ? { name: p.name, phone: p.phone, cnic: p.cnic, address: p.address } : (s.walkin || {});
  let i = 0;
  const rows = s.items.map(it => { i++; const pr = st.products[it.product_id];
    return it.t === 'unit' ? `<tr><td>${i}</td><td>${esc(pname(pr))} ${it.condition === 'used' ? '(Used)' : ''}<div style="font-size:11px">IMEI: ${esc(it.imei)}${it.imei2 ? ' / ' + esc(it.imei2) : ''}${it.color ? ' · ' + esc(it.color) : ''}</div></td><td class="n">1</td><td class="n hide-th">${money(it.price)}</td><td class="n">${money(it.price)}</td></tr>`
      : `<tr><td>${i}</td><td>${esc(pname(pr))}${pr && pr.sku ? `<div style="font-size:11px">Code: ${esc(pr.sku)}</div>` : ''}</td><td class="n">${it.qty}</td><td class="n hide-th">${money(it.price)}</td><td class="n">${money(it.price * it.qty)}</td></tr>`; }).join('');
  const tiv = s.tradein ? s.tradein.value : 0;
  return `${docHead(s.level === 'wholesale' ? 'Wholesale Invoice' : 'Sale Invoice', s.no, s.date)}${s.void ? '<div class="d-box"><b>CANCELLED</b> ' + esc(s.voidReason || '') + '</div>' : ''}
  <div class="d-box"><b>Customer:</b> ${esc(cust.name || 'Walk-in customer')}${cust.phone ? ' · ' + esc(cust.phone) : ''}${cust.cnic ? ' · CNIC ' + esc(cust.cnic) : ''}${cust.address ? '<br>' + esc(cust.address) : ''}</div>
  <table><thead><tr><th>#</th><th>Item</th><th class="n">Qty</th><th class="n hide-th">Rate</th><th class="n">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  ${s.tradein ? `<div class="d-box"><b>Old phone taken in exchange:</b> ${esc(pname(st.products[s.tradein.product_id]))} · IMEI ${esc(s.tradein.imei)}${s.tradein.notes ? ' · ' + esc(s.tradein.notes) : ''} — <b>${money(tiv)}</b></div>` : ''}
  <table class="d-tot"><tr><td>Subtotal</td><td class="n">${money(s.sub)}</td></tr>${s.discount ? `<tr><td>Discount</td><td class="n">− ${money(s.discount)}</td></tr>` : ''}
  <tr class="b"><td>Total</td><td class="n">${money(s.total)}</td></tr>${tiv ? `<tr><td>Exchange phone</td><td class="n">− ${money(tiv)}</td></tr>` : ''}
  <tr><td>Paid (${METHODS[s.method] || 'Cash'})</td><td class="n">${money(s.paid)}</td></tr><tr class="b"><td>${s.due > 0 ? 'Balance due' : 'Balance'}</td><td class="n">${money(Math.max(s.due, 0))}</td></tr>
  ${p ? `<tr><td>Total ledger balance</td><td class="n">${money(balanceAfter(p.id, s.no))}</td></tr>` : ''}</table>
  ${s.warranty ? `<div class="d-box"><b>Warranty:</b> ${esc(s.warranty)}</div>` : ''}${s.note ? `<div>Note: ${esc(s.note)}</div>` : ''}
  <div class="sign"><div>Customer signature</div><div>For ${esc(shopName())}</div></div>${docFoot()}`;
}

// ================= INVOICES (sales & purchases list) =================
function salesList(arr) {
  if (!arr.length) return '<div class="list"><div class="empty">No invoices yet</div></div>';
  return `<div class="list">${arr.map(s => `<div class="li" data-act="saleView" data-id="${s.id}"><div><div class="t">${esc(s.no)} · ${esc(s.party_id ? (S.st.parties[s.party_id] || {}).name : (s.walkin && s.walkin.name) || 'Walk-in')} ${s.void ? '<span class="tag red">Cancelled</span>' : ''}${s.pending ? ' <span class="tag gold">not synced</span>' : ''}</div><div class="m">${fmtDate(s.date)} · ${s.items.length} item${s.items.length > 1 ? 's' : ''} · by ${esc(s.by)}</div></div><div class="r"><div class="t">${money(s.total)}</div>${s.due > 0.5 && !s.void ? `<div class="small neg">${money(s.due)} due</div>` : ''}</div></div>`).join('')}</div>`;
}
function vInvoices() {
  const tab = S.ui.invTab || 'sales';
  S.ui.list = () => {
    const q = String(S.ui.invQ || '').toLowerCase().trim(), st = S.st;
    if (tab === 'sales') {
      let arr = Object.values(st.sales).sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
      if (q) arr = arr.filter(s => s.no.toLowerCase().includes(q) || (s.party_id && (st.parties[s.party_id] || {}).name || '').toLowerCase().includes(q) || (s.walkin && ((s.walkin.name || '') + ' ' + (s.walkin.phone || '')).toLowerCase().includes(q)) || s.items.some(i => (i.imei || '').toLowerCase().includes(q)));
      return salesList(arr.slice(0, 200));
    }
    if (tab === 'ret') {
      let arr = [...Object.values(st.returns).map(r => ({ ...r, kind: 'sr' })), ...Object.values(st.preturns).map(r => ({ ...r, kind: 'pr' }))].sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
      if (q) arr = arr.filter(r => (r.no + ' ' + ((st.parties[r.party_id] || {}).name || '') + ' ' + (r.walkin ? r.walkin.name + ' ' + r.walkin.phone : '') + ' ' + r.items.map(i => i.imei || '').join(' ')).toLowerCase().includes(q));
      return returnList(arr.slice(0, 200));
    }
    let arr = Object.values(st.purchases).sort((a, b) => (b.at || 0) - (a.at || 0));
    if (q) arr = arr.filter(p => p.no.toLowerCase().includes(q) || (p.party_id && (st.parties[p.party_id] || {}).name || '').toLowerCase().includes(q) || (p.seller && ((p.seller.name || '') + ' ' + (p.seller.cnic || '') + ' ' + (p.seller.phone || '')).toLowerCase().includes(q)) || p.items.some(i => (i.imeis || []).some(x => cleanImei(x.imei).toLowerCase().includes(q))));
    return purchaseList(arr.slice(0, 200));
  };
  return `<h2>Invoices</h2><div class="chips"><span class="chip ${tab === 'sales' ? 'on' : ''}" data-act="ui" data-k="invTab" data-v="sales">Sales</span><span class="chip ${tab === 'pur' ? 'on' : ''}" data-act="ui" data-k="invTab" data-v="pur">Purchases</span><span class="chip ${tab === 'ret' ? 'on' : ''}" data-act="ui" data-k="invTab" data-v="ret">Returns</span></div>
  ${canSell() ? '<div class="row" style="margin-bottom:10px"><button class="btn" data-act="custReturn">↩ Customer return</button><button class="btn" data-act="supReturn">↪ Return to supplier</button></div>' : ''}
  <input data-ui="invQ" value="${esc(S.ui.invQ || '')}" placeholder="Search number, name, phone, CNIC or IMEI" style="margin-bottom:10px"><div id="list">${S.ui.list()}</div>`;
}
ACT.saleView = d => {
  const s = S.st.sales[d.id]; if (!s) return;
  const m = openModal('Invoice ' + s.no, `<div class="doc" style="font-size:13px">${invoiceHtml(s)}</div>
    <div class="mf">${is('owner') && !s.void ? '<button class="btn d" data-v>Cancel invoice</button>' : ''}${canSell() && !s.void ? '<button class="btn" data-r>Return items</button>' : ''}${invPhone(s) ? `<a class="btn" target="_blank" href="https://wa.me/${waNum(invPhone(s))}?text=${encodeURIComponent(invoiceText(s))}">WhatsApp</a>` : ''}<button class="btn p" data-p>Print / PDF</button></div>`, { wide: true, focus: false });
  const rb = $('[data-r]', m); if (rb) rb.onclick = () => { m.close(); returnModal('customer', s); };
  $('[data-p]', m).onclick = () => printChoice('Print ' + s.no, invoiceHtml(s));
  const v = $('[data-v]', m); if (v) v.onclick = () => voidModal('Cancel invoice ' + s.no, 'Items go back to stock and payments are reversed. The invoice stays in records as cancelled.', async reason => { await emit('sale.void', { id: s.id, reason, date: today() }); m.close(); toast('Invoice cancelled'); });
};
function voidModal(title, text, onYes) {
  const m = openModal(title, `<p class="small">${esc(text)}</p><form><label>Reason</label><input name="reason" required><div class="mf"><button type="button" class="btn" data-n>Back</button><button class="btn d">Confirm</button></div></form>`);
  $('[data-n]', m).onclick = m.close;
  $('form', m).onsubmit = async ev => { ev.preventDefault(); await onYes(formData(ev.target).reason); m.close(); };
}

// ================= RETURNS (customer returns & returns to supplier) =================
function returnList(arr) {
  if (!arr.length) return '<div class="list"><div class="empty">No returns yet</div></div>';
  return `<div class="list">${arr.map(r => `<div class="li" data-act="retView" data-id="${r.id}" data-k="${r.kind}"><div><div class="t">${esc(r.no)} · ${esc((S.st.parties[r.party_id] || {}).name || (r.walkin && r.walkin.name) || 'Walk-in')} <span class="tag ${r.kind === 'sr' ? 'blue' : 'used'}">${r.kind === 'sr' ? 'From customer' : 'To supplier'}</span>${r.pending ? ' <span class="tag gold">not synced</span>' : ''}</div><div class="m">${fmtDate(r.date)} · ${r.items.reduce((a, i) => a + (i.t === 'unit' ? 1 : num(i.qty)), 0)} pcs${r.sale_no ? ' · against ' + esc(r.sale_no) : ''} · by ${esc(r.by)}</div></div><div class="r"><div class="t">${money(r.value)}</div>${num(r.refund) ? `<div class="small mut">${money(r.refund)} refunded</div>` : ''}</div></div>`).join('')}</div>`;
}
ACT.custReturn = () => returnModal('customer');
ACT.supReturn = () => returnModal('supplier');
ACT.retView = d => {
  const r = d.k === 'sr' ? S.st.returns[d.id] : S.st.preturns[d.id]; if (!r) return;
  const html = returnHtml(r, d.k);
  const m = openModal(r.no, `<div class="doc" style="font-size:13px">${html}</div><div class="mf"><button class="btn p" data-p>Print / PDF</button></div>`, { wide: true, focus: false });
  $('[data-p]', m).onclick = () => printChoice('Print ' + r.no, html);
};
function returnHtml(r, k) {
  const st = S.st, pt = st.parties[r.party_id], cust = k === 'sr';
  const who = pt ? pt.name + (pt.phone ? ' · ' + pt.phone : '') : (r.walkin ? (r.walkin.name || 'Walk-in') + (r.walkin.phone ? ' · ' + r.walkin.phone : '') : 'Walk-in');
  let i = 0;
  const rows = r.items.map(it => { i++; const pr = st.products[it.product_id]; const q = it.t === 'unit' ? 1 : num(it.qty); const rate = cust ? num(it.price) : num(it.cost);
    return `<tr><td>${i}</td><td>${esc(pname(pr))}${it.imei ? `<div style="font-size:11px">IMEI ${esc(it.imei)}</div>` : ''}<div style="font-size:11px">${cust ? (it.cond === 'faulty' ? 'Faulty' : 'Good — back to stock') : (it.from === 'good' ? 'From good stock' : 'Faulty')}</div></td><td class="n">${q}</td><td class="n hide-th">${money(rate)}</td><td class="n">${money(rate * q)}</td></tr>`; }).join('');
  const credit = r.value - num(r.refund);
  return `${docHead(cust ? 'Return Receipt' : 'Return to Supplier', r.no, r.date)}<div class="d-box"><b>${cust ? 'Customer' : 'Supplier'}:</b> ${esc(who)}${r.sale_no ? '<br>Against invoice: ' + esc(r.sale_no) : ''}</div>
  <table><thead><tr><th>#</th><th>Item</th><th class="n">Qty</th><th class="n hide-th">Rate</th><th class="n">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <table class="d-tot"><tr class="b"><td>Return value</td><td class="n">${money(r.value)}</td></tr>${num(r.refund) ? `<tr><td>${cust ? 'Cash refunded' : 'Refund received'} (${METHODS[r.method] || 'Cash'})</td><td class="n">${money(r.refund)}</td></tr>` : ''}${pt && credit > 0.5 ? `<tr><td>${cust ? 'Credited to customer ledger' : 'Adjusted in supplier ledger'}</td><td class="n">${money(credit)}</td></tr>` : ''}${pt ? `<tr><td>Ledger balance after</td><td class="n">${money(Math.abs(balanceAfter(pt.id, r.no)))}</td></tr>` : ''}</table>
  ${r.note ? `<div>Note: ${esc(r.note)}</div>` : ''}<div class="sign"><div>${cust ? 'Customer' : 'Supplier'} signature</div><div>For ${esc(shopName())}</div></div>${docFoot(false)}`;
}
function returnModal(kind, sale, presetPid, presetImei) {
  const st = S.st, cust = kind === 'customer';
  const R = { mode: cust ? (sale ? (sale.party_id ? 'party' : 'walkin') : 'walkin') : 'party', party_id: sale ? sale.party_id || '' : '', wname: sale && sale.walkin ? sale.walkin.name || '' : '', wphone: sale && sale.walkin ? sale.walkin.phone || '' : '', sale_no: sale ? sale.no : '', items: [], refund: '', refundSet: false, method: 'cash', note: '', date: today() };
  if (sale) for (const it of sale.items) {
    if (it.t === 'unit') { const u = st.units[it.imei]; if (u && u.status === 'sold' && u.sale_id === sale.id) R.items.push({ t: 'unit', imei: it.imei, product_id: it.product_id, qty: 0, max: 1, price: it.price, cond: 'faulty' }); }
    else R.items.push({ t: 'qty', product_id: it.product_id, qty: 0, max: num(it.qty), price: it.price, cond: 'faulty' });
  }
  if (presetPid) R.items.push({ t: 'qty', product_id: presetPid, qty: st.defect[presetPid] || 1, cost: Math.round(st.avg[presetPid] || 0), from: 'faulty' });
  if (presetImei) { const u = st.units[presetImei]; R.items.push({ t: 'unit', imei: presetImei, product_id: u.product_id, qty: 1, max: 1, cost: u.cost }); if (u.purchase_id && st.purchases[u.purchase_id]) R.party_id = st.purchases[u.purchase_id].party_id || ''; }
  const parties = () => Object.values(S.st.parties).filter(x => x.type === (cust ? 'customer' : 'supplier')).sort((a, b) => a.name.localeCompare(b.name));
  const rate = it => cust ? num(it.price) : num(it.cost);
  const total = () => R.items.reduce((a, it) => a + rate(it) * num(it.qty), 0);
  const refundVal = () => R.refundSet ? num(R.refund) : (cust && R.mode === 'walkin' ? total() : 0);
  const m = openModal(cust ? 'Customer return' : 'Return to supplier', '<div id="rform"></div>', { wide: true, sticky: true });
  const draw = () => {
    $('#rform', m).innerHTML = `${cust ? `<div class="chips"><span class="chip ${R.mode === 'walkin' ? 'on' : ''}" data-md="walkin">Walk-in</span><span class="chip ${R.mode === 'party' ? 'on' : ''}" data-md="party">Ledger customer</span></div>` : ''}
    <div class="f2">${R.mode === 'party' ? `<div class="full"><label>${cust ? 'Customer' : 'Supplier'}</label><select data-r="party_id"><option value="">Select…</option>${parties().map(x => `<option value="${x.id}" ${x.id === R.party_id ? 'selected' : ''}>${esc(x.name)}${x.level === 'wholesale' ? ' (wholesale)' : ''}</option>`).join('')}</select></div>` : `<div><label>Name</label><input data-r="wname" value="${esc(R.wname)}"></div><div><label>Phone</label><input data-r="wphone" value="${esc(R.wphone)}" inputmode="tel"></div>`}
    ${cust ? `<div><label>Against invoice no. (optional)</label><div class="row"><input data-r="sale_no" class="grow" value="${esc(R.sale_no)}" placeholder="INV-0012"><button class="btn sm" data-load>Load</button></div></div>` : ''}<div><label>Date</label><input type="date" data-r="date" value="${R.date}"></div></div>
    <label>${cust ? 'Add returned item — scan IMEI or search part' : 'Add item to return — scan IMEI or search part'}</label><input data-q autocomplete="off" placeholder="IMEI, part name, code or model"><div data-sg></div>
    <h3>Items</h3>${R.items.length ? R.items.map((it, i) => { const pr = S.st.products[it.product_id];
      return `<div class="cartline" style="grid-template-columns:1fr 60px 96px 34px"><div><div class="t">${esc(pname(pr))}</div><div class="small mut">${it.imei ? 'IMEI ' + esc(it.imei) + ' · ' : ''}${it.max ? 'max ' + it.max + ' · ' : ''}${cust ? '' : (it.t === 'qty' ? (S.st.defect[it.product_id] || 0) + ' faulty / ' + (S.st.qty[it.product_id] || 0) + ' good' : '')}</div>
        <select data-i="${i}" data-f="${cust ? 'cond' : 'from'}" style="margin-top:4px;padding:5px 8px">${cust ? `<option value="faulty" ${it.cond === 'faulty' ? 'selected' : ''}>Faulty → faulty stock</option><option value="good" ${it.cond === 'good' ? 'selected' : ''}>Good → back to stock</option>` : it.t === 'qty' ? `<option value="faulty" ${it.from !== 'good' ? 'selected' : ''}>From faulty stock</option><option value="good" ${it.from === 'good' ? 'selected' : ''}>From good stock</option>` : '<option>This phone</option>'}</select></div>
        <input inputmode="numeric" data-i="${i}" data-f="qty" value="${esc(it.qty)}" ${it.t === 'unit' ? 'title="1 = return this phone"' : ''}><input inputmode="decimal" data-i="${i}" data-f="${cust ? 'price' : 'cost'}" value="${esc(cust ? it.price : it.cost)}"><button class="x" data-rm="${i}">×</button></div>`; }).join('') + '<div class="small mut" style="margin-top:4px">Qty · ' + (cust ? 'Price each (credited)' : 'Cost each') + '</div>' : '<div class="empty">No items yet</div>'}
    <div class="f3" style="margin-top:8px"><div><label>${cust ? 'Cash refund now (Rs)' : 'Refund received now (Rs)'}</label><input inputmode="decimal" data-r="refund" value="${esc(R.refundSet ? R.refund : '')}" placeholder="${cust && R.mode === 'walkin' ? 'full' : '0 = adjust in ledger'}"></div><div><label>Method</label>${methodSelect('m', R.method).replace('<select', '<select data-r="method"')}</div><div><label>Note</label><input data-r="note" value="${esc(R.note)}"></div></div>
    <div id="rtot" style="margin-top:10px"></div><div class="err" id="rerr"></div><div class="mf"><button class="btn p" data-save>Save return</button></div>`;
    tot();
  };
  const tot = () => { const t = total(), rf = refundVal(); $('#rtot', m).innerHTML = `<div class="sum"><span class="b">Return value</span><span class="b">${money(t)}</span><span>${cust ? 'Refunded now' : 'Refund received'}</span><span>${money(rf)}</span>${R.mode === 'party' ? `<span>${cust ? 'Credited to customer ledger' : 'Adjusted in supplier ledger'}</span><span>${money(t - rf)}</span>` : ''}</div>`; };
  const sugg = q => {
    const box = $('[data-sg]', m); q = String(q || '').trim().toLowerCase(); if (q.length < 2) { box.innerHTML = ''; return; }
    const have = new Set(R.items.map(i => i.imei).filter(Boolean));
    const units = Object.values(S.st.units).filter(u => !have.has(u.imei) && (cust ? u.status === 'sold' : ['in_stock', 'faulty'].includes(u.status)) && (u.imei.toLowerCase().includes(q) || pname(S.st.products[u.product_id]).toLowerCase().includes(q))).slice(0, 8);
    const prods = Object.values(S.st.products).filter(x => x.kind !== 'phone' && pmatch(x, q)).slice(0, 10);
    box.innerHTML = `<div class="sugg">${units.map(u => `<div class="li" data-au="${esc(u.imei)}"><div><div class="t">${esc(pname(S.st.products[u.product_id]))}</div><div class="m">IMEI ${esc(u.imei)} · ${esc(u.status === 'sold' ? 'sold for ' + money(u.sold_price) : u.status)}</div></div></div>`).join('')}${prods.map(x => `<div class="li" data-ap="${x.id}"><div><div class="t">${esc(pname(x))}</div><div class="m">${esc(x.cat || KIND_LABEL[x.kind])} · ${S.st.qty[x.id] || 0} good · ${S.st.defect[x.id] || 0} faulty</div></div></div>`).join('')}${!units.length && !prods.length ? '<div class="empty">Nothing found</div>' : ''}</div>`;
  };
  m.addEventListener('input', ev => { const el = ev.target; if (el.dataset.q != null) return sugg(el.value); if (el.dataset.r) { R[el.dataset.r] = el.value; if (el.dataset.r === 'refund') R.refundSet = el.value !== ''; } if (el.dataset.i) R.items[+el.dataset.i][el.dataset.f] = el.value; tot(); });
  m.addEventListener('change', ev => { const el = ev.target; if (el.dataset.r === 'party_id') { R.party_id = el.value; draw(); } });
  m.addEventListener('click', async ev => {
    const t = ev.target.closest('[data-md],[data-au],[data-ap],[data-rm],[data-load],[data-save]'); if (!t) return;
    if (t.dataset.md) { R.mode = t.dataset.md; R.refundSet = false; draw(); }
    if (t.dataset.au) { const u = S.st.units[t.dataset.au]; R.items.push({ t: 'unit', imei: u.imei, product_id: u.product_id, qty: 1, max: 1, price: u.sold_price || u.price, cost: u.cost, cond: 'faulty' }); draw(); }
    if (t.dataset.ap) { const x = S.st.products[t.dataset.ap]; R.items.push({ t: 'qty', product_id: x.id, qty: 1, price: priceFor(x, (S.st.parties[R.party_id] || {}).level), cost: Math.round(S.st.avg[x.id] || 0), cond: 'faulty', from: (S.st.defect[x.id] || 0) > 0 ? 'faulty' : 'good' }); draw(); }
    if (t.dataset.rm != null) { R.items.splice(+t.dataset.rm, 1); draw(); }
    if (t.dataset.load != null) { const s = Object.values(S.st.sales).find(x => x.no.toLowerCase() === String(R.sale_no).trim().toLowerCase() && !x.void); if (!s) return toast('Invoice not found', true); m.close(); returnModal('customer', s); }
    if (t.dataset.save != null) {
      const err = x => { $('#rerr', m).textContent = x; };
      const lines = R.items.filter(it => num(it.qty) > 0);
      if (!lines.length) return err('Enter the quantity returned for at least one item.');
      if (R.mode === 'party' && !R.party_id) return err('Select the ' + (cust ? 'customer' : 'supplier') + '.');
      for (const it of lines) {
        const pr = S.st.products[it.product_id];
        if (it.max && num(it.qty) > it.max) return err('Only ' + it.max + ' of ' + pname(pr) + ' on this invoice.');
        if (it.t === 'unit' && num(it.qty) !== 1) return err('Phone quantity must be 1.');
        if (it.t === 'unit') { const u = S.st.units[it.imei]; if (cust ? u.status !== 'sold' : !['in_stock', 'faulty'].includes(u.status)) return err('IMEI ' + it.imei + ' is not ' + (cust ? 'sold' : 'in stock') + '.'); }
        if (!cust && it.t === 'qty') { const have = it.from === 'good' ? (S.st.qty[it.product_id] || 0) : (S.st.defect[it.product_id] || 0); if (num(it.qty) > have) return err('Only ' + have + ' ' + (it.from === 'good' ? 'good' : 'faulty') + ' ' + pname(pr) + ' in stock.'); }
      }
      const t2 = lines.reduce((a, it) => a + rate(it) * num(it.qty), 0), rf = refundVal();
      if (cust && R.mode === 'walkin' && Math.abs(t2 - rf) > 0.5) return err('Walk-in customer: refund must equal the return value (or use a Ledger customer to give credit).');
      const id = uid();
      if (cust) {
        const no = nextNo('SR');
        await emit('sale.return', { id, no, date: R.date || today(), party_id: R.mode === 'party' ? R.party_id : null, walkin: R.mode === 'walkin' ? { name: R.wname, phone: R.wphone } : null, sale_no: R.sale_no || '', items: lines.map(it => it.t === 'unit' ? { t: 'unit', imei: it.imei, price: num(it.price), cond: it.cond } : { t: 'qty', product_id: it.product_id, qty: num(it.qty), price: num(it.price), cond: it.cond }), refund: rf, method: R.method, note: R.note });
        m.close(); toast('Return ' + no + ' saved'); printChoice('Print return receipt', returnHtml(S.st.returns[id], 'sr'));
      } else {
        const no = nextNo('PR');
        await emit('purchase.return', { id, no, date: R.date || today(), party_id: R.party_id, items: lines.map(it => it.t === 'unit' ? { t: 'unit', imei: it.imei, cost: num(it.cost) } : { t: 'qty', product_id: it.product_id, qty: num(it.qty), cost: num(it.cost), from: it.from || 'faulty' }), refund: rf, method: R.method, note: R.note });
        m.close(); toast('Return ' + no + ' saved'); printChoice('Print return slip', returnHtml(S.st.preturns[id], 'pr'));
      }
    }
  });
  draw();
}

// ================= WhatsApp invoice text =================
const invPhone = s => s.party_id ? (S.st.parties[s.party_id] || {}).phone : (s.walkin && s.walkin.phone);
function invoiceText(s) {
  const st = S.st, lines = s.items.map(it => { const pr = st.products[it.product_id]; return it.t === 'unit' ? `• ${pname(pr)} (IMEI ${it.imei}) — ${money(it.price)}` : `• ${it.qty} × ${pname(pr)} @ ${money(it.price)} = ${money(it.price * it.qty)}`; });
  const p = s.party_id && st.parties[s.party_id];
  return `${shopName()}\n${s.level === 'wholesale' ? 'Wholesale invoice' : 'Invoice'} ${s.no} · ${fmtDate(s.date)}\n\n${lines.join('\n')}\n${num(s.discount) ? '\nDiscount: ' + money(s.discount) : ''}\nTotal: ${money(s.total)}${s.tradein ? '\nExchange phone: ' + money(s.tradein.value) : ''}\nPaid: ${money(s.paid)}${s.due > 0.5 ? '\nBalance: ' + money(s.due) : ''}${p ? '\nTotal ledger balance: ' + money(balanceAfter(p.id, s.no)) : ''}\n\nShukriya!`;
}

// ================= Price list (for wholesale customers) =================
ACT.priceList = () => {
  const allCats = [...new Set([...PART_CATS, ...ACC_CATS])];
  const m = openModal('Price list', `<form><div class="f2">
    <div><label>Prices</label><select name="level"><option value="wholesale">Wholesale prices</option><option value="retail">Retail prices</option></select></div>
    <div><label>Category</label><select name="cat"><option value="">All categories</option>${allCats.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
    <div class="full"><label>Include</label><div class="row"><label style="margin:0"><input type="checkbox" name="part" checked style="width:auto"> Spare parts</label><label style="margin:0"><input type="checkbox" name="accessory" checked style="width:auto"> Accessories</label><label style="margin:0"><input type="checkbox" name="phone" style="width:auto"> Phones</label></div></div>
    <div class="full row"><label style="margin:0"><input type="checkbox" name="instock" checked style="width:auto"> Only items in stock</label><label style="margin:0"><input type="checkbox" name="showqty" style="width:auto"> Show stock quantity</label></div>
  </div><div class="mf"><button type="button" class="btn" data-copy>Copy for WhatsApp</button><button class="btn p">PDF / Print</button></div></form>`);
  const opts = () => { const f = formData($('form', m)); return { level: f.level, cat: f.cat, kinds: ['part', 'accessory', 'phone'].filter(k => f[k]), instock: !!f.instock, showqty: !!f.showqty }; };
  $('form', m).onsubmit = ev => { ev.preventDefault(); const o = opts(); m.close(); printDoc(priceListHtml(o), 'a4'); };
  $('[data-copy]', m).onclick = async () => { const txt = priceListText(opts()); try { await navigator.clipboard.writeText(txt); toast('Price list copied — paste it in WhatsApp'); } catch { openModal('Copy this text', `<textarea style="min-height:300px">${esc(txt)}</textarea>`); } };
};
function priceListGroups(o) {
  const st = S.st, groups = {};
  for (const p of Object.values(st.products)) {
    if (!o.kinds.includes(p.kind)) continue;
    if (o.cat && p.kind !== 'phone' && (p.cat || 'Other') !== o.cat) continue;
    if (o.cat && p.kind === 'phone') continue;
    const q = stockOf(p.id); if (o.instock && q <= 0) continue;
    const price = priceFor(p, o.level); if (!price) continue;
    const g = p.kind === 'phone' ? 'Mobile phones' : (p.cat || KIND_LABEL[p.kind]);
    (groups[g] = groups[g] || []).push({ p, price, q });
  }
  for (const g in groups) groups[g].sort((a, b) => pname(a.p).localeCompare(pname(b.p)));
  return groups;
}
function priceListHtml(o) {
  const groups = priceListGroups(o);
  const body = Object.keys(groups).sort().map(g => `<h3 style="margin:12px 0 4px">${esc(g)}</h3><table><thead><tr><th>Item</th><th>Fits / details</th>${o.showqty ? '<th class="n">Stock</th>' : ''}<th class="n">Price</th></tr></thead><tbody>${groups[g].map(x => `<tr><td>${esc(pname(x.p))}${x.p.sku ? ` <span style="font-size:10px">(${esc(x.p.sku)})</span>` : ''}</td><td>${esc(x.p.compat || '')}</td>${o.showqty ? `<td class="n">${x.q}</td>` : ''}<td class="n">${money(x.price)}</td></tr>`).join('')}</tbody></table>`).join('');
  return `${docHead((o.level === 'wholesale' ? 'Wholesale' : 'Retail') + ' Price List', '', today())}${body || '<p>No items match.</p>'}<div class="d-foot">Prices may change without notice. Stock subject to availability.</div><div class="d-pb">Software by PokitBio</div>`;
}
function priceListText(o) {
  const groups = priceListGroups(o);
  return `*${shopName()} — ${o.level === 'wholesale' ? 'Wholesale' : 'Retail'} price list* (${fmtDate(today())})\n` + Object.keys(groups).sort().map(g => `\n*${g}*\n` + groups[g].map(x => `${pname(x.p)}${x.p.compat ? ' (' + x.p.compat + ')' : ''} — ${money(x.price)}`).join('\n')).join('\n');
}

// ================= STOCK =================
function vStock() {
  const tab = S.ui.stockTab || 'part';
  const cat = S.ui.stockCat || '';
  S.ui.list = () => {
    const st = S.st, q = String(S.ui.stockQ || '').toLowerCase().trim();
    let out = '';
    const qi = cleanImei(q);
    if (qi.length >= 5 && /^\d+$/.test(qi)) {
      const hits = Object.values(st.units).filter(u => u.imei.includes(qi) || (u.imei2 || '').includes(qi)).slice(0, 10);
      out += `<h3>IMEI search</h3><div class="list">${hits.length ? hits.map(u => `<div class="li" data-act="unit" data-imei="${esc(u.imei)}"><div><div class="t">${esc(u.imei)} · ${esc(pname(st.products[u.product_id]))}</div><div class="m">${esc(u.hist.length ? u.hist[u.hist.length - 1].text : '')}</div></div><div class="r">${unitTag(u)}</div></div>`).join('') : '<div class="empty">This IMEI has never been in this shop</div>'}</div>`;
    }
    let ps = Object.values(st.products);
    if (tab === 'new') ps = ps.filter(p => p.kind === 'phone' && (st.pstock[p.id] || {}).new);
    if (tab === 'used') ps = ps.filter(p => p.kind === 'phone' && (st.pstock[p.id] || {}).used);
    if (tab === 'models') ps = ps.filter(p => p.kind === 'phone');
    if (tab === 'accessory' || tab === 'part') ps = ps.filter(p => p.kind === tab && (!cat || (p.cat || 'Other') === cat));
    if (tab === 'faulty') { ps = ps.filter(p => (st.defect[p.id] || 0) > 0 || unitsOf(p.id, 'faulty').length); }
    if (q && !(qi.length >= 5 && /^\d+$/.test(qi))) ps = ps.filter(p => pmatch(p, q));
    ps.sort((a, b) => pname(a).localeCompare(pname(b)));
    const showCost = !is('repairer');
    out += `<div class="list">${ps.length ? ps.map(p => {
      const k = st.pstock[p.id] || { new: 0, used: 0 };
      const flt = (st.defect[p.id] || 0) + unitsOf(p.id, 'faulty').length;
      const cnt = tab === 'faulty' ? flt : p.kind === 'phone' ? (tab === 'new' ? k.new : tab === 'used' ? k.used : k.new + k.used) : (st.qty[p.id] || 0);
      const low = num(p.min) > 0 && stockOf(p.id) <= num(p.min);
      return `<div class="li" data-act="product" data-id="${p.id}"><div><div class="t">${esc(pname(p))}${p.sku ? ' <span class="small mut">' + esc(p.sku) + '</span>' : ''}</div><div class="m">${p.kind === 'phone' ? `${k.new} new · ${k.used} used` : esc(p.cat || KIND_LABEL[p.kind])}${p.compat ? ' · fits ' + esc(p.compat) : ''}</div><div class="m">${p.price ? 'Retail ' + money(p.price) : ''}${num(p.wprice) ? ' · Wholesale ' + money(p.wprice) : ''}${showCost && p.kind !== 'phone' && st.avg[p.id] ? ' · cost ' + money(st.avg[p.id]) : ''}${flt && tab !== 'faulty' ? ' · <span class="neg">' + flt + ' faulty</span>' : ''}</div></div><div class="r"><div class="t ${low || tab === 'faulty' ? 'neg' : ''}">${cnt}</div><div class="small mut">${tab === 'faulty' ? 'faulty' : 'in stock'}</div></div></div>`;
    }).join('') : '<div class="empty">Nothing here yet</div>'}</div>`;
    return out;
  };
  const tabs = [['part', 'Spare parts'], ['accessory', 'Accessories'], ['new', 'New phones'], ['used', 'Used phones'], ['models', 'All phone models'], ['faulty', 'Faulty']];
  const cats = tab === 'part' ? PART_CATS : tab === 'accessory' ? ACC_CATS : null;
  return `<div class="row between"><h2>Stock</h2><div class="row">${!is('repairer') ? '<button class="btn" data-act="priceList">Price list PDF</button>' : ''}${is('owner', 'manager') ? '<button class="btn p" data-act="productNew">+ Add item</button>' : ''}</div></div>
  <div class="chips">${tabs.map(([k, l]) => `<span class="chip ${tab === k ? 'on' : ''}" data-act="stockTab" data-v="${k}">${l}</span>`).join('')}</div>
  ${cats ? `<div class="chips"><span class="chip ${!cat ? 'on' : ''}" data-act="ui" data-k="stockCat" data-v="">All</span>${cats.map(c => `<span class="chip ${cat === c ? 'on' : ''}" data-act="ui" data-k="stockCat" data-v="${esc(c)}">${esc(c)}</span>`).join('')}</div>` : ''}
  <input data-ui="stockQ" value="${esc(S.ui.stockQ || '')}" placeholder="Search part, code, compatible model — or type an IMEI to check its history" style="margin-bottom:10px">
  ${stockValueLine()}<div id="list">${S.ui.list()}</div>`;
}
function stockValueLine() {
  if (!canProfit() && !is('manager')) return '';
  const st = S.st; let ph = 0, ac = 0;
  for (const k of Object.values(st.pstock)) ph += k.cost;
  for (const p of Object.values(st.products)) if (p.kind !== 'phone') ac += Math.max(st.qty[p.id] || 0, 0) * (st.avg[p.id] || 0);
  return `<div class="small mut" style="margin-bottom:8px">Stock value at cost: phones ${money(ph)} · accessories & parts ${money(ac)}</div>`;
}
ACT.stockTab = d => { S.ui.stockTab = d.v; S.ui.stockCat = ''; render(); };
const unitTag = u => ({ faulty: '<span class="tag red">Faulty</span>', in_stock: '<span class="tag new">In stock</span>', sold: '<span class="tag blue">Sold</span>', returned: '<span class="tag">Returned</span>', lost: '<span class="tag red">Lost</span>', void: '<span class="tag">Cancelled</span>' }[u.status] || '');
ACT.productNew = () => productModal(null, {});
ACT.product = d => productView(d.id);
function productModal(id, opt) {
  const p = id ? S.st.products[id] : { kind: opt.kind || 'phone' };
  const brands = [...new Set(Object.values(S.st.products).map(x => x.brand).filter(Boolean))].sort();
  const catOpts = k => (k === 'accessory' ? ACC_CATS : PART_CATS).map(c => `<option ${p.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
  const m = openModal(id ? 'Edit ' + pname(p) : 'Add item', `<form><div class="f2">
    <div><label>Type</label><select name="kind" ${id ? 'disabled' : ''}>${Object.entries(KIND_LABEL).map(([k, v]) => `<option value="${k}" ${p.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div class="pf"><label>Category</label><select name="cat">${catOpts(p.kind)}</select></div>
    <div><label>Brand</label><input name="brand" list="brandl" value="${esc(p.brand || '')}" required placeholder="Samsung, Apple, Infinix, OEM…"><datalist id="brandl">${brands.map(b => `<option value="${esc(b)}">`).join('')}</datalist></div>
    <div><label>Model / item name</label><input name="model" value="${esc(p.model || '')}" required placeholder="Galaxy A15 / A15 LCD / Y20 battery"></div>
    <div><label>Variant / quality</label><input name="variant" value="${esc(p.variant || '')}" placeholder="8/256 · OLED · Original · Copy"></div>
    <div class="pf"><label>Code / SKU</label><input name="sku" value="${esc(p.sku || '')}" placeholder="e.g. LCD-A15-OLED"></div>
    <div class="pf full"><label>Fits these models (compatible)</label><input name="compat" value="${esc(p.compat || '')}" placeholder="A15, A15 5G, A25"></div>
    <div><label>Retail price (Rs)</label><input name="price" inputmode="decimal" value="${esc(p.price || '')}"></div>
    <div><label>Wholesale price (Rs)</label><input name="wprice" inputmode="decimal" value="${esc(p.wprice || '')}" placeholder="for dealers / technicians"></div>
    <div><label>Low stock alert at</label><input name="min" inputmode="numeric" value="${esc(p.min || '')}" placeholder="0 = off"></div>
  </div><div class="err"></div><div class="mf"><button class="btn p">Save</button></div></form>`);
  const kindSel = $('select[name=kind]', m);
  const showPf = () => { const k = kindSel.value; $$('.pf', m).forEach(e => e.style.display = k === 'phone' ? 'none' : ''); $('select[name=cat]', m).innerHTML = catOpts(k); };
  kindSel.onchange = showPf; showPf();
  $('form', m).onsubmit = async ev => {
    ev.preventDefault(); const f = formData(ev.target); const kind = id ? p.kind : f.kind;
    const data = { brand: f.brand, model: f.model, variant: f.variant, price: num(f.price), wprice: num(f.wprice), min: num(f.min), ...(kind === 'phone' ? {} : { cat: f.cat, sku: f.sku, compat: f.compat }) };
    const dup = Object.values(S.st.products).find(x => x.id !== id && pname(x).toLowerCase() === pname(data).toLowerCase() && (id ? x.kind === p.kind : x.kind === f.kind));
    if (dup) { $('.err', m).textContent = 'This item already exists.'; return; }
    if (id) { await emit('product.update', { id, ...data }); m.close(); toast('Saved'); }
    else { const nid = uid(); await emit('product.add', { id: nid, kind: f.kind, ...data }); m.close(); toast('Added'); if (opt.onSave) opt.onSave(nid); }
  };
}
function productView(id) {
  const st = S.st, p = st.products[id]; if (!p) return;
  const isPhone = p.kind === 'phone';
  const units = isPhone ? unitsOf(id) : [];
  const moves = (st.moves[id] || []).slice(-30).reverse();
  const showCost = !is('repairer');
  const sold = isPhone ? unitsOf(id, 'sold').length : 0;
  const flt = st.defect[id] || 0;
  const m = openModal(pname(p), `<div class="small mut">${esc(p.cat || KIND_LABEL[p.kind])}${p.sku ? ' · code ' + esc(p.sku) : ''}${p.compat ? ' · fits ' + esc(p.compat) : ''}</div>
    <div class="small mut">Retail ${money(p.price)}${num(p.wprice) ? ' · Wholesale ' + money(p.wprice) : ''}${num(p.min) ? ' · alert at ' + p.min : ''}</div>
    ${!isPhone && (flt || is('owner', 'manager')) ? `<div class="notice ${flt ? 'warn' : ''}" style="margin-top:10px"><b>Faulty pieces: ${flt}</b>${is('owner', 'manager') ? `<div class="row" style="margin-top:6px"><button class="btn sm" data-fx="mark">Move good → faulty</button>${flt ? '<button class="btn sm" data-fx="fix">Faulty checked OK → stock</button><button class="btn sm" data-fx="scrap">Scrap faulty</button><button class="btn sm" data-fx="sup">Return to supplier</button>' : ''}</div>` : ''}</div>` : ''}
    ${isPhone ? `<h3>In stock (${units.length})</h3>${units.length ? `<div class="tw"><table class="t"><tr><th>IMEI</th><th>Type</th>${showCost ? '<th class="n">Cost</th>' : ''}<th class="n">Sale</th><th></th></tr>${units.map(u => `<tr><td>${esc(u.imei)}${u.color ? '<div class="small mut">' + esc(u.color) + '</div>' : ''}${u.notes ? '<div class="small mut">' + esc(u.notes) + '</div>' : ''}</td><td><span class="tag ${u.condition === 'used' ? 'used' : 'new'}">${u.condition === 'used' ? 'Used' : 'New'}</span></td>${showCost ? `<td class="n">${money(u.cost)}</td>` : ''}<td class="n">${money(u.price)}</td><td><button class="btn sm" data-u="${esc(u.imei)}">Open</button></td></tr>`).join('')}</table></div>` : '<div class="empty">None in stock</div>'}<div class="small mut">${sold} sold so far</div>`
    : `<h3>In stock: ${st.qty[id] || 0}</h3>${showCost ? `<div class="small mut">Average cost ${money(st.avg[id] || 0)}</div>` : ''}
       <h3>Movement</h3>${moves.length ? `<div class="tw"><table class="t"><tr><th>Date</th><th>Detail</th><th class="n">Qty</th></tr>${moves.map(x => `<tr><td>${fmtDate(x.date)}</td><td>${esc(x.desc)}</td><td class="n ${x.n < 0 ? 'neg' : 'pos'}">${x.n > 0 ? '+' : ''}${x.n}</td></tr>`).join('')}</table></div>` : '<div class="empty">No movement</div>'}`}
    <div class="mf">${is('owner', 'manager') ? `${!isPhone ? '<button class="btn" data-adj>Adjust stock</button>' : ''}<button class="btn" data-e>Edit</button>` : ''}</div>`, { wide: true, focus: false });
  $$('[data-u]', m).forEach(b => b.onclick = () => unitView(b.dataset.u));
  $$('[data-fx]', m).forEach(b => b.onclick = () => {
    const act = b.dataset.fx; if (act === 'sup') { m.close(); return returnModal('supplier', null, id); }
    const t = { mark: 'Move good stock to faulty', fix: 'Faulty checked OK — back to stock', scrap: 'Scrap faulty pieces' }[act];
    const mm = openModal(t + ' — ' + pname(p), `<form><div class="f2"><div><label>Quantity</label><input name="qty" inputmode="numeric" required value="1"></div><div><label>Reason</label><input name="reason" placeholder="Dead on arrival / tested OK / broken"></div></div><div class="mf"><button class="btn p">Save</button></div></form>`);
    $('form', mm).onsubmit = async ev => { ev.preventDefault(); const f = formData(ev.target); const n = num(f.qty); if (n <= 0) return; if (act === 'mark' && n > (st.qty[id] || 0)) return toast('Only ' + (st.qty[id] || 0) + ' in good stock', true); if (act !== 'mark' && n > flt) return toast('Only ' + flt + ' faulty', true); await emit('stock.defect', { product_id: id, qty: n, action: act, reason: f.reason, date: today() }); mm.close(); m.close(); productView(id); toast('Updated'); };
  });
  const e = $('[data-e]', m); if (e) e.onclick = () => { m.close(); productModal(id, {}); };
  const a = $('[data-adj]', m); if (a) a.onclick = () => {
    const mm = openModal('Adjust stock — ' + pname(p), `<form><p class="small mut">Use + for extra stock found / opening stock, − for damaged, lost or used in shop.</p><div class="f2"><div><label>Quantity (+ or −)</label><input name="qty" required inputmode="numeric" placeholder="e.g. 10 or -2"></div><div><label>Cost each (for +)</label><input name="cost" inputmode="decimal" value="${Math.round(st.avg[id] || 0) || ''}"></div><div class="full"><label>Reason</label><input name="reason" required placeholder="Opening stock / damaged / counted"></div></div><div class="mf"><button class="btn p">Save</button></div></form>`);
    $('form', mm).onsubmit = async ev => { ev.preventDefault(); const f = formData(ev.target); if (!num(f.qty)) return; await emit('stock.adjust', { product_id: id, qty: num(f.qty), cost: f.cost === '' ? null : num(f.cost), reason: f.reason, date: today() }); mm.close(); m.close(); productView(id); toast('Stock updated'); };
  };
}
ACT.unit = d => unitView(d.imei);
function unitView(imei) {
  const st = S.st, u = st.units[imei]; if (!u) return;
  const p = st.products[u.product_id]; const dt = u.details || {};
  const m = openModal('IMEI ' + u.imei, `<div class="t">${esc(pname(p))} ${unitTag(u)} <span class="tag ${u.condition === 'used' ? 'used' : 'new'}">${u.condition === 'used' ? 'Used' : 'New'}</span></div>
    <div class="small mut" style="margin:4px 0 8px">${u.imei2 ? 'IMEI 2: ' + esc(u.imei2) + ' · ' : ''}${u.color ? esc(u.color) + ' · ' : ''}${dt.grade ? 'Grade ' + esc(dt.grade) + ' · ' : ''}${dt.battery ? 'Battery ' + esc(dt.battery) + ' · ' : ''}${dt.pta ? 'PTA: ' + esc(dt.pta) + ' · ' : ''}${dt.box ? esc(dt.box) : ''}</div>
    ${u.notes ? `<div class="small">${esc(u.notes)}</div>` : ''}
    <div class="sum" style="margin:10px 0">${!is('repairer') ? `<span>Cost</span><span>${money(u.cost)}</span>` : ''}<span>Sale price</span><span>${money(u.price)}</span>${u.sold_price != null && u.status === 'sold' ? `<span>Sold for</span><span>${money(u.sold_price)}</span>` : ''}</div>
    <h3>History</h3><div class="timeline">${u.hist.map(h => `<div><b>${fmtDate(h.date)}</b> — ${esc(h.text)} ${h.ref ? '<span class="mut">(' + esc(h.ref) + ')</span>' : ''}</div>`).join('')}</div>
    ${is('owner', 'manager') ? `<div class="mf">${u.status === 'in_stock' ? '<button class="btn d" data-s="faulty">Mark faulty</button><button class="btn d" data-s="lost">Lost / damaged</button><button class="btn" data-pr>Change price</button>' : ''}${u.status === 'in_stock' || u.status === 'faulty' ? '<button class="btn d" data-sr>Return to supplier</button>' : ''}${u.status === 'returned' || u.status === 'lost' || u.status === 'faulty' ? '<button class="btn" data-s="in_stock">Back in stock</button>' : ''}</div>` : ''}`, { focus: false });
  $$('[data-s]', m).forEach(b => b.onclick = () => voidModal('Change status', 'IMEI ' + u.imei, async reason => { await emit('unit.update', { imei: u.imei, status: b.dataset.s, reason, date: today() }); m.close(); toast('Updated'); }));
  const srb = $('[data-sr]', m); if (srb) srb.onclick = () => { m.close(); returnModal('supplier', null, null, u.imei); };
  const pr = $('[data-pr]', m); if (pr) pr.onclick = () => {
    const mm = openModal('Sale price', `<form><label>Sale price (Rs)</label><input name="price" inputmode="decimal" value="${u.price || ''}" required><label>Notes</label><input name="notes" value="${esc(u.notes)}"><div class="mf"><button class="btn p">Save</button></div></form>`);
    $('form', mm).onsubmit = async ev => { ev.preventDefault(); const f = formData(ev.target); await emit('unit.update', { imei: u.imei, price: num(f.price), notes: f.notes }); mm.close(); m.close(); unitView(imei); };
  };
}

// ================= BUY =================
function purchaseList(arr) {
  if (!arr.length) return '<div class="list"><div class="empty">No purchases yet</div></div>';
  return `<div class="list">${arr.map(p => `<div class="li" data-act="purView" data-id="${p.id}"><div><div class="t">${esc(p.no)} · ${esc(p.mode === 'used' ? (p.seller && p.seller.name) : ((S.st.parties[p.party_id] || {}).name || 'Cash purchase'))} ${p.mode === 'used' ? '<span class="tag used">Used phone</span>' : ''} ${p.void ? '<span class="tag red">Cancelled</span>' : ''}${p.pending ? ' <span class="tag gold">not synced</span>' : ''}</div><div class="m">${fmtDate(p.date)} · ${p.items.reduce((a, b) => a + b.count, 0)} pcs · by ${esc(p.by)}</div></div><div class="r"><div class="t">${money(p.total)}</div>${p.due > 0.5 && !p.void ? `<div class="small neg">${money(p.due)} unpaid</div>` : ''}</div></div>`).join('')}</div>`;
}
function vBuy() {
  const arr = Object.values(S.st.purchases).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 30);
  return `<h2>Buy</h2><div class="tiles" style="grid-template-columns:1fr 1fr">
    <div class="tile" style="cursor:pointer" data-act="buyStock"><div class="v">📦 New stock</div><div class="s">From a supplier / dealer — new phones (with IMEIs), accessories, parts</div></div>
    <div class="tile" style="cursor:pointer" data-act="buyUsed"><div class="v">📱 Used phone</div><div class="s">Buy a second-hand phone from a customer — with CNIC and seller declaration</div></div></div>
  <h3>Recent purchases</h3>${purchaseList(arr)}`;
}
ACT.buyStock = () => purchaseModal();
ACT.buyUsed = () => usedModal();
ACT.purView = d => {
  const p = S.st.purchases[d.id]; if (!p) return;
  const html = p.mode === 'used' ? usedReceiptHtml(p) : purchaseHtml(p);
  const canVoid = is('owner') && !p.void && p.items.every(it => { const pr = S.st.products[it.product_id]; return !pr || pr.kind !== 'phone' || (it.imeis || []).every(x => { const u = S.st.units[cleanImei(x.imei)]; return u && u.purchase_id === p.id && u.status === 'in_stock'; }); });
  const m = openModal(p.no, `<div class="doc" style="font-size:13px">${html}</div><div class="mf">${canVoid ? '<button class="btn d" data-v>Cancel purchase</button>' : ''}<button class="btn p" data-p>Print / PDF</button></div>`, { wide: true, focus: false });
  $('[data-p]', m).onclick = () => printChoice('Print ' + p.no, html, p.mode !== 'used');
  const v = $('[data-v]', m); if (v) v.onclick = () => voidModal('Cancel ' + p.no, 'Items are removed from stock and payment is reversed.', async reason => { await emit('purchase.void', { id: p.id, reason, date: today() }); m.close(); toast('Purchase cancelled'); });
};
function purchaseModal() {
  const st = S.st;
  const P = { party_id: '', date: today(), items: [{ product_id: '', condition: 'new', cost: '', price: '', imeis: '', qty: '' }], paid: '', method: 'cash', note: '' };
  const sups = () => Object.values(S.st.parties).filter(x => x.type === 'supplier').sort((a, b) => a.name.localeCompare(b.name));
  const prods = () => Object.values(S.st.products).sort((a, b) => (a.kind + pname(a)).localeCompare(b.kind + pname(b)));
  const total = () => P.items.reduce((a, it) => { const pr = S.st.products[it.product_id]; if (!pr) return a; return a + num(it.cost) * (pr.kind === 'phone' ? parseImeis(it.imeis).length : num(it.qty)); }, 0);
  const m = openModal('New stock purchase', '<div id="pform"></div>', { wide: true, sticky: true });
  const draw = () => {
    $('#pform', m).innerHTML = `<div class="f2"><div><label>Supplier</label><div class="row"><select class="grow" data-p="party_id"><option value="">Cash purchase (no ledger)</option>${sups().map(s => `<option value="${s.id}" ${s.id === P.party_id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select><button class="btn sm" data-ns>+ New</button></div></div><div><label>Date</label><input type="date" data-p="date" value="${P.date}"></div></div>
    ${P.items.map((it, i) => { const pr = S.st.products[it.product_id]; const ph = pr && pr.kind === 'phone';
      return `<div class="itembox"><div class="row"><select class="grow" data-i="${i}" data-f="product_id"><option value="">Select item / model…</option>${['phone', 'accessory', 'part'].map(k => `<optgroup label="${KIND_LABEL[k]}">${prods().filter(x => x.kind === k).map(x => `<option value="${x.id}" ${x.id === it.product_id ? 'selected' : ''}>${esc(pname(x))}</option>`).join('')}</optgroup>`).join('')}</select><button class="btn sm" data-np="${i}">+ New model</button>${P.items.length > 1 ? `<button class="x" style="width:34px" data-rm="${i}">×</button>` : ''}</div>
      ${pr ? `<div class="f3">${ph ? `<div><label>Condition</label><select data-i="${i}" data-f="condition"><option value="new" ${it.condition === 'new' ? 'selected' : ''}>New (box pack)</option><option value="used" ${it.condition === 'used' ? 'selected' : ''}>Used</option></select></div>` : `<div><label>Quantity</label><input inputmode="numeric" data-i="${i}" data-f="qty" value="${esc(it.qty)}"></div>`}
        <div><label>Cost each (Rs)</label><input inputmode="decimal" data-i="${i}" data-f="cost" value="${esc(it.cost)}"></div><div><label>${ph ? 'Sale price (Rs)' : 'Retail price (Rs)'}</label><input inputmode="decimal" data-i="${i}" data-f="price" value="${esc(it.price || pr.price || '')}"></div>${ph ? '' : `<div><label>Wholesale price (Rs)</label><input inputmode="decimal" data-i="${i}" data-f="wprice" value="${esc(it.wprice || pr.wprice || '')}"></div>`}
        ${ph ? `<div class="full"><label>IMEIs — scan one per line (optional: IMEI1 / IMEI2 / color)</label><textarea data-i="${i}" data-f="imeis" placeholder="356789012345678\n356789012345679 / 356789012345680 / Black">${esc(it.imeis)}</textarea><div class="small mut" data-cnt="${i}">${parseImeis(it.imeis).length} phones</div></div>` : ''}</div>` : ''}</div>`; }).join('')}
    <button class="btn sm" data-add>+ Add another item</button>
    <div class="f3" style="margin-top:8px"><div><label>Paid now (Rs)</label><input inputmode="decimal" data-p="paid" value="${esc(P.paid)}" placeholder="0"></div><div><label>Paid by</label>${methodSelect('m', P.method).replace('<select', '<select data-p="method"')}</div><div><label>Note / bill no.</label><input data-p="note" value="${esc(P.note)}"></div></div>
    <div id="ptot" style="margin-top:10px"></div><div class="err" id="perr"></div><div class="mf"><button class="btn p" data-save>Save purchase</button></div>`;
    tot();
  };
  const tot = () => { const t = total(), paid = num(P.paid); $('#ptot', m).innerHTML = `<div class="sum"><span class="b">Total</span><span class="b">${money(t)}</span><span>Paid</span><span>${money(paid)}</span><span>${P.party_id ? 'Goes to supplier ledger' : 'Unpaid'}</span><span class="${t - paid > 0 ? 'neg' : ''}">${money(t - paid)}</span></div>`; $$('[data-cnt]', m).forEach(e => e.textContent = parseImeis(P.items[+e.dataset.cnt].imeis).length + ' phones'); };
  m.addEventListener('input', ev => { const el = ev.target; if (el.dataset.p) P[el.dataset.p] = el.value; if (el.dataset.i) P.items[+el.dataset.i][el.dataset.f] = el.value; tot(); });
  m.addEventListener('change', ev => { const el = ev.target; if (el.dataset.f === 'product_id' || el.dataset.p === 'party_id') { if (el.dataset.i) { const it = P.items[+el.dataset.i]; it.product_id = el.value; const pr = S.st.products[el.value]; it.price = pr ? pr.price || '' : ''; } else P.party_id = el.value; draw(); } });
  m.addEventListener('click', async ev => {
    const t = ev.target;
    if (t.dataset.add != null) { P.items.push({ product_id: '', condition: 'new', cost: '', price: '', imeis: '', qty: '' }); draw(); }
    if (t.dataset.rm != null) { P.items.splice(+t.dataset.rm, 1); draw(); }
    if (t.dataset.np != null) { const i = +t.dataset.np; productModal(null, { onSave: id => { P.items[i].product_id = id; draw(); } }); }
    if (t.dataset.ns != null) partyModal(null, 'supplier', id => { P.party_id = id; draw(); });
    if (t.dataset.save != null) {
      const err = msg => { $('#perr', m).textContent = msg; };
      const items = []; const seen = new Set();
      for (const it of P.items) {
        const pr = S.st.products[it.product_id]; if (!pr) return err('Select an item in every row (or remove the empty row).');
        if (num(it.cost) <= 0) return err('Enter the cost for ' + pname(pr));
        if (pr.kind === 'phone') {
          const ims = parseImeis(it.imeis); if (!ims.length) return err('Scan the IMEIs for ' + pname(pr));
          for (const x of ims) { if (seen.has(x.imei)) return err('IMEI repeated: ' + x.imei); seen.add(x.imei); const u = S.st.units[x.imei]; if (u && u.status === 'in_stock') return err('IMEI already in stock: ' + x.imei); }
          items.push({ product_id: pr.id, condition: it.condition, cost: num(it.cost), price: num(it.price), imeis: ims });
        } else { if (num(it.qty) <= 0) return err('Enter quantity for ' + pname(pr)); items.push({ product_id: pr.id, qty: num(it.qty), cost: num(it.cost), price: num(it.price), wprice: num(it.wprice) }); }
      }
      const t2 = total();
      if (!P.party_id && Math.abs(t2 - num(P.paid)) > 0.5) return err('Without a supplier the full amount must be paid. Select a supplier to buy on credit.');
      const upd = []; for (const it of items) { const pr = S.st.products[it.product_id]; const ch = {}; if (num(it.price) && num(it.price) !== num(pr.price)) ch.price = num(it.price); if (num(it.wprice) && num(it.wprice) !== num(pr.wprice)) ch.wprice = num(it.wprice); if (Object.keys(ch).length) upd.push(['product.update', { id: pr.id, ...ch }]); }
      const id = uid(), no = nextNo('PUR');
      await emitMany([...upd, ['purchase.add', { id, no, mode: 'supplier', date: P.date || today(), party_id: P.party_id || null, items, paid: num(P.paid), method: P.method, note: P.note }]]);
      m.close(); toast('Purchase ' + no + ' saved');
    }
  });
  draw();
}
function parseImeis(text) {
  return String(text || '').split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => { const [a, b, c] = l.split(/\s*[\/,|]\s*/); return { imei: cleanImei(a), imei2: cleanImei(b), color: (c || '').trim() }; }).filter(x => x.imei);
}
function purchaseHtml(p) {
  const st = S.st, s = st.parties[p.party_id]; let i = 0;
  const rows = p.items.map(it => { i++; const pr = st.products[it.product_id]; const ims = (it.imeis || []).map(x => x.imei).join(', ');
    return `<tr><td>${i}</td><td>${esc(pname(pr))}${it.condition === 'used' ? ' (Used)' : ''}${ims ? `<div style="font-size:10px">${esc(ims)}</div>` : ''}</td><td class="n">${it.count}</td><td class="n">${money(it.cost)}</td><td class="n">${money(it.cost * it.count)}</td></tr>`; }).join('');
  return `${docHead('Purchase', p.no, p.date)}${p.void ? '<div class="d-box"><b>CANCELLED</b></div>' : ''}<div class="d-box"><b>Supplier:</b> ${esc(s ? s.name : 'Cash purchase')}${s && s.phone ? ' · ' + esc(s.phone) : ''}${p.note ? '<br>Note: ' + esc(p.note) : ''}</div>
  <table><thead><tr><th>#</th><th>Item</th><th class="n">Qty</th><th class="n">Cost</th><th class="n">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <table class="d-tot"><tr class="b"><td>Total</td><td class="n">${money(p.total)}</td></tr><tr><td>Paid (${METHODS[p.method] || 'Cash'})</td><td class="n">${money(p.paid)}</td></tr><tr class="b"><td>Unpaid</td><td class="n">${money(p.due)}</td></tr></table>${docFoot(false)}`;
}
function usedModal() {
  const phones = Object.values(S.st.products).filter(p => p.kind === 'phone').sort((a, b) => pname(a).localeCompare(pname(b)));
  const m = openModal('Buy used phone from customer', `<form autocomplete="off"><h3 style="margin-top:0">Seller</h3><div class="f2">
    <div><label>Seller name *</label><input name="sname" required></div><div><label>Phone *</label><input name="sphone" inputmode="tel" required></div>
    <div><label>CNIC *</label><input name="scnic" required placeholder="33100-1234567-1"></div><div><label>Address</label><input name="saddr"></div></div>
    <h3>Phone</h3><div class="f2"><div class="full"><label>Model *</label><div class="row"><select class="grow" name="product_id" required><option value="">Select model…</option>${phones.map(p => `<option value="${p.id}">${esc(pname(p))}</option>`).join('')}</select><button type="button" class="btn sm" data-nm>+ New model</button></div></div>
    <div><label>IMEI 1 *</label><input name="imei" required inputmode="numeric"></div><div><label>IMEI 2</label><input name="imei2" inputmode="numeric"></div>
    <div><label>Color</label><input name="color"></div><div><label>Condition grade</label><select name="grade"><option>A — like new</option><option selected>B — good</option><option>C — marks / issues</option></select></div>
    <div><label>Battery health</label><input name="battery" placeholder="e.g. 86%"></div><div><label>PTA status</label><select name="pta"><option>Approved</option><option>Not approved</option><option>Unknown</option></select></div>
    <div class="full"><label>Box / accessories</label><input name="box" placeholder="Box + charger / only phone"></div>
    <div class="full"><label>Problems / notes</label><input name="notes" placeholder="Screen scratch, Face ID not working…"></div></div>
    <div id="imeiwarn"></div>
    <h3>Payment</h3><div class="f3"><div><label>Price paid (Rs) *</label><input name="cost" inputmode="decimal" required></div><div><label>Paid by</label>${methodSelect()}</div><div><label>Resale price (Rs)</label><input name="price" inputmode="decimal"></div></div>
    <div class="err"></div><div class="mf"><button class="btn p">Save &amp; print receipt</button></div></form>`, { wide: true, sticky: true });
  $('[data-nm]', m).onclick = () => productModal(null, { kind: 'phone', onSave: id => { const sel = $('select[name=product_id]', m); const p = S.st.products[id]; sel.insertAdjacentHTML('beforeend', `<option value="${id}">${esc(pname(p))}</option>`); sel.value = id; } });
  $('input[name=imei]', m).oninput = ev => { const u = S.st.units[cleanImei(ev.target.value)]; $('#imeiwarn', m).innerHTML = u ? `<div class="notice ${u.status === 'in_stock' ? 'warn' : ''}"><b>This IMEI has been in the shop before:</b><br>${u.hist.map(h => fmtDate(h.date) + ' — ' + esc(h.text)).join('<br>')}</div>` : ''; };
  $('form', m).onsubmit = async ev => {
    ev.preventDefault(); const f = formData(ev.target); const im = cleanImei(f.imei);
    if (S.st.units[im] && S.st.units[im].status === 'in_stock') { $('.err', m).textContent = 'This IMEI is already in stock.'; return; }
    if (num(f.cost) <= 0) { $('.err', m).textContent = 'Enter the price paid.'; return; }
    const id = uid(), no = nextNo('UP');
    await emit('purchase.add', { id, no, mode: 'used', date: today(), seller: { name: f.sname, phone: f.sphone, cnic: f.scnic, address: f.saddr }, items: [{ product_id: f.product_id, condition: 'used', cost: num(f.cost), price: num(f.price), imeis: [{ imei: im, imei2: cleanImei(f.imei2), color: f.color }], notes: f.notes, details: { grade: f.grade, battery: f.battery, pta: f.pta, box: f.box } }], paid: num(f.cost), method: f.method });
    m.close(); toast('Used phone ' + no + ' added to stock');
    printChoice('Print purchase receipt', usedReceiptHtml(S.st.purchases[id]), false);
  };
}
function usedReceiptHtml(p) {
  const it = p.items[0] || {}; const x = (it.imeis || [])[0] || {}; const pr = S.st.products[it.product_id]; const d = it.details || {}; const s = p.seller || {};
  return `${docHead('Used Phone Purchase', p.no, p.date)}<div class="d-two"><div class="d-box"><b>Seller</b><br>${esc(s.name)}<br>Phone: ${esc(s.phone)}<br>CNIC: ${esc(s.cnic)}${s.address ? '<br>' + esc(s.address) : ''}</div>
  <div class="d-box"><b>Phone</b><br>${esc(pname(pr))}${x.color ? ' · ' + esc(x.color) : ''}<br>IMEI 1: ${esc(x.imei)}${x.imei2 ? '<br>IMEI 2: ' + esc(x.imei2) : ''}<br>${d.grade ? 'Condition: ' + esc(d.grade) : ''}${d.battery ? ' · Battery ' + esc(d.battery) : ''}<br>${d.pta ? 'PTA: ' + esc(d.pta) : ''}${d.box ? ' · ' + esc(d.box) : ''}${it.notes ? '<br>Notes: ' + esc(it.notes) : ''}</div></div>
  <table class="d-tot"><tr class="b"><td>Amount paid to seller</td><td class="n">${money(p.total)}</td></tr><tr><td>Paid by</td><td class="n">${METHODS[p.method] || 'Cash'}</td></tr></table>
  <div class="d-box"><b>Seller declaration:</b> I, ${esc(s.name)}, CNIC ${esc(s.cnic)}, declare that the above phone is my own property and is not stolen, snatched or under any dispute. I have sold it to ${esc(shopName())} of my own free will for the amount above. If any claim or legal issue arises about this phone, I will be fully responsible.</div>
  <div class="sign"><div>Seller signature / thumb</div><div>For ${esc(shopName())}</div></div><div class="d-pb">Attach copy of seller's CNIC · Software by PokitBio</div>`;
}

// ================= REPAIRS =================
function vRepairs() {
  const tab = S.ui.repTab || (is('repairer') ? 'mine' : 'active');
  S.ui.list = () => {
    const q = String(S.ui.repQ || '').toLowerCase().trim();
    let arr = Object.values(S.st.repairs).sort((a, b) => (b.at || 0) - (a.at || 0));
    if (tab === 'active') arr = arr.filter(r => ['received', 'in_progress'].includes(r.status));
    if (tab === 'ready') arr = arr.filter(r => r.status === 'ready');
    if (tab === 'mine') arr = arr.filter(r => r.assigned_to === S.user.id && !['delivered', 'returned'].includes(r.status));
    if (tab === 'done') arr = arr.filter(r => ['delivered', 'returned'].includes(r.status));
    if (tab === 'back') arr = arr.filter(r => r.comebacks > 0);
    if (q) arr = arr.filter(r => (r.no + ' ' + r.name + ' ' + r.phone + ' ' + r.device + ' ' + (r.imei || '')).toLowerCase().includes(q));
    return `<div class="list">${arr.length ? arr.slice(0, 200).map(r => `<div class="li" data-act="job" data-id="${r.id}"><div><div class="t">${esc(r.no)} · ${esc(r.device)} ${statusTag(r.status)}${r.comebacks ? ` <span class="tag red">Came back${r.comebacks > 1 ? ' ×' + r.comebacks : ''}</span>` : ''}${r.cantFix && r.status === 'ready' ? ' <span class="tag red">Not fixable</span>' : ''}${r.pending ? ' <span class="tag gold">not synced</span>' : ''}</div><div class="m">${esc(r.name)} · ${esc(r.phone)} · ${esc(r.issue)}</div><div class="m">${fmtDate(r.date)}${r.assigned_to ? ' · ' + esc(userName(r.assigned_to)) : ' · not assigned'}${r.due ? ' · due ' + fmtDate(r.due) : ''}</div></div><div class="r">${money(r.bills && r.bills.length && ['delivered', 'returned'].includes(r.status) ? r.charge : r.estimate)}</div></div>`).join('') : '<div class="empty">No jobs here</div>'}</div>`;
  };
  const tabs = [...(is('repairer') ? [['mine', 'My jobs']] : []), ['active', 'In shop'], ['ready', 'Ready'], ['back', 'Came back'], ['done', 'Delivered'], ['all', 'All']];
  return `<div class="row between"><h2>Repairs</h2>${!is('accounts') ? '<button class="btn p" data-act="newJob">+ New job</button>' : ''}</div>
  <div class="chips">${tabs.map(([k, l]) => `<span class="chip ${tab === k ? 'on' : ''}" data-act="ui" data-k="repTab" data-v="${k}">${l}</span>`).join('')}</div>
  <input data-ui="repQ" value="${esc(S.ui.repQ || '')}" placeholder="Search job no, name, phone, device, IMEI" style="margin-bottom:10px"><div id="list">${S.ui.list()}</div>`;
}
const statusTag = s => `<span class="tag ${s === 'ready' ? 'new' : s === 'delivered' ? 'blue' : s === 'returned' ? 'red' : 'gold'}">${REPAIR_STATUS[s]}</span>`;
const techs = () => S.users.filter(u => u.active && ['repairer', 'owner', 'manager'].includes(u.role));
ACT.newJob = () => {
  const custs = Object.values(S.st.parties).filter(p => p.type === 'customer').sort((a, b) => a.name.localeCompare(b.name));
  const m = openModal('New repair job', `<form><div class="f2">
    <div><label>Customer name *</label><input name="name" required></div><div><label>Phone *</label><input name="phone" inputmode="tel" required></div>
    <div class="full"><label>Ledger customer (optional — for credit)</label><select name="party_id"><option value="">— none —</option>${custs.map(p => `<option value="${p.id}">${esc(p.name)} ${p.phone ? '· ' + esc(p.phone) : ''}</option>`).join('')}</select></div>
    <div><label>Device *</label><input name="device" required placeholder="Redmi Note 12"></div><div><label>IMEI</label><input name="imei" inputmode="numeric"></div>
    <div class="full"><label>Problem *</label><input name="issue" required placeholder="Screen broken, not charging…"></div>
    <div><label>Received with</label><input name="received" placeholder="SIM tray, cover, no charger"></div><div><label>Lock code / pattern</label><input name="lock"></div>
    <div><label>Estimate (Rs)</label><input name="estimate" inputmode="decimal"></div><div><label>Ready by</label><input type="date" name="due" value="${addDays(today(), 1)}"></div>
    ${canMoney() ? `<div><label>Advance (Rs)</label><input name="advance" inputmode="decimal"></div><div><label>Advance paid by</label>${methodSelect()}</div>` : ''}
    <div class="full"><label>Assign to</label><select name="assigned_to"><option value="">— later —</option>${techs().map(u => `<option value="${u.id}" ${is('repairer') && u.id === S.user.id ? 'selected' : ''}>${esc(u.name)} (${ROLE_LABEL[u.role]})</option>`).join('')}</select></div>
  </div><div class="mf"><button class="btn p">Save &amp; print slip</button></div></form>`, { wide: true, sticky: true });
  $('select[name=party_id]', m).onchange = ev => { const p = S.st.parties[ev.target.value]; if (p) { $('input[name=name]', m).value = p.name; $('input[name=phone]', m).value = p.phone || ''; } };
  $('form', m).onsubmit = async ev => {
    ev.preventDefault(); const f = formData(ev.target); const id = uid(), no = nextNo('JOB');
    await emit('repair.add', { id, no, date: today(), name: f.name, phone: f.phone, party_id: f.party_id || null, device: f.device, imei: cleanImei(f.imei), issue: f.issue, received: f.received, lock: f.lock, estimate: num(f.estimate), due: f.due, advance: num(f.advance), method: f.method || 'cash', assigned_to: f.assigned_to || '' });
    m.close(); toast('Job ' + no + ' created'); printChoice('Print job slip', jobSlipHtml(S.st.repairs[id]));
  };
};
function jobSlipHtml(r) {
  return `${docHead('Repair Job Slip', r.no, r.date)}<div class="d-box"><b>Customer:</b> ${esc(r.name)} · ${esc(r.phone)}</div>
  <table><tr><th>Device</th><td>${esc(r.device)}${r.imei ? ' · IMEI ' + esc(r.imei) : ''}</td></tr><tr><th>Problem</th><td>${esc(r.issue)}</td></tr>${r.received ? `<tr><th>Received with</th><td>${esc(r.received)}</td></tr>` : ''}
  <tr><th>Estimate</th><td>${money(r.estimate)}</td></tr><tr><th>Advance</th><td>${money(r.advance)}</td></tr>${r.due ? `<tr><th>Ready by</th><td>${fmtDate(r.due)}</td></tr>` : ''}</table>
  <div class="d-foot">Bring this slip to collect your phone. Estimate may change after checking. The shop is not responsible for data loss, or for phones not collected within 30 days.</div><div class="d-pb">Software by PokitBio</div>`;
}
function repairBillHtml(r) {
  const parts = r.parts.reduce((a, p) => a + num(p.price) * num(p.qty), 0);
  const cb = r.bills.length > 1, ch = r.bills.length ? r.lastCharge : num(r.charge), adv = r.bills.length ? r.lastAdvance : num(r.advance), pd = r.bills.length ? r.lastPaid : num(r.paid);
  return `${docHead(cb ? 'Repair Bill (Comeback)' : 'Repair Bill', r.no, r.deliveredOn || today())}<div class="d-box"><b>Customer:</b> ${esc(r.name)} · ${esc(r.phone)}</div>
  <table><tr><th>Device</th><td>${esc(r.device)}${r.imei ? ' · IMEI ' + esc(r.imei) : ''}</td></tr><tr><th>Work</th><td>${esc(r.issue)}${r.status === 'returned' ? ' — returned without repair' : ''}</td></tr>
  ${r.parts.map(p => `<tr><th>Part</th><td>${num(p.qty)} × ${esc(pname(S.st.products[p.product_id]))}${num(p.price) ? ' — ' + money(num(p.price) * num(p.qty)) : ''}</td></tr>`).join('')}</table>
  <table class="d-tot">${parts ? `<tr><td>Parts</td><td class="n">${money(parts)}</td></tr>` : ''}<tr class="b"><td>Total bill</td><td class="n">${money(ch)}</td></tr>${adv ? `<tr><td>Advance</td><td class="n">${money(adv)}</td></tr>` : ''}<tr><td>Paid now</td><td class="n">${money(pd)}</td></tr><tr class="b"><td>Balance</td><td class="n">${money(Math.max(ch - adv - pd, 0))}</td></tr></table>
  ${docFoot()}`;
}
ACT.job = d => jobView(d.id);
function jobView(id) {
  const st = S.st, r = st.repairs[id]; if (!r) return;
  const open = !['delivered', 'returned'].includes(r.status);
  const partsList = Object.values(st.products).filter(p => p.kind !== 'phone').sort((a, b) => (a.kind + pname(a)).localeCompare(b.kind + pname(b)));
  const partsTotal = r.parts.reduce((a, p) => a + num(p.price) * num(p.qty), 0);
  const mine = r.assigned_to === S.user.id || !r.assigned_to;
  const canWork = open && (is('owner', 'manager') || (is('repairer') && mine));
  const readyMsg = `Assalam o Alaikum ${r.name}, your ${r.device} (job ${r.no}) is ready for collection at ${shopName()}.${num(r.estimate) && !r.cantFix ? ' Bill: ' + money(r.estimate) + '.' : ''}${r.cantFix ? ' Unfortunately it could not be repaired.' : ''} Shukriya.`;
  const m = openModal('Job ' + r.no, `<div class="row between"><div class="t">${esc(r.device)} ${statusTag(r.status)}${r.comebacks ? ` <span class="tag red">Came back${r.comebacks > 1 ? ' ×' + r.comebacks : ''}</span>` : ''}</div><div>${money(r.estimate)} est.</div></div>
    ${r.comebacks && open ? `<div class="notice warn" style="margin:8px 0"><b>Came back:</b> ${esc(r.comebackReason || '')}${r.warrantyFree ? ' — free (warranty)' : ''}</div>` : ''}
    <div class="small" style="margin:6px 0">${esc(r.name)} · <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>${r.imei ? ' · IMEI ' + esc(r.imei) : ''}</div>
    <div class="small"><b>Problem:</b> ${esc(r.issue)}</div>${r.received ? `<div class="small"><b>Received with:</b> ${esc(r.received)}</div>` : ''}${r.lock ? `<div class="small"><b>Lock:</b> ${esc(r.lock)}</div>` : ''}
    <div class="small"><b>Advance:</b> ${money(r.advance)} · <b>Ready by:</b> ${fmtDate(r.due)} · <b>Technician:</b> ${esc(userName(r.assigned_to) || 'not assigned')}</div>
    ${r.done_by ? `<div class="small"><b>Last fixed by:</b> ${esc(userName(r.done_by) || '—')}${r.doneAt ? ' on ' + fmtDate(r.doneAt) : ''}</div>` : ''}
    ${canWork ? `<div class="row" style="margin:12px 0 4px">${r.status === 'received' ? '<button class="btn" data-wk="start">▶ Start work</button>' : ''}${r.status !== 'ready' ? '<button class="btn ok" data-wk="done">✓ Mark complete</button><button class="btn d" data-wk="cant">Can\'t fix</button>' : '<button class="btn" data-wk="reopen">↺ Back to repair</button>'}</div>` : ''}
    ${open && r.status === 'ready' && r.phone ? `<div style="margin:6px 0"><a class="btn sm" target="_blank" href="https://wa.me/${waNum(r.phone)}?text=${encodeURIComponent(readyMsg)}">WhatsApp customer: phone is ready</a></div>` : ''}
    ${open && is('owner', 'manager') ? `<h3>Update</h3><div class="chips">${['received', 'in_progress', 'ready'].map(s => `<span class="chip ${r.status === s ? 'on' : ''}" data-st="${s}">${REPAIR_STATUS[s]}</span>`).join('')}</div>
    <div class="f2"><div><label>Technician</label><select data-asg><option value="">— none —</option>${techs().map(u => `<option value="${u.id}" ${u.id === r.assigned_to ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div><div><label>Estimate (Rs)</label><div class="row"><input data-est class="grow" inputmode="decimal" value="${r.estimate || ''}"><button class="btn sm" data-este>Save</button></div></div>
    <div class="full"><label>Add note</label><div class="row"><input data-note class="grow" placeholder="e.g. Customer approved screen change"><button class="btn sm" data-notee>Add</button></div></div>
    </div>` : ''}
    ${canWork ? `<div class="f2">${!is('owner', 'manager') ? '<div class="full"><label>Add note</label><div class="row"><input data-note class="grow" placeholder="e.g. Replaced screen, tested touch"><button class="btn sm" data-notee>Add</button></div></div>' : ''}
    <div class="full"><label>Use part from stock</label><div class="row"><select data-part class="grow"><option value="">Select part…</option>${partsList.map(p => `<option value="${p.id}">${esc(pname(p))} (${stockOf(p.id)} in stock)</option>`).join('')}</select><input data-pq style="width:64px" value="1" inputmode="numeric"><input data-pp style="width:100px" placeholder="Charge Rs" inputmode="decimal"><button class="btn sm" data-parte>Add</button></div></div></div>` : ''}
    ${r.parts.length ? `<h3>Parts used</h3><div class="small">${r.parts.map(p => `${num(p.qty)} × ${esc(pname(st.products[p.product_id]))}${num(p.price) ? ' — ' + money(num(p.price) * num(p.qty)) : ''}`).join('<br>')}</div>` : ''}
    ${r.bills.length ? `<h3>Bills</h3><div class="sum">${r.bills.map(b => `<span>${fmtDate(b.date)}${b.comeback ? ' (comeback)' : ''}</span><span>${money(b.charge)}</span>`).join('')}<span>Advance + paid</span><span>${money(num(r.advance) + num(r.paid))}</span></div>` : ''}
    <h3>History</h3><div class="timeline">${r.log.map(l => `<div><b>${fmtTime(l.at)}</b> · ${esc(l.by || '')} — ${esc(l.text)}</div>`).join('')}</div>
    <div class="mf"><button class="btn" data-slip>Print job slip</button>${!open ? '<button class="btn" data-bill>Print bill</button>' : ''}${open && canMoney() ? '<button class="btn ok" data-dlv>Deliver &amp; take payment</button>' : ''}${!open && canMoney() ? '<button class="btn d" data-cb>Phone came back</button>' : ''}</div>`, { wide: true, focus: false });
  $$('[data-wk]', m).forEach(b => b.onclick = () => {
    const w = b.dataset.wk;
    if (w === 'start') return upd({ status: 'in_progress', ...(r.assigned_to ? {} : { assigned_to: S.user.id }) });
    if (w === 'reopen') return upd({ status: 'in_progress', cantfix: false });
    const mm = openModal(w === 'done' ? 'Mark complete — ' + r.no : 'Could not fix — ' + r.no, `<form><label>${w === 'done' ? 'What did you do? (optional)' : 'Why can\'t it be fixed?'}</label><input name="note" ${w === 'cant' ? 'required' : ''} placeholder="${w === 'done' ? 'Replaced LCD, tested touch and Face ID' : 'Board dead / part not available'}"><div class="mf"><button class="btn ${w === 'done' ? 'ok' : 'd'}">${w === 'done' ? 'Mark complete' : 'Save'}</button></div></form>`);
    $('form', mm).onsubmit = async ev => { ev.preventDefault(); const f = formData(ev.target); mm.close(); await upd({ status: 'ready', cantfix: w === 'cant', ...(f.note ? { note: (w === 'cant' ? 'Could not fix: ' : 'Work done: ') + f.note } : {}), ...(r.assigned_to ? {} : { assigned_to: S.user.id }) }); toast(w === 'done' ? 'Marked complete' : 'Saved'); };
  });
  const cbb = $('[data-cb]', m); if (cbb) cbb.onclick = () => {
    const mm = openModal('Phone came back — ' + r.no, `<form><p class="small mut">The job reopens and goes back to the technician who fixed it. It is counted as a comeback in reports.</p><label>What's wrong now? *</label><input name="reason" required placeholder="Touch stopped working again / same problem">
      <label>Send to technician</label><select name="tech">${techs().map(u => `<option value="${u.id}" ${u.id === (r.done_by || r.assigned_to) ? 'selected' : ''}>${esc(u.name)}${u.id === r.done_by ? ' (fixed it last time)' : ''}</option>`).join('')}</select>
      <label><input type="checkbox" name="free" checked style="width:auto;margin-right:6px">Free — under repair warranty</label><div class="mf"><button class="btn d">Reopen job</button></div></form>`);
    $('form', mm).onsubmit = async ev => { ev.preventDefault(); const f = formData(ev.target); await emit('repair.comeback', { id, reason: f.reason, free: !!f.free, assigned_to: f.tech, date: today() }); mm.close(); m.close(); jobView(id); toast('Job reopened — sent back to ' + (userName(f.tech) || 'technician')); };
  };
  const upd = async data => { await emit('repair.update', { id, ...data }); m.close(); jobView(id); };
  $$('[data-st]', m).forEach(b => b.onclick = () => upd({ status: b.dataset.st }));
  const asg = $('[data-asg]', m); if (asg) asg.onchange = () => upd({ assigned_to: asg.value });
  const este = $('[data-este]', m); if (este) este.onclick = () => upd({ estimate: num($('[data-est]', m).value) });
  const notee = $('[data-notee]', m); if (notee) notee.onclick = () => { const v = $('[data-note]', m).value.trim(); if (v) upd({ note: v }); };
  const parte = $('[data-parte]', m); if (parte) parte.onclick = () => { const pid = $('[data-part]', m).value; const q = num($('[data-pq]', m).value); if (!pid || q <= 0) return toast('Select part and quantity', true); if (stockOf(pid) < q) return toast('Not enough stock of this part', true); upd({ parts: [{ product_id: pid, qty: q, price: num($('[data-pp]', m).value) }] }); };
  $('[data-slip]', m).onclick = () => printChoice('Job slip', jobSlipHtml(r));
  const bill = $('[data-bill]', m); if (bill) bill.onclick = () => printChoice('Repair bill', repairBillHtml(r));
  const dlv = $('[data-dlv]', m); if (dlv) dlv.onclick = () => {
    const adv = r.bills.length ? 0 : num(r.advance);
    const def = r.bills.length ? (r.warrantyFree ? 0 : num(r.estimate)) : Math.max(num(r.estimate), partsTotal);
    const mm = openModal('Deliver ' + r.no, `<form><label><input type="checkbox" name="returned" ${r.cantFix ? 'checked' : ''} style="width:auto;margin-right:6px">Returned without repair (could not fix)</label>${r.bills.length ? `<p class="small mut">This is a comeback${r.warrantyFree ? ' under warranty — bill is 0 unless you charge extra' : ''}. Earlier bill: ${money(r.charge)}.</p>` : ''}<div class="f2">
      <div><label>${r.bills.length ? 'Extra charge now (Rs)' : 'Total bill (Rs)'}</label><input name="charge" inputmode="decimal" value="${def}" required></div><div><label>Advance already taken</label><input disabled value="${money(adv)}"></div>
      <div><label>Paid now (Rs)</label><input name="paid" inputmode="decimal" placeholder="balance"></div><div><label>Paid by</label>${methodSelect()}</div></div>
      <div class="small mut" id="dbal" style="margin-top:8px"></div><div class="err"></div><div class="mf"><button class="btn ok">Deliver</button></div></form>`);
    const fm = $('form', mm);
    const calc = () => { const f = formData(fm); const ch = f.returned ? num(f.charge) : num(f.charge); const paid = f.paid === '' ? Math.max(ch - adv, 0) : num(f.paid); const bal = ch - adv - paid; $('#dbal', mm).innerHTML = bal > 0 ? `Balance <b class="neg">${money(bal)}</b> ${r.party_id ? 'goes to ledger' : '— needs a ledger customer'}` : bal < 0 ? `Return <b>${money(-bal)}</b> of advance to customer` : 'Fully paid'; return { f, ch, paid, bal }; };
    fm.oninput = calc; calc();
    fm.onsubmit = async ev => {
      ev.preventDefault(); const { f, ch, paid, bal } = calc();
      if (bal > 0.5 && !r.party_id) { $('.err', mm).textContent = 'Walk-in customer must pay the full bill (or create the job for a ledger customer).'; return; }
      const realPaid = bal < 0 ? paid + bal : paid; // advance refund
      await emit('repair.deliver', { id, date: today(), charge: ch, paid: realPaid, method: f.method, returned: !!f.returned });
      mm.close(); m.close(); toast('Delivered'); printChoice('Repair bill', repairBillHtml(S.st.repairs[id]));
    };
  };
}

// ================= KHATA (customers & suppliers) =================
function vKhata() {
  const tab = S.ui.khTab || 'customer';
  S.ui.list = () => {
    const q = String(S.ui.khQ || '').toLowerCase().trim(), st = S.st;
    let arr = Object.values(st.parties).filter(p => p.type === tab);
    if (q) arr = arr.filter(p => (p.name + ' ' + (p.phone || '') + ' ' + (p.cnic || '')).toLowerCase().includes(q));
    if (S.ui.khDue === '1') arr = arr.filter(p => Math.abs(st.bal[p.id] || 0) > 0.5);
    if (S.ui.khWs === '1') arr = arr.filter(p => p.level === 'wholesale');
    arr.sort((a, b) => Math.abs(st.bal[b.id] || 0) - Math.abs(st.bal[a.id] || 0) || a.name.localeCompare(b.name));
    return `<div class="list">${arr.length ? arr.map(p => { const b = st.bal[p.id] || 0; return `<div class="li" data-act="party" data-id="${p.id}"><div><div class="t">${esc(p.name)}${levelTag(p)}</div><div class="m">${esc(p.phone || '')}${p.cnic ? ' · ' + esc(p.cnic) : ''}</div></div><div class="r"><div class="t ${b > 0 ? 'pos' : b < 0 ? 'neg' : 'mut'}">${money(Math.abs(b))}</div><div class="small mut">${b > 0 ? 'to receive' : b < 0 ? 'to pay' : 'settled'}</div></div></div>`; }).join('') : '<div class="empty">No one here yet</div>'}</div>`;
  };
  let tr = 0, tp = 0; for (const p of Object.values(S.st.parties)) { const b = S.st.bal[p.id] || 0; if (b > 0) tr += b; else tp -= b; }
  return `<div class="row between"><h2>Ledger</h2><button class="btn p" data-act="partyNew" data-t="${tab}">+ Add ${tab}</button></div>
  <div class="tiles" style="grid-template-columns:1fr 1fr"><div class="tile"><div class="k">Total to receive</div><div class="v pos">${money(tr)}</div></div><div class="tile"><div class="k">Total to pay</div><div class="v neg">${money(tp)}</div></div></div>
  <div class="chips"><span class="chip ${tab === 'customer' ? 'on' : ''}" data-act="ui" data-k="khTab" data-v="customer">Customers</span><span class="chip ${tab === 'supplier' ? 'on' : ''}" data-act="ui" data-k="khTab" data-v="supplier">Suppliers</span><span class="chip ${S.ui.khDue === '1' ? 'on' : ''}" data-act="ui" data-k="khDue" data-v="${S.ui.khDue === '1' ? '' : '1'}">With balance only</span>${tab === 'customer' ? `<span class="chip ${S.ui.khWs === '1' ? 'on' : ''}" data-act="ui" data-k="khWs" data-v="${S.ui.khWs === '1' ? '' : '1'}">Wholesale dealers</span>` : ''}</div>
  <input data-ui="khQ" value="${esc(S.ui.khQ || '')}" placeholder="Search name, phone, CNIC" style="margin-bottom:10px"><div id="list">${S.ui.list()}</div>`;
}
ACT.partyNew = d => partyModal(null, d.t);
ACT.party = d => partyView(d.id);
function partyModal(id, type, onSave) {
  const p = id ? S.st.parties[id] : { type };
  const m = openModal(id ? 'Edit ' + p.name : 'New ' + (type === 'supplier' ? 'supplier' : 'customer'), `<form><div class="f2">
    <div class="full"><label>Name *</label><input name="name" value="${esc(p.name || '')}" required></div>
    <div><label>Phone</label><input name="phone" inputmode="tel" value="${esc(p.phone || '')}"></div><div><label>CNIC</label><input name="cnic" value="${esc(p.cnic || '')}"></div>
    <div class="full"><label>Address / shop</label><input name="address" value="${esc(p.address || '')}"></div>
    ${p.type === 'customer' ? `<div class="full"><label>Customer type</label><select name="level"><option value="retail" ${p.level !== 'wholesale' ? 'selected' : ''}>Retail customer</option><option value="wholesale" ${p.level === 'wholesale' ? 'selected' : ''}>Wholesale — dealer / technician / shop (gets wholesale prices)</option></select></div>` : ''}
    ${!id ? `<div class="full"><label>Opening balance (Rs)</label><input name="opening" inputmode="decimal" placeholder="${type === 'supplier' ? 'Amount you already owe them' : 'Old credit they already owe you'}"></div>` : ''}
  </div><div class="mf"><button class="btn p">Save</button></div></form>`);
  $('form', m).onsubmit = async ev => {
    ev.preventDefault(); const f = formData(ev.target);
    const lv = p.type === 'customer' ? { level: f.level || 'retail' } : {};
    if (id) { await emit('party.update', { id, name: f.name, phone: f.phone, cnic: f.cnic, address: f.address, ...lv }); m.close(); toast('Saved'); return; }
    const nid = uid(); const op = num(f.opening);
    await emit('party.add', { id: nid, type, name: f.name, phone: f.phone, cnic: f.cnic, address: f.address, ...lv, opening: type === 'supplier' ? -op : op, date: today() });
    m.close(); toast('Added'); if (onSave) onSave(nid);
  };
}
function statementRows(pid) { let b = 0; return (S.st.ledger[pid] || []).map(x => { b += x.dr - x.cr; return { ...x, bal: b }; }); }
function statementHtml(pid) {
  const p = S.st.parties[pid], rows = statementRows(pid), b = S.st.bal[pid] || 0;
  return `${docHead('Account Statement', '', today())}<div class="d-box"><b>${esc(p.name)}</b> (${p.type === 'supplier' ? 'Supplier' : 'Customer'})${p.phone ? ' · ' + esc(p.phone) : ''}${p.address ? '<br>' + esc(p.address) : ''}</div>
  <table><thead><tr><th>Date</th><th>Ref</th><th>Detail</th><th class="n">Debit</th><th class="n">Credit</th><th class="n">Balance</th></tr></thead><tbody>${rows.map(x => `<tr><td>${fmtDate(x.date)}</td><td>${esc(x.ref)}</td><td>${esc(x.desc)}</td><td class="n">${x.dr ? money(x.dr) : ''}</td><td class="n">${x.cr ? money(x.cr) : ''}</td><td class="n">${money(Math.abs(x.bal))} ${x.bal > 0 ? 'Dr' : x.bal < 0 ? 'Cr' : ''}</td></tr>`).join('')}</tbody></table>
  <table class="d-tot"><tr class="b"><td>${b > 0 ? (p.type === 'supplier' ? 'Supplier owes shop' : 'Amount due from you') : b < 0 ? (p.type === 'supplier' ? 'Amount payable by shop' : 'Your advance with shop') : 'Balance'}</td><td class="n">${money(Math.abs(b))}</td></tr></table>${docFoot(false)}`;
}
function partyView(id) {
  const st = S.st, p = st.parties[id]; if (!p) return;
  const rows = statementRows(id).reverse(); const b = st.bal[id] || 0;
  const m = openModal(p.name, `<div class="small mut">${p.type === 'supplier' ? 'Supplier' : p.level === 'wholesale' ? 'Wholesale customer' : 'Customer'}${p.phone ? ' · <a href="tel:' + esc(p.phone) + '">' + esc(p.phone) + '</a>' : ''}${p.cnic ? ' · CNIC ' + esc(p.cnic) : ''}${p.address ? ' · ' + esc(p.address) : ''}</div>
    <div class="tile" style="margin:10px 0"><div class="k">Balance</div><div class="v">${balText(b)}</div></div>
    <div class="row" style="margin-bottom:10px">${canMoney() ? `<button class="btn ok" data-in>Receive payment</button><button class="btn" data-out>Give payment</button>` : ''}<button class="btn" data-pr>Statement PDF</button>${p.phone ? `<a class="btn" target="_blank" href="https://wa.me/${waNum(p.phone)}?text=${encodeURIComponent(`Assalam o Alaikum ${p.name}, ${shopName()} — your current balance is ${money(Math.abs(b))} ${b > 0 ? 'due' : b < 0 ? 'payable to you' : ''}. Shukriya.`)}">WhatsApp</a>` : ''}<button class="btn" data-e>Edit</button></div>
    ${rows.length ? `<div class="tw"><table class="t"><tr><th>Date</th><th>Detail</th><th class="n">Dr</th><th class="n">Cr</th><th class="n">Bal</th></tr>${rows.map(x => `<tr><td>${fmtDate(x.date)}<div class="small mut">${esc(x.ref)}</div></td><td>${esc(x.desc)}</td><td class="n">${x.dr ? money(x.dr) : ''}</td><td class="n">${x.cr ? money(x.cr) : ''}</td><td class="n">${money(Math.abs(x.bal))}</td></tr>`).join('')}</table></div>` : '<div class="empty">No entries yet</div>'}`, { wide: true, focus: false });
  const pin = $('[data-in]', m); if (pin) pin.onclick = () => paymentModal(id, 'in');
  const po = $('[data-out]', m); if (po) po.onclick = () => paymentModal(id, 'out');
  $('[data-pr]', m).onclick = () => printChoice('Statement — ' + p.name, statementHtml(id), false);
  $('[data-e]', m).onclick = () => { m.close(); partyModal(id, p.type); };
}
const waNum = ph => { let d = String(ph).replace(/\D/g, ''); if (d.startsWith('0')) d = '92' + d.slice(1); return d; };
ACT.payment = d => paymentModal(null, d.dir);
function paymentModal(pid, dir) {
  const parties = Object.values(S.st.parties).sort((a, b) => a.name.localeCompare(b.name));
  const m = openModal(dir === 'in' ? 'Receive payment' : 'Give payment', `<form><div class="f2">
    <div class="full"><label>${dir === 'in' ? 'Received from' : 'Paid to'}</label><select name="party_id" required><option value="">Select…</option>${parties.map(p => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(p.name)} (${p.type}) — ${money(Math.abs(S.st.bal[p.id] || 0))} ${(S.st.bal[p.id] || 0) > 0 ? 'to receive' : (S.st.bal[p.id] || 0) < 0 ? 'to pay' : ''}</option>`).join('')}</select></div>
    <div><label>Amount (Rs)</label><input name="amount" inputmode="decimal" required></div><div><label>Method</label>${methodSelect()}</div>
    <div><label>Date</label><input type="date" name="date" value="${today()}"></div><div><label>Note</label><input name="note"></div></div>
    <div class="mf"><button class="btn p">Save</button></div></form>`);
  $('form', m).onsubmit = async ev => {
    ev.preventDefault(); const f = formData(ev.target); if (num(f.amount) <= 0) return toast('Enter amount', true);
    const id = uid(), no = nextNo('RCV');
    await emit('payment.add', { id, no, party_id: f.party_id, dir, amount: num(f.amount), method: f.method, date: f.date || today(), note: f.note });
    m.close(); toast('Saved'); const mm = $$('.mb'); if (mm.length) { mm[mm.length - 1].close(); partyView(f.party_id); }
    printChoice('Print receipt', receiptHtml(S.st.payments[id]));
  };
}
function receiptHtml(p) {
  const pt = S.st.parties[p.party_id] || {};
  return `${docHead(p.dir === 'in' ? 'Payment Receipt' : 'Payment Voucher', p.no, p.date)}<div class="d-box">${p.dir === 'in' ? 'Received from' : 'Paid to'}: <b>${esc(pt.name)}</b>${pt.phone ? ' · ' + esc(pt.phone) : ''}</div>
  <table class="d-tot"><tr class="b"><td>Amount</td><td class="n">${money(p.amount)}</td></tr><tr><td>Method</td><td class="n">${METHODS[p.method]}</td></tr><tr><td>Balance after</td><td class="n">${money(Math.abs(balanceAfter(p.party_id, p.no)))}</td></tr></table>${p.note ? '<div>Note: ' + esc(p.note) + '</div>' : ''}
  <div class="sign"><div>Signature</div><div>For ${esc(shopName())}</div></div><div class="d-pb">Software by PokitBio</div>`;
}

// ================= ACCOUNTS =================
function vAccounts() {
  const st = S.st, d = S.ui.dbDate || today();
  const before = {}, dayIn = {}, dayOut = {}; for (const k in METHODS) { before[k] = 0; dayIn[k] = 0; dayOut[k] = 0; }
  const rows = [];
  for (const c of st.cash) { if (c.date < d) before[c.m] += c.amt; else if (c.date === d) { rows.push(c); if (c.amt > 0) dayIn[c.m] += c.amt; else dayOut[c.m] -= c.amt; } }
  const tIn = Object.values(dayIn).reduce((a, b) => a + b, 0), tOut = Object.values(dayOut).reduce((a, b) => a + b, 0), tOpen = Object.values(before).reduce((a, b) => a + b, 0);
  const mon = d.slice(0, 7);
  const exps = Object.values(st.expenses).filter(x => x.date.slice(0, 7) === mon).sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="row between"><h2>Accounts</h2><div class="row"><button class="btn p" data-act="expense">+ Expense</button><button class="btn" data-act="transfer" ${is('manager') ? 'disabled' : ''}>Transfer</button>${is('owner') ? '<button class="btn" data-act="opening">Opening / adjust</button>' : ''}</div></div>
  <div class="tiles">${Object.entries(METHODS).map(([k, v]) => `<div class="tile"><div class="k">${v}</div><div class="v">${money(st.cashBal[k])}</div></div>`).join('')}</div>
  <div class="card"><div class="row between"><h3 style="margin:0">Day book</h3><div class="row"><button class="btn sm" data-act="dayShift" data-n="-1">◀</button><input type="date" id="dbdate" value="${d}" style="width:auto"><button class="btn sm" data-act="dayShift" data-n="1">▶</button></div></div>
    <div class="sum" style="margin-top:10px"><span>Opening (all accounts)</span><span>${money(tOpen)}</span><span class="pos">Money in</span><span class="pos">+ ${money(tIn)}</span><span class="neg">Money out</span><span class="neg">− ${money(tOut)}</span><span class="b">Closing</span><span class="b">${money(tOpen + tIn - tOut)}</span></div></div>
  <div class="tw"><table class="t"><tr><th>Detail</th><th>Account</th><th class="n">In</th><th class="n">Out</th></tr>${rows.length ? rows.map(c => `<tr><td>${esc(c.desc)}<div class="small mut">${esc(c.ref || '')}</div></td><td>${METHODS[c.m]}</td><td class="n pos">${c.amt > 0 ? money(c.amt) : ''}</td><td class="n neg">${c.amt < 0 ? money(-c.amt) : ''}</td></tr>`).join('') : '<tr><td colspan="4" class="empty">No money in or out on this day</td></tr>'}</table></div>
  <h3>Expenses — ${MONTHS[+mon.slice(5) - 1]} ${mon.slice(0, 4)} (${money(exps.filter(x => !x.void).reduce((a, x) => a + num(x.amount), 0))})</h3>
  <div class="list">${exps.length ? exps.map(x => `<div class="li" ${is('owner') && !x.void ? `data-act="expVoid" data-id="${x.id}"` : ''}><div><div class="t">${esc(x.cat)} ${x.void ? '<span class="tag red">Cancelled</span>' : ''}</div><div class="m">${fmtDate(x.date)} · ${METHODS[x.method]} · ${esc(x.note || '')} · by ${esc(x.by)}</div></div><div class="r">${money(x.amount)}</div></div>`).join('') : '<div class="empty">No expenses this month</div>'}</div>`;
}
document.addEventListener('change', ev => { if (ev.target.id === 'dbdate') { S.ui.dbDate = ev.target.value || today(); render(); } });
ACT.dayShift = d => { S.ui.dbDate = addDays(S.ui.dbDate || today(), +d.n); render(); };
ACT.expense = () => {
  const m = openModal('Add expense', `<form><div class="f2"><div><label>Category</label><select name="cat">${EXP_CATS.map(c => `<option>${c}</option>`).join('')}</select></div><div><label>Amount (Rs)</label><input name="amount" inputmode="decimal" required></div>
    <div><label>Paid from</label>${methodSelect()}</div><div><label>Date</label><input type="date" name="date" value="${today()}"></div><div class="full"><label>Note</label><input name="note" placeholder="e.g. November rent, Ali salary"></div></div><div class="mf"><button class="btn p">Save</button></div></form>`);
  $('form', m).onsubmit = async ev => { ev.preventDefault(); const f = formData(ev.target); if (num(f.amount) <= 0) return; await emit('expense.add', { id: uid(), cat: f.cat, amount: num(f.amount), method: f.method, date: f.date || today(), note: f.note }); m.close(); toast('Expense saved'); };
};
ACT.expVoid = d => voidModal('Cancel expense', 'The amount goes back into the account.', async reason => { await emit('expense.void', { id: d.id, reason, date: today() }); toast('Cancelled'); });
ACT.transfer = () => {
  const m = openModal('Transfer between accounts', `<form><div class="f2"><div><label>From</label>${methodSelect('from', 'cash')}</div><div><label>To</label>${methodSelect('to', 'bank')}</div><div><label>Amount (Rs)</label><input name="amount" inputmode="decimal" required></div><div><label>Date</label><input type="date" name="date" value="${today()}"></div><div class="full"><label>Note</label><input name="note" placeholder="Cash deposited in bank"></div></div><div class="mf"><button class="btn p">Save</button></div></form>`);
  $('form', m).onsubmit = async ev => { ev.preventDefault(); const f = formData(ev.target); if (f.from === f.to || num(f.amount) <= 0) return toast('Choose two different accounts and an amount', true); await emit('account.transfer', { from: f.from, to: f.to, amount: num(f.amount), date: f.date, note: f.note }); m.close(); toast('Transferred'); };
};
ACT.opening = () => {
  const m = openModal('Opening balance / adjustment', `<form><p class="small mut">Use this once to enter the cash and bank money you have when you start, or to correct a difference after counting (use − to reduce).</p><div class="f2"><div><label>Account</label>${methodSelect()}</div><div><label>Amount (Rs, + or −)</label><input name="amount" required></div><div><label>Date</label><input type="date" name="date" value="${today()}"></div><div><label>Note</label><input name="note" value="Opening balance"></div></div><div class="mf"><button class="btn p">Save</button></div></form>`);
  $('form', m).onsubmit = async ev => { ev.preventDefault(); const f = formData(ev.target); if (!num(f.amount)) return; await emit('account.opening', { method: f.method, amount: num(f.amount), date: f.date, note: f.note }); m.close(); toast('Saved'); };
};

// ================= REPORTS =================
function reportData(from, to) {
  const st = S.st, inR = d => d >= from && d <= to;
  const sales = Object.values(st.sales).filter(s => !s.void && inR(s.date));
  const allReps = Object.values(st.repairs);
  const reps = allReps.filter(r => (r.bills || []).some(b => inR(b.date)));
  const purs = Object.values(st.purchases).filter(p => !p.void && inR(p.date));
  const exps = Object.values(st.expenses).filter(x => !x.void && inR(x.date));
  const rets = Object.values(st.returns).filter(r => inR(r.date));
  const prets = Object.values(st.preturns).filter(r => inR(r.date));
  const R = { wsRev: 0, wsCount: 0, retValue: 0, retCost: 0, retCount: rets.length, pretValue: prets.reduce((a, r) => a + r.value, 0), pretCount: prets.length, sales: sales.length, revenue: 0, cost: 0, discount: 0, newPh: 0, usedPh: 0, accRev: 0, tradeins: 0, tradeVal: 0, repCount: reps.length, repRev: 0, repParts: 0, purSup: 0, purUsed: 0, usedCount: 0, exp: 0, expCat: {}, byModel: {}, byUser: {}, cin: 0, cout: 0 };
  for (const s of sales) {
    R.revenue += s.total; R.cost += s.cost; R.discount += num(s.discount);
    if (s.level === 'wholesale') { R.wsRev += s.total; R.wsCount++; }
    if (s.tradein) { R.tradeins++; R.tradeVal += s.tradein.value; }
    const u = R.byUser[s.by] = R.byUser[s.by] || { n: 0, amt: 0 }; u.n++; u.amt += s.total;
    for (const it of s.items) {
      const k = R.byModel[it.product_id] = R.byModel[it.product_id] || { qty: 0, rev: 0, cost: 0 };
      const q = it.t === 'unit' ? 1 : num(it.qty), rv = it.t === 'unit' ? num(it.price) : num(it.price) * q;
      k.qty += q; k.rev += rv; k.cost += it.cost;
      if (it.t === 'unit') { if (it.condition === 'used') R.usedPh++; else R.newPh++; } else R.accRev += rv;
    }
  }
  R.repCount = 0; R.tech = {};
  const T = id => (R.tech[id || '-'] = R.tech[id || '-'] || { done: 0, back: 0, rev: 0 });
  for (const r of allReps) {
    (r.bills || []).forEach((b, i) => { if (!inR(b.date)) return; R.repRev += b.charge; T(b.tech).rev += b.charge; if (i === 0) { R.repCount++; T(b.tech).done++; R.repParts += r.parts.reduce((a, p) => a + p.cost, 0); } });
    for (const c of r.comebackLog || []) if (inR(c.date)) T(c.tech).back++;
  }
  for (const p of purs) { if (p.mode === 'used') { R.purUsed += p.total; R.usedCount += p.items.reduce((a, b) => a + b.count, 0); } else R.purSup += p.total; }
  for (const x of exps) { R.exp += num(x.amount); R.expCat[x.cat] = (R.expCat[x.cat] || 0) + num(x.amount); }
  for (const c of st.cash) if (inR(c.date) && c.kind !== 'transfer') { if (c.amt > 0) R.cin += c.amt; else R.cout -= c.amt; }
  for (const r of rets) { R.retValue += r.value; R.retCost += r.cost; }
  R.faultyVal = Object.entries(st.defect).reduce((a, [pid, n]) => a + Math.max(n, 0) * (st.avg[pid] || 0), 0) + Object.values(st.units).filter(u => u.status === 'faulty').reduce((a, u) => a + u.cost, 0);
  R.gross = R.revenue - R.cost - (R.retValue - R.retCost); R.repProfit = R.repRev - R.repParts; R.net = R.gross + R.repProfit - R.exp;
  return R;
}
function reportBody(from, to, forPrint) {
  const R = reportData(from, to), st = S.st, pf = canProfit();
  const models = Object.entries(R.byModel).sort((a, b) => b[1].rev - a[1].rev);
  return `<div class="tiles">
    <div class="tile"><div class="k">Sales</div><div class="v">${money(R.revenue)}</div><div class="s">${R.sales} invoices · ${R.newPh} new + ${R.usedPh} used phones</div></div>
    <div class="tile"><div class="k">Wholesale / retail</div><div class="v">${money(R.wsRev)}</div><div class="s">${R.wsCount} wholesale · retail ${money(R.revenue - R.wsRev)}</div></div>
    <div class="tile"><div class="k">Customer returns</div><div class="v neg">${money(R.retValue)}</div><div class="s">${R.retCount} returns · to suppliers ${money(R.pretValue)}</div></div>
    ${pf ? `<div class="tile"><div class="k">Faulty stock now</div><div class="v">${money(R.faultyVal)}</div><div class="s">at cost — return or claim</div></div>` : ''}
    ${pf ? `<div class="tile"><div class="k">Profit on sales</div><div class="v pos">${money(R.gross)}</div><div class="s">after cost of goods & returns</div></div>` : ''}
    <div class="tile"><div class="k">Repairs</div><div class="v">${money(R.repRev)}</div><div class="s">${R.repCount} delivered${pf ? ' · profit ' + money(R.repProfit) : ''}</div></div>
    <div class="tile"><div class="k">Expenses</div><div class="v neg">${money(R.exp)}</div></div>
    ${pf ? `<div class="tile"><div class="k">Net profit</div><div class="v ${R.net >= 0 ? 'pos' : 'neg'}">${money(R.net)}</div><div class="s">sales + repairs − expenses</div></div>` : ''}
    <div class="tile"><div class="k">Stock bought</div><div class="v">${money(R.purSup)}</div><div class="s">from suppliers</div></div>
    <div class="tile"><div class="k">Used phones bought</div><div class="v">${money(R.purUsed)}</div><div class="s">${R.usedCount} phones · ${R.tradeins} exchanges (${money(R.tradeVal)})</div></div>
    <div class="tile"><div class="k">Money in / out</div><div class="v">${money(R.cin - R.cout)}</div><div class="s">in ${money(R.cin)} · out ${money(R.cout)}</div></div></div>
  <h3>Sold items</h3><div class="tw"><table class="t"><tr><th>Item</th><th class="n">Qty</th><th class="n">Sales</th>${pf ? '<th class="n">Profit</th>' : ''}</tr>${models.length ? models.map(([pid, k]) => `<tr><td>${esc(pname(st.products[pid]))}</td><td class="n">${k.qty}</td><td class="n">${money(k.rev)}</td>${pf ? `<td class="n">${money(k.rev - k.cost)}</td>` : ''}</tr>`).join('') : '<tr><td colspan="4" class="empty">No sales</td></tr>'}</table></div>
  ${R.exp ? `<h3>Expenses by category</h3><div class="tw"><table class="t">${Object.entries(R.expCat).map(([c, v]) => `<tr><td>${esc(c)}</td><td class="n">${money(v)}</td></tr>`).join('')}</table></div>` : ''}
  ${Object.keys(R.tech).length ? `<h3>Repairs by technician</h3><div class="tw"><table class="t"><tr><th>Technician</th><th class="n">Jobs done</th><th class="n">Came back</th><th class="n">Comeback %</th><th class="n">Repair income</th></tr>${Object.entries(R.tech).map(([id, k]) => `<tr><td>${esc(id === '-' ? 'Not assigned' : userName(id) || 'Former staff')}</td><td class="n">${k.done}</td><td class="n ${k.back ? 'neg' : ''}">${k.back}</td><td class="n">${k.done ? Math.round(k.back / k.done * 100) + '%' : '—'}</td><td class="n">${money(k.rev)}</td></tr>`).join('')}</table></div>` : ''}
  <h3>Sales by staff</h3><div class="tw"><table class="t"><tr><th>Staff</th><th class="n">Invoices</th><th class="n">Sales</th></tr>${Object.entries(R.byUser).map(([u, k]) => `<tr><td>${esc(u)}</td><td class="n">${k.n}</td><td class="n">${money(k.amt)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">—</td></tr>'}</table></div>
  ${pf && R.discount ? `<div class="small mut">Discounts given: ${money(R.discount)}</div>` : ''}`;
}
function vReports() {
  const t = today(); const from = S.ui.rFrom || t, to = S.ui.rTo || t;
  const pre = [['Today', t, t], ['Yesterday', addDays(t, -1), addDays(t, -1)], ['Last 7 days', addDays(t, -6), t], ['This month', t.slice(0, 8) + '01', t], ['Last month', (() => { const d = new Date(t.slice(0, 8) + '01T12:00:00'); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 8) + '01'; })(), addDays(t.slice(0, 8) + '01', -1)]];
  return `<div class="row between"><h2>Reports</h2><button class="btn p" data-act="reportPrint">Print / PDF</button></div>
  <div class="chips">${pre.map(([l, a, b]) => `<span class="chip ${from === a && to === b ? 'on' : ''}" data-act="rRange" data-a="${a}" data-b="${b}">${l}</span>`).join('')}</div>
  <div class="row" style="margin-bottom:12px"><input type="date" id="rfrom" value="${from}" style="width:auto"> to <input type="date" id="rto" value="${to}" style="width:auto"></div>
  ${reportBody(from, to)}`;
}
ACT.rRange = d => { S.ui.rFrom = d.a; S.ui.rTo = d.b; render(); };
document.addEventListener('change', ev => { if (ev.target.id === 'rfrom') { S.ui.rFrom = ev.target.value; render(); } if (ev.target.id === 'rto') { S.ui.rTo = ev.target.value; render(); } });
ACT.reportPrint = () => { const t = today(), f = S.ui.rFrom || t, to = S.ui.rTo || t; printDoc(`${docHead('Business Report', '', '', `<div>${fmtDate(f)} – ${fmtDate(to)}</div>`)}<div class="rep">${reportBody(f, to, true).replace(/class="tiles"/, 'class="tiles" style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px"')}</div>${docFoot(false)}`, 'a4'); };

// ================= SETTINGS =================
function vSettings() {
  const s = S.st.settings;
  return `<h2>Settings</h2>
  <div class="card"><div class="row between"><div><div class="t">${esc(S.user.name)}</div><div class="small mut">${esc(S.user.username)} · ${ROLE_LABEL[role()]}</div></div><div class="row"><button class="btn" data-act="myPin">Change my PIN</button><button class="btn d" data-act="logout">Log out</button></div></div></div>
  ${is('owner') ? `<div class="card"><h3 style="margin-top:0">Shop details (printed on invoices)</h3><form id="shopf"><div class="f2">
    <div><label>Shop name</label><input name="shop" value="${esc(s.shop || S.cfgShop)}" placeholder="e.g. Al Madina Mobile & Parts" required></div><div><label>Phone</label><input name="phone" value="${esc(s.phone)}"></div>
    <div class="full"><label>Address</label><input name="address" value="${esc(s.address)}"></div>
    <div><label>Default warranty</label><input name="warranty" value="${esc(s.warranty)}"></div><div><label>Default print</label><select name="printMode"><option value="a4" ${s.printMode !== 'thermal' ? 'selected' : ''}>A4 / PDF</option><option value="thermal" ${s.printMode === 'thermal' ? 'selected' : ''}>Thermal 80mm</option></select></div>
    <div class="full"><label>Terms at bottom of invoice</label><textarea name="terms">${esc(s.terms)}</textarea></div></div><div class="mf"><button class="btn p">Save shop details</button></div></form></div>
  <div class="card"><div class="row between"><h3 style="margin:0">Staff logins</h3><div class="row"><button class="btn" data-act="demoStaff">Add ready-made staff logins</button><button class="btn p" data-act="userNew">+ Add staff</button></div></div>
    <p class="small mut">Owner: everything · Manager: sell, buy, stock, repairs, ledger, expenses (no profit figures) · Accounts: ledger, payments, expenses, reports · Repairer: repair jobs only</p>
    <div class="list">${S.users.map(u => `<div class="li" data-act="userEdit" data-id="${u.id}"><div><div class="t">${esc(u.name)} ${u.active ? '' : '<span class="tag red">Disabled</span>'}</div><div class="m">${esc(u.username)}</div></div><div class="r"><span class="tag blue">${ROLE_LABEL[u.role]}</span></div></div>`).join('')}</div></div>` : ''}
  <div class="card"><h3 style="margin-top:0">Sync</h3><div class="small">${S.online ? 'Online' : 'Offline'} · ${S.outbox.length} entries waiting · ${S.events.length} records on this device${S.lastSync ? ' · last sync ' + fmtTime(S.lastSync) : ''}</div>
    <p class="small mut">The app works without internet. Everything you save is kept on this device and uploads automatically when internet comes back.</p><button class="btn" data-act="syncNow">Sync now</button>
    ${is('owner') && !S.events.length && !S.outbox.length ? '<button class="btn" data-act="seed">Load sample data</button>' : ''}</div>
  ${isStandalone() ? '' : `<div class="card"><h3 style="margin-top:0">Install on this phone / laptop</h3><p class="small mut">Installed, the app opens full-screen from its own icon like a normal app, and works offline.</p>${installBtn(true) || '<p class="small">On Android: Chrome menu ⋮ → <b>Install app</b> (or Add to Home screen).<br>On iPhone: Safari Share button → <b>Add to Home Screen</b>.<br>On laptop: click the install icon at the right end of the Chrome address bar.</p>'}</div>`}
  <p class="credit">PokitBio Mobile Shop Management · Developed by PokitBio</p>`;
}
document.addEventListener('submit', async ev => {
  if (ev.target.id !== 'shopf') return; ev.preventDefault();
  const f = formData(ev.target); await emit('settings.set', f); toast('Shop details saved');
});
ACT.myPin = () => {
  const m = openModal('Change my PIN', `<form><label>Current PIN</label><input name="oldPin" type="password" inputmode="numeric" required><label>New PIN (4–8 digits)</label><input name="newPin" type="password" inputmode="numeric" required><div class="err"></div><div class="mf"><button class="btn p">Change PIN</button></div></form>`);
  $('form', m).onsubmit = async ev => { ev.preventDefault(); try { await api('POST', '/api/me/pin', formData(ev.target)); m.close(); toast('PIN changed'); } catch (e) { $('.err', m).textContent = e.message; } };
};
ACT.userNew = () => userModal(null);
ACT.demoStaff = async () => {
  try {
    const r = await api('POST', '/api/users/demo'); S.users = r.users; await idb.set('users', S.users); render();
    openModal('Staff logins', r.added.length ? `<p class="small">These logins were added. Share them with your staff and ask them to change their PIN in Settings.</p><div class="tw"><table class="t"><tr><th>Username</th><th>PIN</th><th>Role</th></tr>${r.added.map(u => `<tr><td><b>${esc(u.username)}</b></td><td>${esc(u.pin)}</td><td>${ROLE_LABEL[u.role]}</td></tr>`).join('')}</table></div>` : '<p>All the ready-made logins (manager, accounts, repair1, repair2) already exist.</p>', { focus: false });
  } catch (e) { toast(navigator.onLine ? e.message : 'Staff changes need internet.', true); }
};
ACT.userEdit = d => userModal(S.users.find(u => u.id === d.id));
function userModal(u) {
  const m = openModal(u ? 'Edit ' + u.name : 'Add staff', `<form><div class="f2">
    <div><label>Name</label><input name="name" value="${esc(u ? u.name : '')}" required></div>
    <div><label>Username</label><input name="username" value="${esc(u ? u.username : '')}" ${u ? 'disabled' : 'required'} autocapitalize="none"></div>
    <div><label>Role</label><select name="role">${Object.entries(ROLE_LABEL).map(([k, v]) => `<option value="${k}" ${u && u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div><label>${u ? 'New PIN (leave empty to keep)' : 'PIN (4–8 digits)'}</label><input name="pin" inputmode="numeric" ${u ? '' : 'required'}></div>
    ${u ? `<div class="full"><label><input type="checkbox" name="active" ${u.active ? 'checked' : ''} style="width:auto;margin-right:6px">Login enabled</label></div>` : ''}
  </div><div class="err"></div><div class="mf"><button class="btn p">Save</button></div></form>`);
  $('form', m).onsubmit = async ev => {
    ev.preventDefault(); const f = formData(ev.target);
    try {
      const r = u ? await api('PATCH', '/api/users/' + u.id, { name: f.name, role: f.role, pin: f.pin || undefined, active: !!f.active })
        : await api('POST', '/api/users', f);
      S.users = r.users; await idb.set('users', S.users); m.close(); render(); toast('Saved');
    } catch (e) { $('.err', m).textContent = navigator.onLine ? e.message : 'Staff changes need internet.'; }
  };
}

// ================= sample data (for showing the app) =================
ACT.seed = async () => {
  if (!(await confirmBox('This adds sample spare parts, dealers, wholesale invoices, repairs and returns so you can try the app. Only use this on a demo/test setup — sample records stay in the database. Continue?', 'Load sample data'))) return;
  try { const ru = await api('POST', '/api/users/demo'); S.users = ru.users; await idb.set('users', S.users); } catch { }
  const rep1 = (S.users.find(u => u.username === 'repair1') || S.user).id;
  const t = today(), d1 = addDays(t, -3), d2 = addDays(t, -1);
  const im = () => '35' + String(Math.floor(Math.random() * 1e13)).padStart(13, '0');
  const P = (kind, cat, brand, model, variant, sku, compat, cost, price, wprice, qty, min = 0) => ({ id: uid(), kind, cat, brand, model, variant, sku, compat, price, wprice, min, _cost: cost, _qty: qty });
  const lcdA15 = P('part', 'LCD / Screen', 'Samsung', 'A15 LCD', 'OLED', 'LCD-A15', 'A15, A15 5G', 4200, 6500, 5200, 12, 3);
  const lcdRN12 = P('part', 'LCD / Screen', 'Xiaomi', 'Redmi Note 12 LCD', 'Original', 'LCD-RN12', 'Redmi Note 12, Note 12 4G', 5200, 7800, 6300, 8, 2);
  const lcdHot = P('part', 'LCD / Screen', 'Infinix', 'Hot 30 LCD', 'Copy', 'LCD-HOT30', 'Hot 30, Hot 30i, Hot 30 Play', 2600, 4200, 3300, 10, 3);
  const lcdIp11 = P('part', 'LCD / Screen', 'Apple', 'iPhone 11 LCD', 'Incell', 'LCD-IP11', 'iPhone 11', 3800, 6000, 4700, 6, 2);
  const batY20 = P('part', 'Battery', 'Vivo', 'Y20 battery', 'B-O9', 'BAT-Y20', 'Y20, Y20s, Y12s', 900, 1800, 1250, 25, 5);
  const batBN54 = P('part', 'Battery', 'Xiaomi', 'BN54 battery', '', 'BAT-BN54', 'Redmi 9, Redmi Note 9', 850, 1700, 1150, 20, 5);
  const port = P('part', 'Charging port / flex', 'OEM', 'Type-C charging port', 'Universal', 'PORT-C', 'Most Type-C phones', 120, 500, 250, 60, 10);
  const bgIp12 = P('part', 'Back glass / housing', 'Apple', 'iPhone 12 back glass', 'Big hole', 'BG-IP12', 'iPhone 12', 450, 1200, 750, 15, 3);
  const spk = P('part', 'Speaker / mic', 'Oppo', 'A5s ringer speaker', '', 'SPK-A5S', 'A5s, A7, A12', 150, 450, 280, 30, 5);
  const tool = P('part', 'Tools & machines', 'Relife', 'Screwdriver set', '', 'TL-SCR', '', 900, 1800, 1400, 5, 1);
  const chg = P('accessory', 'Charger / cable', 'Generic', '20W Type-C charger', '', 'ACC-CH20', '', 550, 1200, 800, 40, 10);
  const glass = P('accessory', 'Glass protector', 'Generic', '9D tempered glass', '', 'ACC-GL9D', 'All models', 30, 250, 80, 300, 50);
  const buds = P('accessory', 'Handsfree / earbuds', 'Audionic', 'Airbuds 550', '', 'ACC-AB550', '', 1100, 2500, 1700, 15, 3);
  const parts = [lcdA15, lcdRN12, lcdHot, lcdIp11, batY20, batBN54, port, bgIp12, spk, tool, chg, glass, buds];
  const a15 = { id: uid(), kind: 'phone', brand: 'Samsung', model: 'Galaxy A15', variant: '8/256', price: 52000, wprice: 49500, min: 1 };
  const ip11 = { id: uid(), kind: 'phone', brand: 'Apple', model: 'iPhone 11', variant: '128GB', price: 0, min: 0 };
  const hall = { id: uid(), type: 'supplier', name: 'Hall Road Parts Wholesale', phone: '03001234567', address: 'Hall Road, Lahore', opening: 0, date: d1 };
  const khi = { id: uid(), type: 'supplier', name: 'Saddar Mobile Market (Karachi)', phone: '03211112223', address: 'Saddar, Karachi', opening: 0, date: d1 };
  const star = { id: uid(), type: 'customer', level: 'wholesale', name: 'Star Mobile Repair', phone: '03111234567', address: 'Jhang Road', opening: 12000, date: d1 };
  const bism = { id: uid(), type: 'customer', level: 'wholesale', name: 'Bismillah Mobile Zone', phone: '03451239876', address: 'Madina Town', opening: 0, date: d1 };
  const imran = { id: uid(), type: 'customer', level: 'retail', name: 'Imran Ali', phone: '03331112233', address: 'Peoples Colony', opening: 0, date: d1 };
  const aI = [im(), im()], ipI = im();
  const ev = [];
  ev.push(['account.opening', { method: 'cash', amount: 100000, date: d1, note: 'Opening cash' }], ['account.opening', { method: 'bank', amount: 400000, date: d1, note: 'Opening bank' }]);
  for (const p of parts) { const { _cost, _qty, ...clean } = p; ev.push(['product.add', clean]); }
  ev.push(['product.add', a15], ['product.add', ip11]);
  [hall, khi, star, bism, imran].forEach(x => ev.push(['party.add', x]));
  const partsTotal = parts.reduce((a, p) => a + p._cost * p._qty, 0);
  ev.push(['purchase.add', { id: uid(), no: 'PUR-0001', mode: 'supplier', date: d1, party_id: hall.id, items: parts.map(p => ({ product_id: p.id, qty: p._qty, cost: p._cost, price: p.price, wprice: p.wprice })), paid: Math.round(partsTotal * 0.7 / 1000) * 1000, method: 'bank', note: 'Bill #A-2291' }]);
  ev.push(['purchase.add', { id: uid(), no: 'PUR-0002', mode: 'supplier', date: d1, party_id: khi.id, items: [{ product_id: a15.id, condition: 'new', cost: 47000, price: 52000, imeis: aI.map((x, i) => ({ imei: x, imei2: im(), color: ['Black', 'Blue'][i] })) }], paid: 94000, method: 'bank', note: '' }]);
  ev.push(['purchase.add', { id: uid(), no: 'UP-0001', mode: 'used', date: d2, seller: { name: 'Usman Ali', phone: '03211234567', cnic: '33100-0000000-1', address: 'Madina Town' }, items: [{ product_id: ip11.id, condition: 'used', cost: 62000, price: 72000, imeis: [{ imei: ipI, imei2: im(), color: 'White' }], notes: 'Battery 81%, face ID working', details: { grade: 'B — good', battery: '81%', pta: 'Approved', box: 'Only phone' } }], paid: 62000, method: 'cash' }]);
  ev.push(['sale.add', { id: uid(), no: 'INV-0001', date: d2, party_id: star.id, walkin: null, level: 'wholesale', items: [{ t: 'qty', product_id: lcdA15.id, qty: 5, price: 5200 }, { t: 'qty', product_id: batY20.id, qty: 10, price: 1250 }, { t: 'qty', product_id: port.id, qty: 20, price: 250 }], discount: 0, tradein: null, paid: 20000, method: 'jazzcash', warranty: 'LCD: check before fitting. No warranty after fitting or on broken glass.', note: '' }]);
  ev.push(['sale.add', { id: uid(), no: 'INV-0002', date: t, party_id: bism.id, walkin: null, level: 'wholesale', items: [{ t: 'qty', product_id: lcdRN12.id, qty: 3, price: 6300 }, { t: 'qty', product_id: glass.id, qty: 50, price: 80 }], discount: 0, tradein: null, paid: 22900, method: 'cash', warranty: 'LCD: check before fitting.', note: '' }]);
  ev.push(['sale.add', { id: uid(), no: 'INV-0003', date: t, party_id: null, walkin: { name: 'Hamza', phone: '03331234567', cnic: '' }, level: 'retail', items: [{ t: 'unit', imei: aI[0], price: 51500 }, { t: 'qty', product_id: glass.id, qty: 1, price: 250 }, { t: 'qty', product_id: chg.id, qty: 1, price: 1200 }], discount: 450, tradein: null, paid: 52500, method: 'cash', warranty: '1 year official Samsung warranty', note: '' }]);
  const j1 = uid(), j2 = uid();
  ev.push(['repair.add', { id: j1, no: 'JOB-0001', date: d2, name: 'Kamran', phone: '03451234567', party_id: null, device: 'iPhone 11', imei: '', issue: 'Screen broken, touch not working', received: 'Phone only', lock: '', estimate: 7500, due: t, advance: 2000, method: 'cash', assigned_to: rep1 }]);
  ev.push(['repair.update', { id: j1, status: 'ready', parts: [{ product_id: lcdIp11.id, qty: 1, price: 6000 }] }]);
  ev.push(['repair.add', { id: j2, no: 'JOB-0002', date: t, name: 'Ayesha', phone: '03007654321', party_id: null, device: 'Vivo Y20', imei: '', issue: 'Battery drains fast', received: 'Phone + cover', lock: '', estimate: 2200, due: t, advance: 0, method: 'cash', assigned_to: rep1 }]);
  ev.push(['repair.update', { id: j2, status: 'ready', parts: [{ product_id: batY20.id, qty: 1, price: 1800 }] }]);
  ev.push(['repair.deliver', { id: j2, date: t, charge: 2200, paid: 2200, method: 'cash', returned: false }]);
  ev.push(['sale.return', { id: uid(), no: 'SR-0001', date: t, party_id: star.id, walkin: null, sale_no: 'INV-0001', items: [{ t: 'qty', product_id: lcdA15.id, qty: 1, price: 5200, cond: 'faulty' }], refund: 0, method: 'cash', note: 'Dead on arrival — no display' }]);
  ev.push(['purchase.return', { id: uid(), no: 'PR-0001', date: t, party_id: hall.id, items: [{ t: 'qty', product_id: lcdA15.id, qty: 1, cost: 4200, from: 'faulty' }], refund: 0, method: 'cash', note: 'Faulty A15 LCD sent back for claim' }]);
  ev.push(['payment.add', { id: uid(), no: 'RCV-0001', party_id: star.id, dir: 'in', amount: 15000, method: 'cash', date: t, note: '' }]);
  ev.push(['expense.add', { id: uid(), cat: 'Tea / Food', amount: 400, method: 'cash', date: t, note: 'Tea for staff' }]);
  await emitMany(ev); toast('Sample data loaded'); S.view = 'home'; render();
};

// ================= install as app =================
let deferredInstall = null;
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installBtn(big) {
  if (isStandalone()) return '';
  if (deferredInstall) return `<button class="${big ? 'btn g' : 'sync inst'}" ${big ? 'style="width:100%;margin-top:8px"' : ''} data-act="install">📲 Install app</button>`;
  if (isIOS()) return `<button class="${big ? 'btn' : 'sync inst'}" ${big ? 'style="width:100%;margin-top:8px"' : ''} data-act="installIOS">📲 Install</button>`;
  return '';
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; render(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; toast('App installed — open it from your home screen'); render(); });
ACT.install = async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice.catch(() => { }); deferredInstall = null; render(); };
ACT.installIOS = () => openModal('Install on iPhone', `<ol class="small" style="padding-left:18px;line-height:1.9"><li>Open this page in <b>Safari</b></li><li>Tap the <b>Share</b> button (square with arrow)</li><li>Tap <b>Add to Home Screen</b> → <b>Add</b></li></ol>`, { focus: false });

// ================= start =================
(async () => {
  try { await idb.open(); S.events = (await idb.get('events')) || []; S.seq = (await idb.get('seq')) || 0; S.outbox = (await idb.get('outbox')) || []; S.users = (await idb.get('users')) || []; } catch (e) { console.warn('Local storage unavailable', e); }
  if (S.user && S.user.role === 'repairer') S.view = 'repairs';
  rebuild();
  fetch('/api/config').then(r => r.json()).then(c => { const s = c.shop || ''; if (s !== S.cfgShop) { S.cfgShop = s; if (S.token) render(); } }).catch(() => { });
  if (S.token) sync(true);
  setInterval(() => sync(), 20000);
  window.addEventListener('online', () => { S.online = true; sync(); });
  window.addEventListener('offline', () => { S.online = false; paintSync(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { });
})();
