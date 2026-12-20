'use strict';
// ====================== POS, payment, split/merge/move, refunds, tables, KDS ======================
function nextNo() { const s = DB.s; if (s.orderNo == 'daily') { const d = today(); if (s.noDay != d) { s.noDay = d; s.no = 1 } } return s.no++ }
const P = () => S.pos ||= { type: 'take', tid: null, sid: null, oid: null, cat: null, q: '' };
const curOrd = () => { const p = P(); return p.oid ? DB.orders.find(o => o.id == p.oid && o.st == 'open') : null };
const openShiftOrAsk = () => { if (DB.cur) return true; if (DB.s.needShift) { toast('افتح وردية الأول', 'w'); shiftModal(); return false } DB.cur = { id: uid(), uid: S.user.id, u: S.user.name, open: Date.now(), oc: 0, auto: 1 }; toast('تم فتح وردية تلقائيًا'); return true };

function mkOrder() {
  if (!openShiftOrAsk()) return null;
  const p = P(), o = { id: uid(), no: nextNo(), type: p.type, tid: p.type == 'dine' ? p.tid : null, sid: p.sid, cu: null, dl: null, items: [], disc: null, note: '', st: 'open', at: Date.now(), cash: S.user.name, uid: S.user.id, day: today() };
  DB.orders.push(o); p.oid = o.id;
  if (p.sid) { const s = DB.sess.find(s => s.id == p.sid); if (s) s.oid = o.id }
  return o;
}
function enterPos(q) {
  const p = P(); history.replaceState(0, 0, '#/pos');
  if (q.get('oid')) { const o = ord(q.get('oid')); if (o) { if (o.st == 'held') o.st = 'open'; p.oid = o.id; p.type = o.type; p.tid = o.tid; p.sid = o.sid } return }
  p.oid = null; p.tid = null; p.sid = null;
  if (q.get('table')) { p.type = 'dine'; p.tid = q.get('table'); const o = DB.orders.find(o => (o.st == 'open' || o.st == 'held') && o.tid == p.tid); if (o) { o.st = 'open'; p.oid = o.id } }
  else if (q.get('sid')) { p.type = 'ps'; p.sid = q.get('sid'); const s = DB.sess.find(s => s.id == p.sid); const o = s?.oid && ord(s.oid); if (o && o.st == 'open') p.oid = o.id }
  else if (q.get('type')) p.type = q.get('type');
  else p.type = 'take';
}

// ---------- adding items ----------
function pickTable(cb) {
  const free = DB.tables.filter(t => !t.del && !DB.orders.some(o => (o.st == 'open' || o.st == 'held') && o.tid == t.id));
  modal({ t: 'اختر طاولة', b: `<div class=grid style="grid-template-columns:repeat(auto-fill,minmax(110px,1fr))">${act(DB.tables).map(t => { const b = !free.includes(t); return `<button class="${b ? 'g' : 'o'}" data-a="pos.tbl" data-id="${t.id}" ${b ? 'disabled' : ''}>${E(t.name)}</button>` }).join('')}</div>` });
  A['pos.tbl'] = el => { cm(); const p = P(); p.tid = el.dataset.id; const o = curOrd(); if (o) o.tid = p.tid; cb && cb(); view() };
}
function lineFrom(p, v = {}) {
  const sz = v.sz && p.sizes?.find(z => z.n == v.sz), base = sz ? sz.p : p.price, ad = (v.ad || []).map(n => p.adds.find(a => a.n == n)).filter(Boolean);
  return { id: uid(), pid: p.id, name: p.name, price: R2(base + sum(ad, 'p')), qty: v.qty || 1, cost: p.cost || 0, sz: sz ? sz.n : '', ad: ad.map(a => ({ n: a.n, p: a.p })), note: v.note || '', stn: p.stn, sent: 0, st: '' };
}
function addItem(pid, v = {}) {
  const p = prodOf(pid); if (!p || !p.active) return;
  const pp = P(); if (pp.type == 'dine' && !pp.tid && !curOrd()) return pickTable(() => addItem(pid, v));
  if (pp.type == 'ps' && !pp.sid) return toast('اختر جلسة بلايستيشن من شاشة البلايستيشن (زرار "طلبات")', 'w', 'ps');
  if (!inStock(p, (v.qty || 1))) return toast('غير متوفر في المخزون', 'e');
  const o = curOrd() || mkOrder(); if (!o) return;
  const L = lineFrom(p, v), x = o.items.find(i => i.pid == L.pid && !i.sent && !i.void && !i.gift && i.sz == L.sz && !i.note && !L.note && !i.ad.length && !L.ad.length && i.price == L.price);
  x ? x.qty += L.qty : o.items.push(L); view();
}
A['pos.add'] = el => { const p = prodOf(el.dataset.id); if (p.sizes?.length || p.adds?.length) return A['pos.item'](el); addItem(el.dataset.id) };
A['pos.item'] = el => {
  const p = prodOf(el.dataset.id); if (!p) return;
  modal({
    t: E(p.name) + ' — ' + money(p.price),
    b: `<div class=fm>${p.sizes?.length ? `<label>الحجم<select name=sz>${[`<option value="">عادي — ${money(p.price)}</option>`, ...p.sizes.map(z => `<option value="${E(z.n)}">${E(z.n)} — ${money(z.p)}</option>`)].join('')}</select></label>` : ''}
    ${p.adds?.length ? `<label>إضافات</label>${p.adds.map(a => `<label style="display:flex;gap:8px;align-items:center;margin:2px 0"><input type=checkbox data-ad="${E(a.n)}" style="width:auto;min-height:0"> ${E(a.n)} (+${money(a.p)})</label>`).join('')}` : ''}
    <label>ملاحظة<input name=note placeholder="بدون سكر…"></label><label>الكمية<input name=qty type=number value=1 min=1></label></div>`,
    btns: [{ t: 'إضافة للطلب', c: 'o', f: m => { const v = rd(m); addItem(p.id, { sz: v.sz, note: v.note, qty: Math.max(1, v.qty | 0), ad: $$('[data-ad]:checked', m).map(e => e.dataset.ad) }); return true } }]
  });
};
// edit an existing cart line (note / qty / price)
A['pos.line'] = el => {
  const o = curOrd(), i = o?.items.find(x => x.id == el.dataset.id); if (!i || i.void) return;
  modal({
    t: E(i.name), b: form([['note', 'ملاحظة', 'text'], ['price', 'سعر الوحدة', 'number', 0, can('price') ? '' : 'readonly']], i),
    btns: [{ t: 'حفظ', f: m => { const v = rd(m); i.note = v.note; if (v.price != i.price) { guard('price', 'تعديل سعر ' + i.name, who => { log('price', `${o.no}:${i.name} ${i.price}→${v.price}`, who); i.price = v.price; view() }) } } }]
  });
};

// ---------- line actions ----------
const sentLine = i => i.sent;
function voidLine(o, i, qty) {
  const run = why => {
    const p = prn(i.stn == 'bar' ? 'bar' : 'kit');
    if (DB.s.kdsPrint && p && p.auto !== 0 && i.stn != 'none') printDoc(ticket(o, [{ ...i, qty }], { cancel: 1 }), p.role);
    log('void', `#${o.no} ${i.name}×${qty} — ${why}`);
    if (qty >= i.qty) { i.void = 1; i.vwhy = why } else i.qty -= qty;
    view();
  };
  guard('void', `إلغاء ${i.name} بعد الإرسال للمطبخ`, () => needReason('سبب الإلغاء', run));
}
A['pos.q'] = el => {
  const o = curOrd(), i = o?.items.find(x => x.id == el.dataset.id), d = +el.dataset.d; if (!i || i.void) return;
  if (d > 0) { if (i.sent) { const L = { ...i, id: uid(), qty: 1, sent: 0, st: '', at: 0 }; if (!inStock(prodOf(i.pid), 1) && !i.time) return toast('غير متوفر', 'e'); o.items.push(L) } else { if (!i.time && prodOf(i.pid) && !inStock(prodOf(i.pid), i.qty + 1)) return toast('غير متوفر في المخزون', 'e'); i.qty++ } return view() }
  if (i.sent) return voidLine(o, i, 1);
  i.qty--; if (i.qty < 1) o.items = o.items.filter(x => x !== i); view();
};
A['pos.del'] = el => { const o = curOrd(), i = o?.items.find(x => x.id == el.dataset.id); if (!i) return; if (i.time) return toast('بند وقت اللعب بيتحذف بإلغاء إنهاء الجلسة', 'w'); if (i.sent) return voidLine(o, i, i.qty); o.items = o.items.filter(x => x !== i); view() };
A['pos.gift'] = el => {
  const o = curOrd(), i = o?.items.find(x => x.id == el.dataset.id); if (!i) return;
  if (i.gift) { i.gift = 0; return view() }
  guard('gift', 'هدية (Comp) للصنف ' + i.name, who => needReason('سبب الهدية', why => { i.gift = 1; i.gwhy = why; log('gift', `#${o.no} ${i.name}×${i.qty} — ${why}`, who); view() }));
};

// ---------- order-level actions ----------
A['pos.send'] = () => {
  const o = curOrd(); if (!o) return; const nw = o.items.filter(i => !i.sent && !i.void && !i.time);
  if (!nw.length) return toast('مفيش أصناف جديدة للإرسال', 'w');
  if (o.type == 'delivery' && !o.dl) return A['pos.dl']();
  const t = Date.now(); nw.forEach(i => { i.sent = 1; i.st = 'new'; i.at = t });
  if (DB.s.kdsPrint) ['kit', 'bar'].forEach(r => { const l = nw.filter(i => i.stn == r); const p = prn(r); if (l.length && p && p.auto !== 0) printDoc(ticket(o, l), r) });
  save(); toast('اتبعت للمطبخ', 's'); view();
};
A['pos.hold'] = () => { const o = curOrd(); if (!o || !o.items.length) return; o.st = 'held'; P().oid = null; toast('تم التعليق'); view() };
A['pos.held'] = () => {
  const l = DB.orders.filter(o => o.st == 'held');
  modal({ t: 'الطلبات المعلقة', b: l.map(o => `<button class="g" style="width:100%;text-align:right" data-a="pos.resume" data-id="${o.id}">#${o.no} — ${TY[o.type]}${o.tid ? ' ' + E(tn(o.tid)) : ''} — ${money(calc(o).total)} — ${fT(o.at)}</button>`).join('') || '<div class=empty>لا توجد طلبات معلقة</div>' });
};
A['pos.resume'] = el => { cm(); go('pos?oid=' + el.dataset.id) };
A['pos.disc'] = () => {
  const o = curOrd(); if (!o) return;
  guard('disc', 'تطبيق خصم على الطلب', who => modal({
    t: 'خصم', b: form([['t', 'النوع', 'sel', [['%', 'نسبة %'], ['f', 'مبلغ']]], ['v', 'القيمة', 'number'], ['why', 'السبب (إجباري)']], { t: o.disc?.t || '%', v: o.disc?.v || 0, why: o.disc?.why || '' }),
    btns: [{ t: 'تطبيق', c: 'o', f: m => { const v = rd(m); if (v.v > 0 && !v.why.trim()) { toast('اكتب سبب الخصم', 'e'); return false } if (v.t == '%' && v.v > 100) { toast('النسبة أكبر من 100', 'e'); return false } o.disc = v.v > 0 ? { t: v.t, v: v.v, why: v.why } : null; log('discount', `#${o.no}: ${v.v}${v.t} — ${v.why}`, who) } }]
  }));
};
A['pos.note'] = () => { const o = curOrd(); if (o) ask('ملاحظة للطلب', [['n', 'الملاحظة', 'text']], { n: o.note }, v => { o.note = v.n }) };
A['pos.pre'] = () => { const o = curOrd(); if (!o?.items.length) return; o.hb = 1; printDoc(rcpt(o, { pre: 1 }), 'receipt'); toast('تمت الطباعة المبدئية'); view() };
A['pos.cancel'] = () => {
  const o = curOrd(); if (!o) return;
  const run = () => needReason('سبب إلغاء الطلب', why => {
    o.items.filter(i => i.sent && !i.void && i.stn != 'none').forEach(i => { const p = prn(i.stn == 'bar' ? 'bar' : 'kit'); if (DB.s.kdsPrint && p?.auto !== 0) printDoc(ticket(o, [i], { cancel: 1 }), p.role) });
    o.st = 'void'; o.vwhy = why; log('cancel', `#${o.no} — ${why}`);
    if (o.sid) psOrderCancelled(o);
    P().oid = null; toast('تم إلغاء الطلب'); view();
  });
  o.items.some(i => i.sent) ? guard('void', 'إلغاء طلب أُرسل للمطبخ', run) : confirmBox('إلغاء الطلب؟', () => run(), { danger: 1, ok: 'متابعة' });
};
A['pos.reprint'] = () => { const l = DB.orders.filter(o => o.st == 'paid').sort((a, b) => b.paidAt - a.paidAt)[0]; if (!l) return toast('مفيش فواتير', 'w'); printDoc(rcpt(l, { dup: 1 }), 'receipt') };
A['pos.type'] = el => {
  const p = P(), t = el.dataset.t, o = curOrd();
  if (t == 'ps') { const l = DB.sess; return modal({ t: 'اختر جلسة', b: l.map(s => `<button class=g style="width:100%;text-align:right" data-a="pos.sess" data-id="${s.id}">${E(devOf(s.dev)?.name || '')}</button>`).join('') || '<div class=empty>مفيش جلسات شغالة — ابدأ جلسة من شاشة البلايستيشن</div>' }) }
  if (o && o.sid) return toast('طلب مرتبط بجلسة بلايستيشن', 'w');
  p.type = t; p.sid = null;
  if (t == 'dine') { if (o) return pickTable(() => { o.type = 'dine'; o.tid = P().tid; view() }); if (!p.tid) return pickTable(() => view()) } else { p.tid = null; if (o) { o.type = t; o.tid = null } }
  if (t == 'delivery') return A['pos.dl']();
  view();
};
A['pos.sess'] = el => { cm(); go('pos?sid=' + el.dataset.id) };
A['pos.tablebtn'] = () => { const o = curOrd(); pickTable(() => { if (o) { o.tid = P().tid } view() }) };

// delivery details
A['pos.dl'] = () => {
  const p = P(); let o = curOrd(); const x = o?.dl || {};
  modal({
    t: 'بيانات الدليفري', b: form([['phone', 'التليفون', 'tel'], ['name', 'الاسم'], ['addr', 'العنوان'], ['fee', 'رسوم التوصيل', 'number'], ['src', 'مصدر الطلب', 'sel', ['مباشر', 'طلبات', 'إلمينيو', 'واتساب', 'تليفون'].map(v => [v, v])], ['drv', 'السائق', 'sel', [['', '—'], ...(DB.drivers || []).map(d => [d, d])]]], { fee: 0, src: 'مباشر', ...x }),
    btns: [{ t: 'حفظ', c: 'o', f: m => { const v = rd(m); if (!v.phone || !v.addr) { toast('التليفون والعنوان مطلوبين', 'e'); return false } p.type = 'delivery'; p.tid = null; o = curOrd() || mkOrder(); if (!o) return false; o.type = 'delivery'; o.tid = null; o.dl = v; const c = DB.custs.find(c => !c.del && c.phone == v.phone); if (c) setCust(o, c.id) } }],
    onOpen: m => { const ph = $('[name=phone]', m); ph.addEventListener('change', () => { const c = DB.custs.find(c => !c.del && c.phone == ph.value); if (c) { $('[name=name]', m).value = c.name; $('[name=addr]', m).value = c.addr || '' } }) }
  });
};

// customer
function setCust(o, id) { o.cu = id; const c = custOf(id); if (c?.dp > 0 && !o.disc) o.disc = { t: '%', v: c.dp, why: 'خصم عميل' } }
A['pos.cust'] = () => {
  const o = curOrd(); if (!o) return toast('ابدأ طلب الأول', 'w');
  modal({ t: 'العميل', b: `<input id=cq data-i=cq placeholder="بحث بالاسم أو التليفون" style="width:100%"><div id=cl style="margin-top:8px"></div>`, btns: [{ t: 'عميل جديد', c: 'o', f: () => { newCust(c => { setCust(o, c.id); view() }); return false } }, ...(o.cu ? [{ t: 'إزالة العميل', c: 'r', f: () => { o.cu = null } }] : [])], onOpen: () => I.cq($('#cq')) });
};
I.cq = el => { const q = el.value.trim(); $('#cl').innerHTML = act(DB.custs).filter(c => !q || c.name.includes(q) || (c.phone || '').includes(q)).slice(0, 30).map(c => `<button class=g style="width:100%;text-align:right" data-a="pos.setc" data-id="${c.id}">${E(c.name)} <small>${E(c.phone)}</small> ${c.vip ? '⭐' : ''} ${c.bal ? tag('آجل ' + money(c.bal), 'r') : ''}</button>`).join('') || '<div class=empty>لا نتائج</div>' };
A['pos.setc'] = el => { const o = curOrd(); if (!o) return; setCust(o, el.dataset.id); cm(); view() };
function newCust(cb) {
  ask('عميل جديد', [['name', 'الاسم'], ['phone', 'التليفون', 'tel'], ['addr', 'العنوان']], {}, v => { if (!v.name.trim()) { toast('الاسم مطلوب', 'e'); return false } const c = { id: uid(), name: v.name, phone: v.phone, addr: v.addr, bal: 0, pts: 0, vip: 0, dp: 0, lim: 0, notes: '', at: Date.now() }; DB.custs.push(c); cb && cb(c) });
}

// ---------- split / move items / merge / move table ----------
function pickItemsModal(o, title, okText, cb) {
  const L = o.items.filter(i => !i.void && !i.time);
  modal({
    t: title, b: L.map(i => `<div class=ln><span class=nm>${E(i.name)}${i.sz ? ' (' + E(i.sz) + ')' : ''} <small>${money(i.price)}</small></span><span>من ${i.qty}:</span><input data-pk="${i.id}" type=number min=0 max=${i.qty} value=0 style="width:70px"></div>`).join('') || '<div class=empty>لا أصناف</div>',
    btns: [{ t: okText, c: 'o', f: m => { const take = $$('[data-pk]', m).map(e => ({ id: e.dataset.pk, q: Math.min(+e.value || 0, o.items.find(i => i.id == e.dataset.pk).qty) })).filter(x => x.q > 0); if (!take.length) { toast('اختر أصناف', 'e'); return false } const tot = sum(L, 'qty'); if (sum(take, 'q') >= tot && o.items.filter(i => !i.void && i.time).length == 0 && okText.includes('منفصل')) { toast('لو هتدفع كل الأصناف استخدم زرار الدفع العادي', 'w'); return false } cb(take) } }]
  });
}
const cloneLines = (o, take) => take.map(x => { const i = o.items.find(i => i.id == x.id); return { ...i, id: uid(), qty: x.q } });
const removeLines = (o, take) => take.forEach(x => { const i = o.items.find(i => i.id == x.id); i.qty -= x.q; if (i.qty <= 0) o.items = o.items.filter(z => z !== i) });
A['pos.split'] = () => {
  const o = curOrd(); if (!o?.items.length) return toast('الطلب فاضي', 'w');
  modal({
    t: 'تقسيم الفاتورة', b: `<p>اختر طريقة التقسيم:</p><div class=bar><button data-a=pos.splitItems>بالأصناف (دفع جزء منفصل)</button><button class=w data-a=pos.splitEq>بالتساوي على أفراد</button></div>`
  });
};
A['pos.splitItems'] = () => {
  const o = curOrd(); cm();
  pickItemsModal(o, 'اختر الأصناف اللي هتتدفع منفصلة', 'دفع الأصناف المحددة منفصلة', take => {
    const d = { ...o, id: uid(), items: cloneLines(o, take), disc: null, sid: null, no: 0 };
    setTimeout(() => payModal(d, { split: { src: o, take } }), 20); return false;
  });
};
A['pos.splitEq'] = () => { cm(); const o = curOrd(); payModal(o, { eq: 1 }) };
A['pos.move'] = () => { // move table
  const o = curOrd(); if (!o?.tid) return toast('الطلب مش على طاولة', 'w');
  const f = act(DB.tables).filter(t => !DB.orders.some(x => (x.st == 'open' || x.st == 'held') && x.tid == t.id));
  if (!f.length) return toast('مفيش طاولة فاضية', 'w');
  ask('نقل لطاولة', [['t', 'الطاولة', 'sel', f.map(t => [t.id, t.name])]], 0, v => { log('moveTable', `#${o.no} ${tn(o.tid)}→${tn(v.t)}`); o.tid = P().tid = v.t; toast('تم النقل') }, { ok: 'نقل' });
};
A['pos.merge'] = () => {
  const o = curOrd(); if (!o?.tid) return toast('الطلب مش على طاولة', 'w');
  const b = DB.orders.filter(x => (x.st == 'open' || x.st == 'held') && x.tid && x.id != o.id); if (!b.length) return toast('مفيش طاولة تانية مشغولة', 'w');
  ask('دمج مع طاولة', [['t', 'الطاولة', 'sel', b.map(x => [x.id, tn(x.tid) + ' — #' + x.no])]], 0, v => { const x = ord(v.t); o.items.push(...x.items); x.st = 'void'; x.vwhy = 'دمج في #' + o.no; x.merged = o.id; x.items = []; log('merge', `#${x.no}→#${o.no}`); toast('تم الدمج') }, { ok: 'دمج' });
};
A['pos.moveItems'] = () => {
  const o = curOrd(); if (!o?.items.length) return toast('الطلب فاضي', 'w');
  const others = DB.orders.filter(x => x.st == 'open' && x.id != o.id && x.type == 'dine'), free = act(DB.tables).filter(t => !DB.orders.some(x => (x.st == 'open' || x.st == 'held') && x.tid == t.id));
  pickItemsModal(o, 'نقل أصناف لطلب آخر', 'التالي', take => {
    setTimeout(() => ask('نقل إلى', [['to', 'الطلب / الطاولة', 'sel', [...others.map(x => ['o:' + x.id, 'طلب ' + tn(x.tid) + ' #' + x.no]), ...free.map(t => ['t:' + t.id, 'طاولة فاضية: ' + t.name])]]], 0, v => {
      const [k, id] = v.to.split(':'); let dst;
      if (k == 'o') dst = ord(id); else { dst = { id: uid(), no: nextNo(), type: 'dine', tid: id, sid: null, cu: null, dl: null, items: [], disc: null, note: '', st: 'open', at: Date.now(), cash: S.user.name, uid: S.user.id, day: today() }; DB.orders.push(dst) }
      dst.items.push(...cloneLines(o, take).map(i => ({ ...i }))); removeLines(o, take); log('moveItems', `#${o.no}→#${dst.no}`); toast('تم النقل');
    }, { ok: 'نقل' }), 30); return false;
  });
};

// ====================== Payment ======================
let PY = null; // current payment context
function payModal(o, ctx = {}, ov = false) {
  if (!o?.items.some(i => !i.void)) return toast('الطلب فاضي', 'w');
  if (!can('pay') && !ov) return guard('pay', 'صلاحية الدفع', () => payModal(o, ctx, true));
  if (o.type == 'delivery' && !o.dl) return A['pos.dl']();
  if (!openShiftOrAsk()) return;
  const s = o.sid && DB.sess.find(s => s.id == o.sid);
  PY = { o, ctx, lines: [], tip: 0, cu: o.cu || null, n: 2 };
  if (s?.prepaid > 0) PY.lines.push({ m: 'pre', a: Math.min(s.prepaid, calc(o).total), lock: 1 });
  modal({ t: 'الدفع — طلب ' + (o.no || '(جزء منفصل)'), b: '<div id=pyb></div>', btns: [], w: 1, onOpen: payRender });
}
const pyNeed = () => R2(calc(PY.o).total + (+PY.tip || 0));
const pyPaid = () => R2(sum(PY.lines, 'a'));
const pyRem = () => R2(Math.max(0, pyNeed() - pyPaid()));
function payRender() {
  const el = $('#pyb'); if (!el || !PY) return; const o = PY.o, t = calc(o), need = pyNeed(), paid = pyPaid(), rem = pyRem(), cu = PY.cu ? custOf(PY.cu) : null;
  const cashT = sum(PY.lines.filter(l => l.m == 'cash'), 'a'), others = sum(PY.lines.filter(l => l.m != 'cash'), 'a'), chg = R2(Math.max(0, cashT - Math.max(0, need - others)));
  const m = PY.m || 'cash';
  el.innerHTML = `<div class=bar><div><div class=kpi>المطلوب</div><div class=big style="color:var(--ac)">${money(need)}</div></div><div class=sp></div><div><div class=kpi>المتبقي</div><div class=big style="color:${rem ? 'var(--r)' : 'var(--g)'}">${money(rem)}</div></div>${chg ? `<div style="margin-inline-start:16px"><div class=kpi>الباقي للعميل</div><div class=big style="color:var(--o)">${money(chg)}</div></div>` : ''}</div>
  <div class=bar><label class=kpi>إكرامية <input type=number value="${PY.tip || ''}" data-i=ptip style="width:90px" min=0></label>
  <button class="g s" data-a=py.cust>👤 ${cu ? E(cu.name) : 'اختيار عميل'}</button>${cu && DB.s.lyOn ? `<span class=kpi>نقاط: ${cu.pts || 0}</span>` : ''}${t.d ? tag('خصم ' + money(t.d), 'w') : ''}</div>
  <div class="ps-r">${PY.lines.map((l, i) => `<div class=row><span>${PAYM[l.m]}${l.w ? ' — ' + E(l.w) : ''}${l.ref ? ' #' + E(l.ref) : ''}</span><span>${money(l.a)} ${l.lock ? '' : `<button class="r s" data-a=py.rm data-id=${i}>×</button>`}</span></div>`).join('') || '<span class=mut>لم تُضف دفعات بعد</span>'}</div>
  <div class=tabs>${[['cash', 'نقدي'], ['card', 'فيزا/كارت'], ['wallet', 'محفظة'], ['credit', 'آجل'], ...(DB.s.lyOn ? [['pts', 'نقاط']] : [])].map(([k, l]) => `<button class="${m == k ? 'o' : 'g'}" data-a=py.m data-id=${k}>${l}</button>`).join('')}</div>
  ${m == 'pts' ? `<button class=w data-a=py.pts>استبدال نقاط (${cu ? cu.pts || 0 : 0} نقطة = ${money(cu ? Math.floor((cu.pts || 0) / DB.s.lyPts) * DB.s.lyVal : 0)})</button>` : `
  <div class=fm><div class=row><label>المبلغ<input id=pya type=number step=any value="${rem || ''}" inputmode=decimal></label>${m == 'wallet' ? `<label>المحفظة<select id=pyw>${WALLETS.map(w => `<option>${w}</option>`).join('')}</select></label>` : m == 'card' ? '<label>رقم العملية / آخر 4 أرقام<input id=pyr></label>' : '<span></span>'}</div>${m == 'wallet' ? '<label>رقم العملية<input id=pyr></label>' : ''}</div>
  <div class=bar>${m == 'cash' ? [['المبلغ بالضبط', 0], ['50', 50], ['100', 100], ['200', 200], ['500', 500]].map(([l, v]) => `<button class=g data-a=py.quick data-id=${v}>${l}</button>`).join('') : ''}<button class=o data-a=py.add>＋ إضافة دفعة</button></div>
  <div class=keypad>${[7, 8, 9, 4, 5, 6, 1, 2, 3, '.', 0, '⌫'].map(k => `<button data-a=py.key data-id="${k}">${k}</button>`).join('')}</div>`}
  <div class=bar><label class=kpi>تقسيم بالتساوي على <input type=number value="${PY.n}" min=2 style="width:60px" data-i=pyn></label><button class="g s" data-a=py.eq>احسب حصة الفرد</button></div>
  <div class=bar style="margin-top:10px"><button class=o data-a=py.fin data-id=print ${rem ? 'disabled' : ''}>دفع وطباعة</button><button data-a=py.fin data-id=noprint ${rem ? 'disabled' : ''}>دفع بدون طباعة</button><button class=w data-a=py.fin data-id=wa ${rem ? 'disabled' : ''}>دفع + واتساب</button><button class=g data-a=py.close>إغلاق</button></div>`;
}
A['py.close'] = () => { PY = null; cm() };
I.ptip = el => { PY.tip = Math.max(0, +el.value || 0); const a = $('#pyb'); const keep = el.selectionStart; payRender(); const n = $('[data-i=ptip]'); if (n) { n.focus(); n.setSelectionRange(keep, keep) } };
I.pyn = el => { PY.n = Math.max(2, +el.value || 2) };
A['py.m'] = el => { PY.m = el.dataset.id; payRender() };
A['py.key'] = el => { const i = $('#pya'); if (!i) return; const k = el.dataset.id; i.value = k == '⌫' ? String(i.value).slice(0, -1) : (k == '.' && i.value.includes('.') ? i.value : i.value + k) };
A['py.eq'] = () => { const a = $('#pya'); const share = Math.ceil(R2(pyNeed() / PY.n) * 100) / 100; if (a) a.value = Math.min(share, pyRem() || share); toast('حصة الفرد: ' + money(share)) };
A['py.cust'] = () => { // simple inline customer pick
  const o = PY.o; modal({ t: 'العميل', b: `<input id=cq data-i=cq2 placeholder="بحث" style="width:100%"><div id=cl style="margin-top:8px"></div>`, btns: [{ t: 'عميل جديد', c: 'o', f: () => { newCust(c => { PY.cu = c.id; if (!o.cu) setCust(o, c.id); payModal2() }); return false } }, ...(PY.cu ? [{ t: 'إزالة', c: 'r', f: () => { PY.cu = null; payModal2(); return false } }] : [])], onOpen: () => I.cq2($('#cq')) });
};
const payModal2 = () => { const keep = PY; modal({ t: 'الدفع — طلب ' + (keep.o.no || '(جزء منفصل)'), b: '<div id=pyb></div>', btns: [], w: 1, onOpen: payRender }) };
I.cq2 = el => { const q = (el || $('#cq')).value.trim(); $('#cl').innerHTML = act(DB.custs).filter(c => !q || c.name.includes(q) || (c.phone || '').includes(q)).slice(0, 30).map(c => `<button class=g style="width:100%;text-align:right" data-a=py.setc data-id=${c.id}>${E(c.name)} <small>${E(c.phone)}</small> ${c.bal ? tag('آجل ' + money(c.bal), 'r') : ''}</button>`).join('') || '<div class=empty>لا نتائج</div>' };
A['py.setc'] = el => { PY.cu = el.dataset.id; if (!PY.o.cu) setCust(PY.o, PY.cu); payModal2() };
A['py.rm'] = el => { PY.lines.splice(+el.dataset.id, 1); payRender() };
A['py.quick'] = el => { const v = +el.dataset.id, a = v || pyRem(); if (!(a > 0)) return; PY.lines.push({ m: 'cash', a: R2(a) }); payRender() };
function addLine(m, a, extra = {}) {
  a = R2(a); if (!(a > 0)) return toast('اكتب مبلغ', 'e');
  if (m != 'cash') { if (a > pyRem() + 0.001) a = pyRem(); if (!(a > 0)) return toast('المبلغ مدفوع بالكامل', 'w') }
  if (m == 'credit') {
    if (!PY.cu) return toast('اختر العميل للآجل', 'e'); const c = custOf(PY.cu);
    if (c.lim > 0 && (c.bal || 0) + a + sum(PY.lines.filter(l => l.m == 'credit'), 'a') > c.lim) return guard('disc', `تجاوز حد الائتمان للعميل ${c.name} (${money(c.lim)})`, () => { PY.lines.push({ m, a, ...extra }); payRender() });
  }
  PY.lines.push({ m, a, ...extra }); payRender();
}
A['py.add'] = () => { const m = PY.m || 'cash', a = +$('#pya').value; addLine(m, a, { w: m == 'wallet' ? $('#pyw')?.value : '', ref: $('#pyr')?.value || '' }) };
A['py.pts'] = () => {
  const c = PY.cu && custOf(PY.cu); if (!c) return toast('اختر العميل', 'e'); const { lyPts, lyVal } = DB.s;
  const blocks = Math.min(Math.floor((c.pts || 0) / lyPts), Math.ceil(pyRem() / lyVal)); if (blocks < 1) return toast('النقاط غير كافية', 'w');
  const a = Math.min(blocks * lyVal, pyRem()); PY.lines.push({ m: 'pts', a: R2(a), used: Math.ceil(a / lyVal) * lyPts }); payRender();
};
A['py.fin'] = el => finishPay(el.dataset.id);
function finishPay(mode) {
  const { o, ctx } = PY; if (pyRem() > 0.001) return toast('المبلغ ناقص', 'e');
  const need = pyNeed(), cu = PY.cu ? custOf(PY.cu) : null, lines = PY.lines;
  if (lines.some(l => l.m == 'credit') && !cu) return toast('اختر العميل للآجل', 'e');
  if (!DB.cur && !openShiftOrAsk()) return;
  const t = calc(o), others = R2(sum(lines.filter(l => l.m != 'cash'), 'a')), cashT = sum(lines.filter(l => l.m == 'cash'), 'a'), cashApplied = R2(Math.max(0, need - others));
  const pays = []; ['card', 'wallet'].forEach(m => lines.filter(l => l.m == m).forEach(l => pays.push({ m, a: l.a, w: l.w, ref: l.ref })));
  lines.filter(l => ['credit', 'pts', 'pre'].includes(l.m)).forEach(l => pays.push({ m: l.m, a: l.a, used: l.used }));
  if (cashApplied > 0) pays.push({ m: 'cash', a: cashApplied });
  const isSplit = !!ctx.split; if (isSplit) { o.no = nextNo(); DB.orders.push(o) }
  Object.assign(o, { t, tip: R2(PY.tip || 0), chg: R2(Math.max(0, cashT - cashApplied)), pays, st: 'paid', paidAt: Date.now(), shift: DB.cur.id, cu: cu?.id || o.cu || null, paidBy: S.user.name });
  if (isSplit) { removeLines(ctx.split.src, ctx.split.take); o.splitFrom = ctx.split.src.id }
  // customer ledger / loyalty
  if (cu) {
    pays.filter(p => p.m == 'credit').forEach(p => cAdd(cu.id, 'debt', p.a, 'فاتورة #' + o.no, { oid: o.id }));
    const used = sum(pays.filter(p => p.m == 'pts'), 'used'); if (used) { cu.pts = (cu.pts || 0) - used; DB.cmov.push({ id: uid(), cu: cu.id, t: Date.now(), type: 'pts', amt: 0, pts: -used, note: 'استبدال #' + o.no, shift: DB.cur.id, by: S.user.name, bal: cu.bal }) }
    o.ptsE = ptsEarned(t.total - sum(pays.filter(p => p.m == 'pts'), 'a')); if (o.ptsE) { cu.pts = (cu.pts || 0) + o.ptsE; DB.cmov.push({ id: uid(), cu: cu.id, t: Date.now(), type: 'pts', amt: 0, pts: o.ptsE, note: 'مكافأة #' + o.no, shift: DB.cur.id, by: S.user.name, bal: cu.bal }) }
  }
  stockApply(o, -1, 'فاتورة #' + o.no);
  const sess = o.sid && DB.sess.find(s => s.id == o.sid); if (sess) psComplete(sess, o);
  const pre = pays.find(p => p.m == 'pre'); if (sess && sess.prepaid > (pre?.a || 0)) DB.tmov.push({ id: uid(), t: Date.now(), amt: -R2(sess.prepaid - (pre?.a || 0)), note: 'رد باقي عربون جلسة', shift: DB.cur.id, by: S.user.name, kind: 'pre' });
  log('sale', `#${o.no} ${money(t.total)}`); save();
  if (mode == 'print' || (mode == 'wa' && false)) printDoc(rcpt(o), 'receipt');
  if (pays.some(p => p.m == 'cash') && DB.s.drawerOn && API.desktop) API.drawer(prn('receipt')?.dev);
  if (mode == 'wa') { const ph = cu?.phone || o.dl?.phone; const msg = `${DB.s.shop}\nفاتورة #${o.no}\nالإجمالي: ${f2(t.total)} ${cur()}\n${o.items.filter(i => !i.void).map(i => `${i.name} ×${i.qty}`).join('\n')}\n${DB.s.footer}`; if (ph) window.open(waLink(ph, msg)); else toast('مفيش رقم تليفون للعميل', 'w') }
  const ty = o.type, pp = P(); PY = null; cm(); pp.oid = null; if (!isSplit) { pp.sid = null; if (ty != 'dine') pp.tid = null }
  toast('تم الدفع ✔ — ' + money(t.total), 's');
  if (isSplit) return view(); go(ty == 'ps' ? 'ps' : ty == 'dine' ? 'tables' : 'pos');
}

// ====================== POS page ======================
const pgrid = () => { const p = P(), q = (p.q || '').trim(); return act(DB.prods).filter(x => x.active !== 0 && (q ? (x.name.includes(q) || x.bc == q) : x.cat == p.cat)).map(x => { const ok = inStock(x), lv = stockLevel(x); return `<button class="pb ${ok ? '' : 'out'}" data-a="pos.add" data-id="${x.id}" data-lp="pos.item" data-rc="pos.item" ${ok ? '' : 'data-x=1'}><span class=e>${E(x.ico || '🍽')}</span><span>${E(x.name)}</span><span class=p>${x.sizes?.length ? 'من ' + Math.min(x.price, ...x.sizes.map(z => z.p)) : x.price}</span>${!ok ? '<span class=bd>نفد</span>' : lv < 5 && lv != Infinity ? `<span class=bd style="background:var(--o)">${lv}</span>` : ''}</button>` }).join('') || '<div class=empty>لا أصناف</div>' };
I.psearch = el => { P().q = el.value; $('#pgr').innerHTML = pgrid() };
PG.pos = q => {
  if (q.size) enterPos(q); const p = P(), o = curOrd(), t = o ? calc(o) : { sub: 0, d: 0, svc: 0, vat: 0, ent: 0, fee: 0, rnd: 0, total: 0 };
  if (!p.cat || !DB.cats.some(c => c.id == p.cat)) p.cat = act(DB.cats)[0]?.id;
  const sess = p.sid && DB.sess.find(s => s.id == p.sid), cu = o?.cu && custOf(o.cu);
  AF.push(() => { const sq = $('#sq'); if (sq) sq.onkeydown = e => { if (e.key == 'Enter') { const v = sq.value.trim(); if (!v) return; const x = act(DB.prods).find(x => x.bc && x.bc == v) || (act(DB.prods).filter(x => x.name == v)[0]); if (x) { sq.value = ''; p.q = ''; addItem(x.id); } else { const m = act(DB.prods).filter(x => x.name.includes(v)); if (m.length == 1) { sq.value = ''; p.q = ''; addItem(m[0].id) } else toast('لا يوجد صنف بهذا الباركود', 'w') } } } });
  const lines = (o?.items || []).map(i => `<div class="ln ${i.void ? 'void' : ''} ${i.gift ? 'gift' : ''}"><div class=nm data-a="pos.line" data-id="${i.id}" style="cursor:pointer">${E(i.name)}${i.sz ? ' (' + E(i.sz) + ')' : ''}${i.sent ? ' ✓' : ''}${i.gift ? ' 🎁' : ''}<small>${(i.ad || []).map(a => '+' + E(a.n)).join(' ')} ${i.note ? '» ' + E(i.note) : ''} ${i.void ? '— ملغي: ' + E(i.vwhy || '') : ''}</small></div>${i.void ? '' : `<span class=q><button data-a=pos.q data-d=-1 data-id=${i.id}>−</button><b>${i.qty}</b><button data-a=pos.q data-d=1 data-id=${i.id}>+</button></span><span class="pr n" style="min-width:56px;text-align:left">${f2(lineAmt(i))}</span>${i.time ? '' : `<button class="g s" data-a=pos.gift data-id=${i.id} title="هدية">🎁</button>`}<button class="r s" data-a=pos.del data-id=${i.id}>✕</button>`}</div>`).join('') || '<div class=empty>السلة فاضية<br><small>اضغط على صنف لإضافته — اضغط مطولاً لخيارات الحجم والإضافات</small></div>';
  return `<div class=pos><div>
  <div class=chips>${Object.entries(TY).map(([k, l]) => `<button class="${p.type == k ? 'o' : 'g'}" data-a=pos.type data-t=${k}>${l}</button>`).join('')}${p.type == 'dine' ? `<button class=w data-a=pos.tablebtn>${p.tid ? '🪑 ' + E(tn(p.tid)) : 'اختر طاولة'}</button>` : ''}${p.type == 'ps' && sess ? `<button class=w data-a=pos.type data-t=ps>🎮 ${E(devOf(sess.dev)?.name || '')}</button>` : ''}${p.type == 'delivery' ? `<button class=w data-a=pos.dl>🛵 بيانات التوصيل</button>` : ''}
  <input id=sq data-i=psearch placeholder="🔍 بحث / باركود (F3)" value="${E(p.q)}" style="min-width:200px"></div>
  <div class=chips>${act(DB.cats).filter(c => c.active !== 0).sort((a, b) => (a.ord || 0) - (b.ord || 0)).map(c => `<button class="${p.cat == c.id && !p.q ? 'sel' : 'g'}" style="${c.color ? 'border-bottom:3px solid ' + c.color : ''}" data-a=pos.cat data-id=${c.id}>${E(c.ico || '')} ${E(c.name)}</button>`).join('')}</div>
  <div class=pgrid id=pgr>${pgrid()}</div></div>
  <div class=cart><div class=bar style="margin:0"><b>${o ? 'طلب #' + o.no : 'طلب جديد'}</b><small>${TY[p.type]}${p.tid ? ' — ' + E(tn(p.tid)) : ''}</small><span class=sp></span>${cu ? `<span class="tag b">${E(cu.name)}</span>` : ''}</div>
  <div class=lines>${lines}</div>
  <div class=tot><div><span>المجموع</span><span>${f2(t.sub)}</span></div>${t.d ? `<div><span>خصم</span><span>-${f2(t.d)}</span></div>` : ''}${t.svc ? `<div><span>خدمة ${DB.s.svc}%</span><span>${f2(t.svc)}</span></div>` : ''}${t.ent ? `<div><span>ضريبة ملاهي</span><span>${f2(t.ent)}</span></div>` : ''}${t.vat ? `<div><span>ضريبة ${DB.s.vat}%</span><span>${f2(t.vat)}</span></div>` : ''}${t.fee ? `<div><span>توصيل</span><span>${f2(t.fee)}</span></div>` : ''}${t.rnd ? `<div><span>تقريب</span><span>${f2(t.rnd)}</span></div>` : ''}<div class=gt><span>الإجمالي</span><span>${money(t.total)}</span></div></div>
  <div class=acts><button class="o pay" data-a=pos.pay>💰 دفع (F2)</button><button data-a=pos.send>🍳 للمطبخ (F5)</button><button class=w data-a=pos.hold>⏸ تعليق (F4)</button>
  <button class=g data-a=pos.held>📂 المعلق</button><button class=g data-a=pos.disc>٪ خصم (F8)</button><button class=g data-a=pos.cust>👤 عميل (F9)</button><button class=g data-a=pos.split>✂ تقسيم</button>
  <button class=g data-a=pos.move>↔ نقل طاولة</button><button class=g data-a=pos.merge>⊕ دمج</button><button class=g data-a=pos.moveItems>⇄ نقل أصناف</button><button class=g data-a=pos.note>📝 ملاحظة</button><button class=g data-a=pos.pre>🧾 مبدئية</button>
  <button class=g data-a=pos.reprint>🖨 آخر فاتورة</button><button class=g data-a=pos.refunds>↩ مرتجع</button><button class="r" data-a=pos.cancel style="grid-column:span 2">إلغاء الطلب</button></div></div></div>`;
};
A['pos.cat'] = el => { const p = P(); p.cat = el.dataset.id; p.q = ''; view() };
A['pos.pay'] = () => { const o = curOrd(); if (!o) return toast('الطلب فاضي', 'w'); payModal(o) };
A['pos.refunds'] = () => refundPick();

// ====================== Refund (partial, single record, no double count) ======================
function refundPick() {
  modal({ t: 'مرتجع — اختر الفاتورة', b: `<input id=rq data-i=rq placeholder="رقم الفاتورة" type=number style="width:100%"><div id=rl style="margin-top:8px"></div>`, onOpen: () => I.rq($('#rq')) });
}
I.rq = el => { const q = (el.value || '').trim(); $('#rl').innerHTML = DB.orders.filter(o => o.st == 'paid' && (!q || String(o.no) == q)).sort((a, b) => b.paidAt - a.paidAt).slice(0, 12).map(o => `<button class=g style="width:100%;text-align:right" data-a=rf.open data-id=${o.id}>#${o.no} — ${fDT(o.paidAt)} — ${money(T(o).total)} ${o.rf ? tag('مرتجع ' + money(o.rf), 'w') : ''}</button>`).join('') || '<div class=empty>لا نتائج</div>' };
A['rf.open'] = el => refundModal(el.dataset.id);
function refundModal(oid) {
  const o = ord(oid); if (!o) return; const t = T(o), k = t.sub > 0 ? (t.total - t.fee) / t.sub : 0;
  const L = o.items.filter(i => !i.void && !i.gift);
  modal({
    t: 'مرتجع فاتورة #' + o.no, w: 1, b: `<table><tr><th>الصنف<th>المباع<th>تم إرجاعه<th>كمية المرتجع<th class=n>القيمة</tr>${L.map(i => `<tr><td>${E(i.name)}<td>${i.qty}<td>${i.rq || 0}<td><input type=number min=0 max=${i.qty - (i.rq || 0)} value=0 data-rf="${i.id}" data-i=rfc style="width:70px"><td class=n id="rfa-${i.id}">0.00`).join('')}</table>
    <div class=fm><div class=row><label>طريقة رد المبلغ<select name=m><option value=cash>نقدي من الدرج</option><option value=card>رد على الفيزا</option><option value=wallet>رد على المحفظة</option>${o.cu ? '<option value=credit>خصم من آجل العميل</option>' : ''}</select></label><label>السبب (إجباري)<input name=why></label></div></div>
    <div class=bar><b>إجمالي المرتجع:</b><span class=big id=rft>0.00</span></div>`,
    btns: [{
      t: 'تأكيد المرتجع', c: 'r', f: m => {
        const v = rd(m), take = $$('[data-rf]', m).map(e => ({ i: o.items.find(i => i.id == e.dataset.rf), q: Math.min(+e.value || 0, 1e9) })).filter(x => x.q > 0);
        if (!take.length) { toast('اختر أصناف للمرتجع', 'e'); return false } if (!v.why.trim()) { toast('اكتب السبب', 'e'); return false }
        for (const x of take) if (x.q > x.i.qty - (x.i.rq || 0)) { toast('كمية أكبر من المتاح', 'e'); return false }
        if (v.m == 'cash' && !DB.cur) { toast('افتح وردية لتسجيل رد النقدية', 'e'); return false }
        const rows = take.map(x => ({ iid: x.i.id, name: x.i.name, pid: x.i.pid, time: !!x.i.time, qty: x.q, amt: R2(x.i.price * x.q * k) })), amt = R2(sum(rows, 'amt'));
        const full = o.items.filter(i => !i.void && !i.gift).every(i => (i.rq || 0) + (take.find(x => x.i === i)?.q || 0) >= i.qty), fee = full && !o.rfFee ? t.fee : 0, total = R2(amt + fee);
        guard('refund', `مرتجع ${money(total)} من فاتورة #${o.no}`, who => {
          take.forEach(x => { x.i.rq = (x.i.rq || 0) + x.q });
          const rec = { id: uid(), oid: o.id, onum: o.no, t: Date.now(), uid: S.user.id, u: S.user.name, by: who, shift: DB.cur?.id || null, items: rows, amt: total, m: v.m, why: v.why, cu: o.cu || null };
          DB.refunds.push(rec); o.rf = R2((o.rf || 0) + total); if (fee) o.rfFee = 1;
          // restock via recipes / tracked stock
          take.forEach(x => { if (x.i.time) return; const p = prodOf(x.i.pid); if (!p) return; if (p.rec?.length) p.rec.forEach(([mid, r]) => { const mt = matOf(mid); if (mt) { mt.qty = R2(mt.qty + r * x.q); smvPush('m', mid, r * x.q, 'refund', 'مرتجع #' + o.no) } }); else if (p.track) { p.stock = R2(p.stock + x.q); smvPush('p', p.id, x.q, 'refund', 'مرتجع #' + o.no) } });
          if (v.m == 'credit' && o.cu) cAdd(o.cu, 'ref', -total, 'مرتجع #' + o.no, { oid: o.id });
          const c = o.cu && custOf(o.cu); if (c && o.ptsE && t.total > 0) { const back = Math.min(c.pts || 0, Math.floor(o.ptsE * total / t.total)); if (back) { c.pts -= back; DB.cmov.push({ id: uid(), cu: c.id, t: Date.now(), type: 'pts', amt: 0, pts: -back, note: 'عكس نقاط مرتجع #' + o.no, shift: DB.cur?.id, by: S.user.name, bal: c.bal }) } }
          log('refund', `#${o.no} ${money(total)} — ${v.why}`, who); toast('تم المرتجع ' + money(total), 's');
          if (confirm_print) printDoc(`${hdrDoc()}<h3>إيصال مرتجع</h3><div class=s>فاتورة #${o.no} — ${fDT(Date.now())}</div><hr>${rows.map(r => `<div class=row><span>${E(r.name)} ×${r.qty}</span><span>${f2(r.amt)}</span></div>`).join('')}${fee ? `<div class=row><span>رسوم التوصيل</span><span>${f2(fee)}</span></div>` : ''}<hr><div class="row big"><span>المرتجع</span><span>${f2(total)}</span></div><div class=s>${E(v.why)}</div>`, 'receipt');
          view();
        }); return true;
      }
    }],
    onOpen: m => { const upd = () => { let tot = 0; $$('[data-rf]', m).forEach(e => { const i = o.items.find(i => i.id == e.dataset.rf), a = R2(i.price * (+e.value || 0) * k); tot += a; $('#rfa-' + i.id, m).textContent = f2(a) }); $('#rft', m).textContent = money(tot) }; m.addEventListener('input', e => { if (e.target.dataset.rf) upd() }) }
  });
}
const confirm_print = true;
A['ord.refund'] = el => refundModal(el.dataset.id);

// ====================== Tables ======================
const rsvActive = r => r.st == 'on' && Date.now() < r.at + 2 * 3600e3;
function tableState(t) {
  const o = DB.orders.find(o => (o.st == 'open' || o.st == 'held') && o.tid == t.id && (o.items.length || o.st == 'held'));
  if (o) return { k: o.hb ? 'bill' : 'busy', o };
  const r = DB.res.find(r => r.tid == t.id && rsvActive(r)); if (r) return { k: 'rsv', r };
  return { k: 'free' };
}
PG.tables = () => {
  const secs = act(DB.secs), sec = S.tsec ||= 'all', flt = S.tflt ||= 'all';
  const L = act(DB.tables).filter(t => (sec == 'all' || t.sec == sec)).map(t => ({ t, st: tableState(t) })).filter(x => flt == 'all' || x.st.k == flt || (flt == 'busy' && x.st.k == 'bill'));
  return `<div class=bar><h2>الطاولات</h2><button data-a=tb.add>+ طاولة</button><button class=g data-a=tb.sec>+ قسم</button><button class=g data-a=tb.secdel>حذف قسم</button><button class=g data-a=tb.res>📅 حجز</button><button class=g data-a=tb.rlist>الحجوزات</button><button class=g data-a="go" data-h="pos?type=take">تيك أواي</button></div>
  <div class=tabs>${[['all', 'كل الأقسام'], ...secs.map(s => [s.id, s.name])].map(([k, l]) => `<button class="${sec == k ? 'o' : 'g'}" data-a=tb.sect data-id=${k}>${E(l)}</button>`).join('')}<span style="width:20px"></span>${[['all', 'الكل'], ['free', 'فارغة'], ['busy', 'مشغولة'], ['rsv', 'محجوزة']].map(([k, l]) => `<button class="${flt == k ? 'o' : 'g'} s" data-a=tb.flt data-id=${k}>${l}</button>`).join('')}</div>
  <div class=grid>${L.map(({ t, st }) => `<div class="card clk ${{ busy: 'busy pulse', bill: 'bill', rsv: 'rsv', free: 'on' }[st.k]}" data-a=tb.open data-id=${t.id}><div class=bar style="margin:0"><b>${E(t.name)}</b><span class=sp></span><button class="g s" data-a=tb.edit data-id=${t.id} data-stop=1>⚙</button></div><small>${t.seats || ''} مقعد</small>${st.o ? `<div class=big>${money(calc(st.o).total)}</div><small>${st.o.st == 'held' ? 'معلّق' : st.k == 'bill' ? 'الفاتورة اتطبعت' : 'مشغولة'} — منذ ${durTxt((Date.now() - st.o.at) / 6e4)}</small>` : st.r ? `<div class=big style="font-size:1.1rem">محجوزة</div><small>${E(st.r.name)} — ${fT(st.r.at)}</small>` : '<div class=big style="font-size:1.1rem;color:var(--g)">فاضية</div>'}</div>`).join('') || '<div class=empty>لا طاولات</div>'}</div>`;
};
A.go = el => go(el.dataset.h);
A['tb.sect'] = el => { S.tsec = el.dataset.id; view() }; A['tb.flt'] = el => { S.tflt = el.dataset.id; view() };
A['tb.open'] = (el, e) => {
  if (e.target.closest('[data-stop]')) return; const t = DB.tables.find(x => x.id == el.dataset.id), st = tableState(t);
  if (st.k == 'rsv') return modal({ t: 'طاولة محجوزة', b: `<p>${E(st.r.name)} — ${E(st.r.phone)} — ${fT(st.r.at)}</p>`, btns: [{ t: 'بدء طلب', c: 'o', f: () => { st.r.st = 'done'; go('pos?table=' + t.id); return false } }, { t: 'إلغاء الحجز', c: 'r', f: () => { st.r.st = 'cancel' } }] });
  go('pos?table=' + t.id);
};
A['tb.add'] = () => ask('إضافة طاولة', [['name', 'الاسم'], ['seats', 'عدد المقاعد', 'number'], ['sec', 'القسم', 'sel', [['', 'بدون'], ...act(DB.secs).map(s => [s.id, s.name])]]], { seats: 4 }, v => { if (!v.name.trim()) { toast('الاسم مطلوب', 'e'); return false } DB.tables.push({ id: uid(), ...v }) });
A['tb.edit'] = el => {
  const t = DB.tables.find(x => x.id == el.dataset.id);
  modal({ t: 'تعديل الطاولة', b: form([['name', 'الاسم'], ['seats', 'المقاعد', 'number'], ['sec', 'القسم', 'sel', [['', 'بدون'], ...act(DB.secs).map(s => [s.id, s.name])]]], t), btns: [{ t: 'حفظ', f: m => Object.assign(t, rd(m)) }, { t: 'حذف', c: 'r', f: () => { if (tableState(t).k != 'free') { toast('الطاولة عليها طلب', 'e'); return false } guard('delete', 'حذف طاولة', () => { t.del = 1; view() }) } }] });
};
A['tb.sec'] = () => ask('قسم جديد', [['name', 'اسم القسم']], {}, v => { if (v.name.trim()) DB.secs.push({ id: uid(), name: v.name }) });
A['tb.secdel'] = () => ask('حذف قسم', [['id', 'القسم', 'sel', act(DB.secs).map(s => [s.id, s.name])]], {}, v => { DB.tables.forEach(t => { if (t.sec == v.id) t.sec = '' }); DB.secs.find(s => s.id == v.id).del = 1; S.tsec = 'all' }, { ok: 'حذف' });
A['tb.res'] = () => ask('حجز طاولة', [['tid', 'الطاولة', 'sel', act(DB.tables).map(t => [t.id, t.name])], ['name', 'الاسم'], ['phone', 'التليفون', 'tel'], ['time', 'الموعد', 'time']], { time: new Date(Date.now() + 36e5).toTimeString().slice(0, 5) }, v => { if (!v.name) { toast('الاسم مطلوب', 'e'); return false } const [h, m] = v.time.split(':'); const d = new Date(); d.setHours(+h, +m, 0, 0); DB.res.push({ id: uid(), tid: v.tid, name: v.name, phone: v.phone, at: d.getTime(), st: 'on' }); toast('تم الحجز') });
A['tb.rlist'] = () => modal({ t: 'الحجوزات', b: tbl([['الطاولة', r => E(tn(r.tid))], ['الاسم', r => E(r.name)], ['الموعد', r => fT(r.at)], ['', r => btn('tb.rcancel', r.id, 'إلغاء', 'r')]], DB.res.filter(rsvActive), { empty: 'لا حجوزات' }) });
A['tb.rcancel'] = el => { DB.res.find(r => r.id == el.dataset.id).st = 'cancel'; cm(); view() };

// ====================== KDS ======================
const kdsTix = () => DB.orders.filter(o => o.st == 'open').map(o => ({ o, it: o.items.filter(i => i.sent && i.st != 'served' && (S.stn == 'all' || !S.stn || i.stn == S.stn)) })).filter(x => x.it.length).sort((a, b) => Math.min(...a.it.map(i => i.at)) - Math.min(...b.it.map(i => i.at)));
PG.kds = () => {
  const ts = kdsTix(); S.kn = ts.length;
  return `<div class=bar><h2>المطبخ</h2>${[['all', 'الكل'], ['kit', 'مطبخ'], ['bar', 'بار'], ['shisha', 'شيشة']].map(([k, l]) => `<button class="${(S.stn || 'all') == k ? 'o' : 'g'}" data-a=kds.stn data-id=${k}>${l}</button>`).join('')}</div>
  <div class="grid w">${ts.map(({ o, it }) => { const mins = Math.floor((Date.now() - Math.min(...it.map(i => i.at))) / 6e4); return `<div class="card ${mins > 20 ? 'busy' : mins > 10 ? 'amb' : ''}"><div class=bar style="margin:0"><b style="font-size:1.2rem">#${o.no}</b><span>${o.type == 'dine' ? E(tn(o.tid)) : TY[o.type]}</span><span class=sp></span><span class="tag ${mins > 20 ? 'r' : mins > 10 ? 'w' : 'g'}">${mins}د</span></div>${o.note ? `<div class="tag w" style="margin:4px 0">${E(o.note)}</div>` : ''}<hr style="border-color:var(--b)">${it.map(i => `<div class=ln style="${i.void ? 'opacity:.7' : ''}"><span class=nm style="${i.void ? 'text-decoration:line-through;color:var(--r)' : ''};cursor:pointer" data-a=kds.item data-oid=${o.id} data-id=${i.id}><b>${i.qty}×</b> ${E(i.name)}${i.sz ? ' (' + E(i.sz) + ')' : ''}${(i.ad || []).length ? '<small>+ ' + i.ad.map(a => E(a.n)).join('، ') + '</small>' : ''}${i.note ? `<small>» ${E(i.note)}</small>` : ''}${i.void ? '<small>ملغي</small>' : ''}</span>${tag({ new: 'جديد', prep: 'تحضير', ready: 'جاهز' }[i.st] || '', { new: 'b', prep: 'w', ready: 'g' }[i.st])}</div>`).join('')}<div class=bar style="margin-top:8px"><button class=s data-a=kds.set data-id=${o.id} data-s=prep>بدأ التحضير</button><button class="o s" data-a=kds.set data-id=${o.id} data-s=ready>جاهز</button><button class="g s" data-a=kds.set data-id=${o.id} data-s=served>تم التسليم</button><button class="w s" data-a=kds.print data-id=${o.id}>طباعة</button></div></div>` }).join('') || '<div class=empty>لا توجد طلبات حالياً ✨</div>'}</div>`;
};
A['kds.stn'] = el => { S.stn = el.dataset.id; view() };
const kdsItems = (o) => o.items.filter(i => i.sent && i.st != 'served' && (S.stn == 'all' || !S.stn || i.stn == S.stn));
A['kds.set'] = el => { const o = ord(el.dataset.id); kdsItems(o).forEach(i => { i.st = el.dataset.s }); view() };
A['kds.item'] = el => { const o = ord(el.dataset.oid), i = o.items.find(x => x.id == el.dataset.id); const n = { new: 'prep', prep: 'ready', ready: 'served' }; i.st = n[i.st] || 'served'; view() };
A['kds.print'] = el => { const o = ord(el.dataset.id); printDoc(ticket(o, kdsItems(o)), 'kit', { dialog: 0 }) };
