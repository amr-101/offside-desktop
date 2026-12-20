'use strict';
// ====================== Generic CRUD ======================
const sel = (a, f = x => x.name) => a.map(x => [x.id, f(x)]);
const CR = {
  pkgs: { t: 'الباقات', perm: 'ps', fields: () => [['name', 'اسم الباقة'], ['min', 'المدة (دقايق)', 'number'], ['price', 'السعر', 'number'], ['dtype', 'نوع الجهاز', 'sel', [['', 'الكل'], ['PS4', 'PS4'], ['PS5', 'PS5'], ['PC', 'PC'], ['بلياردو', 'بلياردو']]]], cols: [['الباقة', x => E(x.name)], ['المدة', x => durTxt(x.min), 'n'], ['السعر', x => money(x.price), 'n'], ['الجهاز', x => x.dtype || 'الكل']], valid: v => v.name.trim() && v.min > 0 && v.price >= 0 ? '' : 'الاسم والمدة والسعر مطلوبين' },
  devs: { t: 'الأجهزة', perm: 'ps', fields: () => [['name', 'الاسم'], ['type', 'النوع', 'sel', ['PS4', 'PS5', 'PC', 'بلياردو', 'غرفة', 'أخرى'].map(x => [x, x])], ['room', 'الغرفة', 'sel', [['', 'بدون غرفة'], ...sel(act(DB.rooms))]], ['rate', 'سعر الساعة (فردي)', 'number'], ['rateM', 'سعر الساعة (زوجي+)', 'number'], ['min', 'أقل حساب (مبلغ)', 'number']], cols: [['الجهاز', x => E(x.name)], ['النوع', x => E(x.type || '')], ['الغرفة', x => E(DB.rooms.find(r => r.id == x.room)?.name || '—')], ['فردي/س', x => x.rate, 'n'], ['زوجي/س', x => x.rateM, 'n'], ['أقل حساب', x => x.min || 0, 'n']], valid: v => v.name.trim() && v.rate >= 0 && v.rateM >= 0 ? '' : 'الاسم والأسعار مطلوبة', canDel: x => DB.sess.some(s => s.dev == x.id) ? 'الجهاز عليه جلسة شغالة' : '' },
  rooms: { t: 'الغرف', perm: 'ps', fields: () => [['name', 'اسم الغرفة'], ['fee', 'رسوم الغرفة/ساعة (اختياري)', 'number']], cols: [['الغرفة', x => E(x.name)], ['الأجهزة', x => act(DB.devs).filter(d => d.room == x.id).map(d => E(d.name)).join('، ') || '—'], ['رسوم/ساعة', x => x.fee || 0, 'n']], valid: v => v.name.trim() ? '' : 'الاسم مطلوب', canDel: x => act(DB.devs).some(d => d.room == x.id) ? 'الغرفة فيها أجهزة، انقلهم الأول' : '' },
  cats: { t: 'الأقسام', perm: 'menu', fields: () => [['name', 'الاسم'], ['ico', 'إيموجي'], ['color', 'اللون', 'color'], ['stn', 'المحطة', 'sel', [['kit', 'مطبخ'], ['bar', 'بار'], ['shisha', 'شيشة'], ['none', 'بدون']]], ['ord', 'الترتيب', 'number'], ['active', 'نشط', 'chk']], cols: [['القسم', x => `<span style="border-bottom:3px solid ${E(x.color || '#888')}">${E(x.ico || '')} ${E(x.name)}</span>`], ['المحطة', x => ({ kit: 'مطبخ', bar: 'بار', shisha: 'شيشة', none: '—' })[x.stn]], ['الترتيب', x => x.ord || 0, 'n'], ['الحالة', x => x.active === 0 ? tag('موقوف', 'r') : tag('نشط', 'g')]], valid: v => v.name.trim() ? '' : 'الاسم مطلوب', canDel: x => act(DB.prods).some(p => p.cat == x.id) ? 'القسم فيه أصناف' : '', norm: v => ({ ...v, active: v.active ? 1 : 0 }), defs: { color: '#7c3aed', stn: 'kit', active: 1, ord: 9 } },
  mats: { t: 'الخامات', perm: 'inv', fields: () => [['name', 'الخامة'], ['unit', 'الوحدة', 'sel', ['كجم', 'جم', 'لتر', 'مل', 'قطعة', 'علبة', 'كيس'].map(x => [x, x])], ['qty', 'الكمية الحالية', 'number'], ['min', 'حد الطلب', 'number'], ['cost', 'تكلفة الوحدة', 'number'], ['sup', 'المورد', 'sel', [['', '—'], ...sel(act(DB.sups))]]], valid: v => v.name.trim() ? '' : 'الاسم مطلوب', canDel: x => act(DB.prods).some(p => p.rec?.some(r => r[0] == x.id)) ? 'الخامة مستخدمة في وصفة' : '' },
  sups: { t: 'الموردين', perm: 'inv', fields: () => [['name', 'المورد'], ['phone', 'التليفون', 'tel']], valid: v => v.name.trim() ? '' : 'الاسم مطلوب', canDel: x => Math.abs(x.bal || 0) > .005 ? 'على المورد رصيد' : '', defs: { bal: 0 } },
  emps: { t: 'الموظفين', perm: 'staff', fields: () => [['name', 'الاسم'], ['job', 'الوظيفة'], ['phone', 'التليفون', 'tel'], ['salary', 'المرتب الشهري', 'number'], ['hire', 'تاريخ التعيين', 'date']], cols: [['الاسم', x => E(x.name)], ['الوظيفة', x => E(x.job)], ['التليفون', x => E(x.phone)], ['المرتب', x => money(x.salary), 'n']], valid: v => v.name.trim() ? '' : 'الاسم مطلوب', norm: v => ({ ...v, hire: v.hire ? parseYmd(v.hire) : Date.now() }), pre: x => ({ ...x, hire: x.hire ? ymd(x.hire) : '' }) },
  expc: { t: 'بنود المصروفات', perm: 'money', fields: () => [['name', 'البند']], cols: [['البند', x => E(x.name)]], valid: v => v.name.trim() ? '' : 'الاسم مطلوب' }
};
CR.mats.cols = [['الخامة', x => E(x.name)], ['الكمية', x => R2(x.qty) + ' ' + E(x.unit), 'n'], ['الحد', x => x.min, 'n'], ['التكلفة', x => money(x.cost), 'n'], ['القيمة', x => money(x.qty * x.cost), 'n'], ['الحالة', x => x.qty <= x.min ? tag('ناقص', 'r') : tag('تمام', 'g')]];
CR.sups.cols = [['المورد', x => E(x.name)], ['التليفون', x => E(x.phone)], ['المستحق له', x => money(x.bal || 0), 'n']];
function crudPage(k, xr = () => '', extra = '') {
  const c = CR[k];
  return `<div class=bar><h3 style="margin:0">${c.t}</h3><span class=sp></span><button data-a=cr.add data-k=${k}>+ إضافة</button>${extra}</div>` + tbl([...c.cols, ['', x => xr(x) + btn('cr.edit', x.id, 'تعديل', 'w', `data-k=${k}`) + btn('cr.del', x.id, 'حذف', 'r', `data-k=${k}`)]], act(DB[k]).filter(x => !c.rowf || c.rowf(x)), { empty: 'لا توجد بيانات بعد' });
}
A['cr.add'] = el => crudForm(el.dataset.k);
A['cr.edit'] = el => crudForm(el.dataset.k, el.dataset.id);
function crudForm(k, id) {
  const c = CR[k], run = () => {
    const x = id ? DB[k].find(a => a.id == id) : null;
    modal({
      t: (id ? 'تعديل ' : 'إضافة ') + c.t, b: form(c.fields(), c.pre ? c.pre(x || c.defs || {}) : (x || c.defs || {})), btns: [{
        t: 'حفظ', c: 'o', f: m => {
          let v = rd(m); const e = c.valid(v); if (e) { toast(e, 'e'); return false } if (c.norm) v = c.norm(v);
          if (k == 'mats' && x && v.qty != x.qty) { smvPush('m', x.id, v.qty - x.qty, 'adjust', 'تعديل يدوي'); log('stockEdit', `${x.name} ${x.qty}→${v.qty}`) }
          x ? Object.assign(x, v) : DB[k].push({ id: uid(), d: Date.now(), ...(c.defs || {}), ...v }); toast('تم الحفظ', 's');
        }
      }]
    });
  };
  can(c.perm) ? run() : guard(c.perm, 'تعديل ' + c.t, run);
}
A['cr.del'] = el => {
  const k = el.dataset.k, c = CR[k], x = DB[k].find(a => a.id == el.dataset.id), e = c.canDel?.(x); if (e) return toast(e, 'e');
  guard('delete', 'حذف ' + x.name, () => confirmBox('متأكد من الحذف؟', () => { x.del = 1; log('delete', k + ':' + x.name); toast('تم الحذف') }, { danger: 1, ok: 'حذف' }));
};

// ====================== Profit helper ======================
function pl(a, b) {
  const os = paidIn(a, b), rf = DB.refunds.filter(r => r.t >= a && r.t < b), sales = R2(sum(os, o => T(o).total));
  const cogs = R2(sum(os, o => sum(o.items.filter(i => !i.void), i => (i.cost || 0) * i.qty)) - sum(rf, r => sum(r.items, x => { const o = ord(r.oid), i = o?.items.find(i => i.id == x.iid); return (i?.cost || 0) * x.qty })));
  const exp = R2(sum(DB.exps.filter(e => !e.del && e.t >= a && e.t < b), 'amount')), refunds = R2(sum(rf, 'amt')), tax = R2(sum(os, o => T(o).vat)), svc = R2(sum(os, o => T(o).svc));
  return { os, sales, refunds, net: R2(sales - refunds), cogs, exp, profit: R2(sales - refunds - cogs - exp), tax, svc };
}

// ====================== Dashboard ======================
function drawBars(cv, labels, vals, col = '#7c3aed') {
  const ctx = cv.getContext('2d'), r = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; cv.width = w * r; cv.height = h * r; ctx.scale(r, r);
  const cs = getComputedStyle(document.body), tc = cs.getPropertyValue('--m').trim() || '#888', mx = Math.max(1, ...vals), bw = w / vals.length;
  ctx.font = '11px system-ui'; ctx.textAlign = 'center';
  vals.forEach((v, i) => { const bh = (h - 34) * v / mx, x = i * bw + bw * .15; const g = ctx.createLinearGradient(0, h - 20 - bh, 0, h - 20); g.addColorStop(0, '#2563eb'); g.addColorStop(1, col); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect?.(x, h - 20 - bh, bw * .7, bh, 4) || ctx.rect(x, h - 20 - bh, bw * .7, bh); ctx.fill(); ctx.fillStyle = tc; ctx.fillText(labels[i], i * bw + bw / 2, h - 5); if (v) { ctx.fillText(R2(v), i * bw + bw / 2, h - 24 - bh) } });
}
function drawDonut(cv, labels, vals) {
  const ctx = cv.getContext('2d'), r = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; cv.width = w * r; cv.height = h * r; ctx.scale(r, r);
  const cols = ['#7c3aed', '#2563eb', '#22d3ee', '#10b981', '#f59e0b', '#ef4444'], tot = sum(vals, x => x) || 1, cx = h / 2, cy = h / 2, R = h / 2 - 8; let a = -Math.PI / 2;
  vals.forEach((v, i) => { const s = v / tot * Math.PI * 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a, a + s); ctx.fillStyle = cols[i % 6]; ctx.fill(); a += s });
  ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(cx, cy, R * .58, 0, 7); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
  const tc = getComputedStyle(document.body).getPropertyValue('--t').trim() || '#fff'; ctx.font = '12px system-ui'; ctx.textAlign = 'right'; ctx.fillStyle = tc;
  labels.forEach((l, i) => { const y = 24 + i * 20; ctx.fillStyle = cols[i % 6]; ctx.fillRect(w - 14, y - 9, 10, 10); ctx.fillStyle = tc; ctx.fillText(`${l}: ${R2(vals[i])}`, w - 20, y) });
}
PG.dash = () => {
  const [a, b] = rangeOf('rgd'), p = pl(a, b), os = p.os, busy = DB.orders.filter(o => (o.st == 'open' || o.st == 'held') && o.tid && o.items.length).length;
  const C = [['صافي المبيعات', money(p.net), 'reports'], ['عدد الطلبات', os.length, 'orders'], ['متوسط الفاتورة', money(os.length ? p.sales / os.length : 0), 'reports'], ['المصروفات', money(p.exp), 'expenses'], ['صافي الربح التقريبي', money(p.profit), 'reports'], ['الطاولات (مشغولة/كل)', busy + '/' + act(DB.tables).length, 'tables'], ['أجهزة PS شغالة', DB.sess.length + '/' + act(DB.devs).length, 'ps'], ['آجل العملاء', money(sum(act(DB.custs), 'bal')), 'customers'], ['نواقص المخزون', lowN(), 'inventory']];
  AF.push(() => {
    const hh = Array(24).fill(0); os.forEach(o => hh[new Date(o.paidAt).getHours()] += T(o).total);
    const t0 = today(), d7 = [...Array(7)].map((_, i) => { const s = t0 - (6 - i) * DAY; return [new Date(s).getDate() + '/' + (new Date(s).getMonth() + 1), R2(sum(paidIn(s, s + DAY), o => T(o).total))] });
    const tp = {}; os.forEach(o => o.items.filter(i => !i.void && !i.time).forEach(i => tp[i.name] = (tp[i.name] || 0) + i.qty)); const top = Object.entries(tp).sort((x, y) => y[1] - x[1]).slice(0, 5);
    const ty = {}; os.forEach(o => ty[TY[o.type]] = (ty[TY[o.type]] || 0) + T(o).total); const pm = {}; os.forEach(o => (o.pays || []).forEach(x => pm[PAYM[x.m]] = (pm[PAYM[x.m]] || 0) + x.a));
    const q = (id, f) => { const c = $('#' + id); c && f(c) };
    q('ch1', c => drawBars(c, hh.map((_, i) => i), hh)); q('ch2', c => drawBars(c, d7.map(x => x[0]), d7.map(x => x[1]), '#22d3ee')); q('ch3', c => drawBars(c, top.map(x => x[0]), top.map(x => x[1]), '#10b981'));
    q('ch4', c => drawDonut(c, Object.keys(ty), Object.values(ty))); q('ch5', c => drawDonut(c, Object.keys(pm), Object.values(pm)));
  });
  return `<div class=bar><h2>لوحة التحكم</h2><button data-a=dash.new>＋ طلب جديد</button><button class=o data-a=shift>${DB.cur ? '⏹ قفل وردية' : '▶ فتح وردية'}</button><button class=w data-a=go data-h=ps>🎮 جلسة PS جديدة</button></div>${rangeBar('rgd')}
  <div class=grid>${C.map(c => `<div class="card clk" data-a=go data-h=${c[2]}><div class=kpi>${c[0]}</div><div class=big>${c[1]}</div></div>`).join('')}</div>
  <div class="grid w" style="margin-top:12px"><div class=chart><b>المبيعات بالساعة</b><canvas id=ch1></canvas></div><div class=chart><b>آخر 7 أيام</b><canvas id=ch2></canvas></div><div class=chart><b>أعلى 5 أصناف (كمية)</b><canvas id=ch3></canvas></div><div class=chart><b>حسب نوع الطلب</b><canvas id=ch4></canvas></div><div class=chart><b>طرق الدفع</b><canvas id=ch5></canvas></div></div>`;
};
A['dash.new'] = () => { go('pos?new=1') };
A.shift = () => shiftModal();

// ====================== Shifts ======================
function shiftDoc(sh, rec) {
  const c = rec || shiftCash(sh);
  return `${hdrDoc()}<h3>تقرير وردية</h3><div class=s>الكاشير: ${E(sh.u)}<br>من ${fDT(sh.open)} إلى ${sh.close ? fDT(sh.close) : '—'}</div><hr>
  <div class=row><span>عدد الفواتير</span><span>${c.n}</span></div><div class=row><span>إجمالي المبيعات</span><span>${f2(c.sales)}</span></div>
  <div class=row><span>نقدي</span><span>${f2(c.cashSales)}</span></div><div class=row><span>فيزا</span><span>${f2(c.card)}</span></div><div class=row><span>محافظ</span><span>${f2(c.wallet)}</span></div><div class=row><span>آجل</span><span>${f2(c.credit)}</span></div>${c.pts ? `<div class=row><span>نقاط</span><span>${f2(c.pts)}</span></div>` : ''}${c.pre ? `<div class=row><span>مقدم (عربون)</span><span>${f2(c.pre)}</span></div>` : ''}<hr>
  <div class=row><span>رصيد الفتح</span><span>${f2(sh.oc || 0)}</span></div><div class=row><span>+ تحصيل آجل نقدي</span><span>${f2(c.col)}</span></div><div class=row><span>− مصروفات نقدية</span><span>${f2(c.exp)}</span></div><div class=row><span>− مرتجعات نقدية</span><span>${f2(c.rf)}</span></div><div class=row><span>± حركات خزنة</span><span>${f2(c.tm)}</span></div><hr>
  <div class=row><span>المتوقع في الدرج</span><span class=b>${f2(c.expected)}</span></div>${sh.close ? `<div class=row><span>الفعلي</span><span class=b>${f2(sh.act)}</span></div><div class="row big"><span>${sh.diff >= 0 ? 'زيادة' : 'عجز'}</span><span>${f2(Math.abs(sh.diff))}</span></div>${sh.note ? `<div class=s>${E(sh.note)}</div>` : ''}` : ''}${c.tips ? `<div class=s>إكراميات: ${f2(c.tips)}</div>` : ''}`;
}
function shiftModal() {
  const c = DB.cur;
  if (!c) return guard('shift', 'فتح وردية', () => ask('فتح وردية', [['oc', 'رصيد الدرج (الفكة)', 'number']], { oc: 0 }, v => { if (v.oc < 0) { toast('رصيد غير صحيح', 'e'); return false } DB.cur = { id: uid(), uid: S.user.id, u: S.user.name, open: Date.now(), oc: v.oc }; log('shiftOpen', money(v.oc)); toast('تم فتح الوردية', 's'); go('pos') }, { ok: 'فتح الوردية', c: 'o' }));
  const k = shiftCash(c), openOrds = DB.orders.filter(o => (o.st == 'open' || o.st == 'held') && o.items.some(i => !i.void)).length;
  guard('shift', 'إغلاق الوردية', () => modal({
    t: 'إغلاق الوردية', w: 1, b: `<div class=ps-r><div class=row><span>الكاشير</span><b>${E(c.u)}</b></div><div class=row><span>المبيعات (${k.n} فاتورة)</span><b>${money(k.sales)}</b></div><div class=row><span>نقدي</span><b>${money(k.cashSales)}</b></div><div class=row><span>فيزا / محافظ / آجل</span><b>${money(k.card)} / ${money(k.wallet)} / ${money(k.credit)}</b></div><div class=row><span>رصيد الفتح</span><b>${money(c.oc)}</b></div><div class=row><span>+ تحصيل آجل نقدي</span><b>${money(k.col)}</b></div><div class=row><span>− مصروفات نقدية</span><b>${money(k.exp)}</b></div><div class=row><span>− مرتجعات نقدية</span><b>${money(k.rf)}</b></div><div class=row><span>± حركات خزنة</span><b>${money(k.tm)}</b></div></div>
    <div class=bar><span>المتوقع في الدرج:</span><span class=big>${money(k.expected)}</span></div>${DB.sess.length ? `<div class="tag w" style="display:block;margin:6px 0">⚠ فيه ${DB.sess.length} جلسة بلايستيشن شغالة</div>` : ''}${openOrds ? `<div class="tag w" style="display:block;margin:6px 0">⚠ فيه ${openOrds} طلب مفتوح/معلق — هيفضل مفتوح للوردية الجاية</div>` : ''}
    ${form([['act', 'النقدية الفعلية في الدرج', 'number'], ['note', 'ملاحظات']], { act: k.expected })}<div class=bar><b>الفرق:</b><span id=shd class=big>0.00</span></div>`,
    btns: [{
      t: 'إغلاق وطباعة تقرير الوردية', c: 'o', f: m => {
        const v = rd(m); if (!(v.act >= 0)) { toast('اكتب النقدية الفعلية', 'e'); return false }
        const go2 = () => { const rec = { ...c, close: Date.now(), act: v.act, diff: R2(v.act - k.expected), note: v.note, ...k }; DB.shifts.push(rec); DB.cur = null; log('shiftClose', `فرق ${rec.diff}`); API.saveSync?.(JSON.stringify(DB)); printDoc(shiftDoc(rec, k), 'receipt'); toast('تم إغلاق الوردية', 's'); view() };
        if (DB.sess.length || openOrds) { confirmBox('فيه جلسات/طلبات مفتوحة. تقفل الوردية برضه؟', go2, { ok: 'إغلاق' }); return false } go2();
      }
    }], onOpen: m => { const f = () => { $('#shd', m).textContent = f2((+$('[name=act]', m).value || 0) - k.expected) }; $('[name=act]', m).addEventListener('input', f); f() }
  }));
}
PG.shifts = () => `<div class=bar><h2>الورديات</h2><button class=o data-a=shift>${DB.cur ? '⏹ قفل الوردية الحالية' : '▶ فتح وردية'}</button></div>${DB.cur ? `<div class=card style="margin-bottom:12px"><b>وردية مفتوحة</b> — ${E(DB.cur.u)} منذ ${fDT(DB.cur.open)} — رصيد الفتح ${money(DB.cur.oc)}</div>` : ''}` + tbl([['الكاشير', s => E(s.u)], ['الفتح', s => fDT(s.open), 'n'], ['الإغلاق', s => fDT(s.close), 'n'], ['المبيعات', s => money(s.sales), 'n'], ['المتوقع', s => money(s.expected), 'n'], ['الفعلي', s => money(s.act), 'n'], ['الفرق', s => tag((s.diff >= 0 ? 'زيادة ' : 'عجز ') + money(Math.abs(s.diff)), s.diff == 0 ? 'g' : s.diff > 0 ? 'b' : 'r')], ['', s => btn('sh.pr', s.id, '🖨 طباعة', 'g')]], DB.shifts.slice().reverse(), { empty: 'لا ورديات مقفولة بعد' });
A['sh.pr'] = el => { const s = DB.shifts.find(x => x.id == el.dataset.id); printDoc(shiftDoc(s, shiftCash(s)), 'receipt') };

// ====================== Orders ======================
PG.orders = q => {
  const F = S.of ||= { n: '', t: '', st: '', u: '', pm: '', tb: '', cu: '' }; if (q.get('cu')) F.cu = q.get('cu'); if (q.get('t')) F.t = q.get('t');
  const [a, b] = rangeOf('rgo');
  const L = DB.orders.filter(o => (o.at >= a && o.at < b) && (!F.n || String(o.no) == F.n) && (!F.t || o.type == F.t) && (!F.st || o.st == F.st) && (!F.u || o.uid == F.u) && (!F.pm || (o.pays || []).some(p => p.m == F.pm)) && (!F.tb || o.tid == F.tb) && (!F.cu || o.cu == F.cu)).sort((x, y) => y.at - x.at).slice(0, 400);
  const o = (id, name, opts) => `<label>${name}<select data-c=of data-f=${id}><option value="">الكل</option>${opts.map(([v, l]) => `<option value="${v}" ${F[id] == v ? 'selected' : ''}>${E(l)}</option>`).join('')}</select></label>`;
  return `<div class=bar><h2>الطلبات</h2><button class=g data-a=ord.csv>تصدير CSV</button></div>${rangeBar('rgo', `<label>رقم الفاتورة<input type=number data-i=ofn value="${E(F.n)}" style="width:100px"></label>${o('t', 'النوع', Object.entries(TY))}${o('st', 'الحالة', [['paid', 'مدفوع'], ['open', 'مفتوح'], ['held', 'معلق'], ['void', 'ملغي']])}${o('u', 'الكاشير', DB.users.map(u => [u.id, u.name]))}${o('pm', 'الدفع', Object.entries(PAYM))}${o('tb', 'الطاولة', act(DB.tables).map(t => [t.id, t.name]))}${o('cu', 'العميل', act(DB.custs).map(c => [c.id, c.name]))}`)}` +
    tbl([['#', o => o.no, 'n'], ['الوقت', o => fDT(o.at), 'n'], ['النوع', o => TY[o.type] + (o.tid ? ' ' + E(tn(o.tid)) : '')], ['الكاشير', o => E(o.cash)], ['الإجمالي', o => money(T(o).total), 'n'], ['الدفع', o => (o.pays || []).map(p => PAYM[p.m]).join('+')], ['الحالة', o => o.st == 'paid' ? tag('مدفوع', 'g') + (o.rf ? tag('مرتجع ' + money(o.rf), 'w') : '') : o.st == 'void' ? tag('ملغي', 'r') : tag(o.st == 'held' ? 'معلق' : 'مفتوح', 'b')], ['', o => btn('ord.view', o.id, 'عرض', 'g') + (o.st == 'paid' ? btn('ord.refund', o.id, 'مرتجع', 'r') + btn('ord.reopen', o.id, 'إعادة فتح', 'w') : '') + (o.st == 'open' || o.st == 'held' ? btn('ord.open', o.id, 'فتح', 'w') + btn('ord.cancel', o.id, 'إلغاء', 'r') : '')]], L, { foot: ['', '', '', '', money(sum(L.filter(o => o.st == 'paid'), o => T(o).total)), '', '', ''], empty: 'لا طلبات' });
};
I.of = el => { S.of[el.dataset.f] = el.value; view() }; I.ofn = el => { S.of.n = el.value; clearTimeout(I._t); I._t = setTimeout(view, 400) };
A['ord.view'] = el => { const o = ord(el.dataset.id); modal({ t: 'طلب #' + o.no, b: `<div class=rcp-prev>${rcpt(o, { pre: o.st != 'paid' })}</div>${o.vwhy ? `<p class=mut>سبب الإلغاء: ${E(o.vwhy)}</p>` : ''}`, btns: [{ t: '🖨 طباعة', c: 'o', f: () => { printDoc(rcpt(o, { dup: 1 }), 'receipt'); return false } }] }) };
A['ord.open'] = el => go('pos?oid=' + el.dataset.id);
A['ord.cancel'] = el => { const o = ord(el.dataset.id); P().oid = o.id; guard('void', 'إلغاء طلب #' + o.no, () => needReason('سبب الإلغاء', why => { o.st = 'void'; o.vwhy = why; log('cancel', `#${o.no} — ${why}`); if (o.sid) psOrderCancelled(o); view() })) };
A['ord.reopen'] = el => {
  const o = ord(el.dataset.id);
  if (o.shift != DB.cur?.id) return toast('إعادة الفتح متاحة لفواتير الوردية الحالية فقط — استخدم المرتجع', 'e'); if (o.rf) return toast('الفاتورة عليها مرتجع', 'e'); if (o.sid || o.items.some(i => i.time)) return toast('فواتير البلايستيشن: استخدم المرتجع', 'e');
  guard('void', 'إعادة فتح فاتورة #' + o.no, who => needReason('سبب إعادة الفتح', why => {
    stockApply(o, +1, 'إعادة فتح #' + o.no); const c = o.cu && custOf(o.cu); if (c) { (o.pays || []).filter(p => p.m == 'credit').forEach(p => cAdd(c.id, 'ref', -p.a, 'إعادة فتح #' + o.no)); (o.pays || []).filter(p => p.m == 'pts').forEach(p => c.pts += p.used || 0); c.pts = Math.max(0, (c.pts || 0) - (o.ptsE || 0)) }
    o.st = 'open'; o.pays = []; o.t = null; o.paidAt = null; o.shift = null; o.tip = 0; o.chg = 0; o.ptsE = 0; log('reopen', `#${o.no} — ${why}`, who); toast('تمت إعادة فتح الطلب', 's'); go('pos?oid=' + o.id);
  }));
};
A['ord.csv'] = () => exportCSV('orders', [['رقم', 'التاريخ', 'النوع', 'الكاشير', 'الإجمالي', 'الحالة', 'الدفع'], ...DB.orders.map(o => [o.no, fDT(o.at), TY[o.type], o.cash, T(o).total, o.st, (o.pays || []).map(p => PAYM[p.m] + ':' + p.a).join(' ')])]);

// ====================== Customers ======================
const custStats = () => { const m = {}; DB.orders.forEach(o => { if (o.st == 'paid' && o.cu) { const x = m[o.cu] ||= { last: 0, tot: 0, n: 0 }; x.last = Math.max(x.last, o.paidAt); x.tot += T(o).total; x.n++ } }); return m };
PG.customers = () => {
  const q = (S.cq || '').trim(), st = custStats(), L = act(DB.custs).filter(c => !q || c.name.includes(q) || (c.phone || '').includes(q));
  return `<div class=bar><h2>العملاء</h2><button data-a=cu.add>+ إضافة</button><input data-i=cqs placeholder="🔍 بحث" value="${E(S.cq || '')}"><button class=g data-a=cu.csv>تصدير</button></div>
  <div class=bar><span class=tag>إجمالي الآجل: ${money(sum(L, 'bal'))}</span></div>` + tbl([['العميل', c => E(c.name) + (c.vip ? ' ⭐' : '')], ['التليفون', c => E(c.phone)], ['آجل', c => c.bal ? tag(money(c.bal), 'r') : '—', 'n'], ['النقاط', c => c.pts || 0, 'n'], ['آخر زيارة', c => st[c.id] ? fD(st[c.id].last) : '—'], ['إجمالي الإنفاق', c => money(st[c.id]?.tot || 0), 'n'], ['', c => btn('cu.pay', c.id, 'سداد', 'o') + btn('cu.stmt', c.id, 'كشف حساب', 'g') + btn('cu.view', c.id, 'التفاصيل', 'g') + (c.bal > 0 && c.phone ? btn('cu.wa', c.id, 'واتساب', 'g') : '') + btn('cu.edit', c.id, 'تعديل', 'w') + btn('cu.del', c.id, 'حذف', 'r')]], L, { empty: 'لا عملاء' });
};
I.cqs = el => { S.cq = el.value; clearTimeout(I._t); I._t = setTimeout(() => { view(); const i = $('[data-i=cqs]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length) }, 300) };
const CUF = () => [['name', 'الاسم'], ['phone', 'التليفون', 'tel'], ['addr', 'العنوان'], ['vip', 'عميل VIP', 'chk'], ['dp', 'خصم افتراضي %', 'number'], ['lim', 'حد الآجل (0 = بدون حد)', 'number'], ['notes', 'ملاحظات']];
A['cu.add'] = () => ask('عميل جديد', CUF(), {}, v => { if (!v.name.trim()) { toast('الاسم مطلوب', 'e'); return false } DB.custs.push({ id: uid(), bal: 0, pts: 0, at: Date.now(), ...v }) });
A['cu.edit'] = el => { const c = custOf(el.dataset.id); ask('تعديل عميل', CUF(), c, v => { if (!v.name.trim()) { toast('الاسم مطلوب', 'e'); return false } Object.assign(c, v) }) };
A['cu.del'] = el => guard('delete', 'حذف عميل', () => { const c = custOf(el.dataset.id); if (c.bal > 0.005) return toast('على العميل رصيد آجل', 'e'); confirmBox('حذف العميل؟', () => { c.del = 1 }, { danger: 1, ok: 'حذف' }) });
A['cu.pay'] = el => {
  const c = custOf(el.dataset.id); if (!(c.bal > 0.005)) return toast('مفيش رصيد مستحق', 'w');
  ask('سداد دفعة — ' + c.name + ' (المستحق ' + money(c.bal) + ')', [['a', 'المبلغ', 'number'], ['m', 'طريقة السداد', 'sel', [['cash', 'نقدي (يدخل الدرج)'], ['card', 'فيزا'], ['wallet', 'محفظة']]], ['note', 'ملاحظة']], { a: c.bal, m: 'cash' }, v => {
    if (!(v.a > 0)) { toast('اكتب مبلغ', 'e'); return false } if (v.a > c.bal + .005) { toast('المبلغ أكبر من المستحق', 'e'); return false } if (v.m == 'cash' && !openShiftOrAsk()) return false;
    cAdd(c.id, 'pay', -v.a, v.note || 'سداد', { m: v.m }); log('custPay', `${c.name} ${v.a}`); toast('تم السداد', 's');
    printDoc(`${hdrDoc()}<h3>إيصال سداد</h3><div class=s>${fDT(Date.now())}</div><hr><div class=row><span>العميل</span><span>${E(c.name)}</span></div><div class="row big"><span>المبلغ</span><span>${f2(v.a)}</span></div><div class=row><span>المتبقي</span><span>${f2(c.bal)}</span></div><hr><div class=c>${E(DB.s.footer)}</div>`, 'receipt');
  }, { ok: 'تأكيد السداد', c: 'o' });
};
function stmtDoc(c) {
  const L = DB.cmov.filter(x => x.cu == c.id && x.type != 'pts').sort((a, b) => a.t - b.t);
  return `${hdrDoc()}<h3>كشف حساب — ${E(c.name)}</h3><div class=s>${E(c.phone)} — ${fDT(Date.now())}</div><table class=r><tr><th>التاريخ<th>البيان<th class=n>مدين<th class=n>دائن<th class=n>الرصيد</tr>${L.map(x => `<tr><td>${fD(x.t)}<td>${E(x.note || ({ debt: 'آجل', pay: 'سداد', ref: 'مرتجع', adj: 'تسوية' })[x.type])}<td class=n>${x.amt > 0 ? f2(x.amt) : ''}<td class=n>${x.amt < 0 ? f2(-x.amt) : ''}<td class=n>${f2(x.bal)}`).join('')}</table><h3>الرصيد المستحق: ${f2(c.bal)} ${cur()}</h3>`;
}
A['cu.stmt'] = el => printDoc(stmtDoc(custOf(el.dataset.id)), 'rep', { dialog: 1 });
A['cu.wa'] = el => { const c = custOf(el.dataset.id); window.open(waLink(c.phone, `السلام عليكم ${c.name}، تذكير بالمبلغ المستحق ${f2(c.bal)} ${cur()} لدى ${DB.s.shop}. شكراً لك.`)) };
A['cu.view'] = el => {
  const c = custOf(el.dataset.id), os = DB.orders.filter(o => o.cu == c.id && o.st == 'paid').sort((a, b) => b.paidAt - a.paidAt).slice(0, 50);
  modal({ t: E(c.name), w: 1, b: `<div class=grid><div class=card><div class=kpi>الآجل</div><div class=big>${money(c.bal)}</div></div><div class=card><div class=kpi>النقاط</div><div class=big>${c.pts || 0}</div></div></div><h3>الطلبات</h3>${tbl([['#', o => o.no, 'n'], ['التاريخ', o => fDT(o.paidAt), 'n'], ['الإجمالي', o => money(T(o).total), 'n']], os)}<h3>حركات الحساب</h3>${tbl([['التاريخ', x => fDT(x.t), 'n'], ['النوع', x => ({ debt: 'آجل', pay: 'سداد', ref: 'مرتجع', adj: 'تسوية', pts: 'نقاط' })[x.type]], ['المبلغ', x => x.type == 'pts' ? x.pts + ' نقطة' : f2(x.amt), 'n'], ['ملاحظة', x => E(x.note)]], DB.cmov.filter(x => x.cu == c.id).slice(-30).reverse())}`, btns: [{ t: 'تسوية رصيد', c: 'w', f: () => { guard('cust', 'تسوية رصيد عميل', who => ask('تسوية رصيد', [['a', 'الفرق (+ يزيد الدين / − يخفضه)', 'number'], ['why', 'السبب (إجباري)']], {}, v => { if (!v.why.trim() || !v.a) { toast('اكتب المبلغ والسبب', 'e'); return false } cAdd(c.id, 'adj', v.a, v.why); log('custAdj', `${c.name} ${v.a} — ${v.why}`, who) })); return false } }] });
};
A['cu.csv'] = () => exportCSV('customers', [['الاسم', 'التليفون', 'الآجل', 'النقاط'], ...act(DB.custs).map(c => [c.name, c.phone, c.bal, c.pts])]);

// ====================== Menu ======================
PG.menu = () => {
  const tab = S.mt ||= 'p', cat = S.mc || '', q = (S.mq || '').trim();
  if (tab == 'c') return menuTabs() + crudPage('cats', c => btn('mn.up', c.id, '▲', 'g') + btn('mn.dn', c.id, '▼', 'g'));
  const L = act(DB.prods).filter(p => (!cat || p.cat == cat) && (!q || p.name.includes(q) || p.bc == q));
  return menuTabs() + `<div class=bar><button data-a=pm.edit>+ صنف جديد</button><select data-c=mcat><option value="">كل الأقسام</option>${sel(act(DB.cats)).map(([v, l]) => `<option value=${v} ${cat == v ? 'selected' : ''}>${E(l)}</option>`).join('')}</select><input data-i=mq placeholder="🔍 بحث" value="${E(S.mq || '')}"><button class=g data-a=mn.pct>تغيير الأسعار %</button><button class=g data-a=mn.act>تفعيل/إيقاف القسم</button><button class=g data-a=mn.exp>تصدير CSV</button><label class="g" style="display:inline-block;padding:9px 14px;border-radius:10px;cursor:pointer;background:var(--c2);border:1px solid var(--b)">استيراد CSV<input type=file accept=".csv" data-c=mimp hidden></label></div>` +
    tbl([['', p => E(p.ico || '🍽')], ['الصنف', p => E(p.name) + (p.sizes?.length ? ' <small>(' + p.sizes.length + ' أحجام)</small>' : '')], ['القسم', p => E(DB.cats.find(c => c.id == p.cat)?.name)], ['السعر', p => money(p.price), 'n'], ['التكلفة', p => money(p.cost), 'n'], ['وصفة', p => p.rec?.length ? tag(p.rec.length + ' خامة', 'b') : p.track ? tag('مخزون ' + p.stock, 'w') : '—'], ['الحالة', p => p.active === 0 ? tag('موقوف', 'r') : tag('نشط', 'g')], ['', p => btn('pm.edit', p.id, 'تعديل', 'w') + btn('pm.dup', p.id, 'نسخ', 'g') + btn('pm.del', p.id, 'حذف', 'r')]], L, { empty: 'لا أصناف' });
};
const menuTabs = () => `<div class=bar><h2>المنيو</h2></div><div class=tabs>${[['p', 'الأصناف'], ['c', 'الأقسام']].map(([k, l]) => `<button class="${(S.mt || 'p') == k ? 'o' : 'g'}" data-a=mn.tab data-id=${k}>${l}</button>`).join('')}</div>`;
A['mn.tab'] = el => { S.mt = el.dataset.id; view() }; I.mcat = el => { S.mc = el.value; view() }; I.mq = el => { S.mq = el.value; clearTimeout(I._t); I._t = setTimeout(() => { view(); const i = $('[data-i=mq]'); i.focus(); i.setSelectionRange(99, 99) }, 300) };
A['mn.up'] = el => mvCat(el.dataset.id, -1); A['mn.dn'] = el => mvCat(el.dataset.id, 1);
function mvCat(id, d) { const L = act(DB.cats).sort((a, b) => (a.ord || 0) - (b.ord || 0)); L.forEach((c, i) => c.ord = i); const i = L.findIndex(c => c.id == id), j = i + d; if (j < 0 || j >= L.length) return; [L[i].ord, L[j].ord] = [L[j].ord, L[i].ord]; view() }
A['mn.pct'] = () => guard('price', 'تغيير أسعار جماعي', who => ask('تغيير الأسعار', [['p', 'نسبة التغيير % (سالب للتخفيض)', 'number'], ['c', 'القسم', 'sel', [['', 'كل الأصناف'], ...sel(act(DB.cats))]]], { p: 10 }, v => { const k = 1 + v.p / 100; act(DB.prods).filter(p => !v.c || p.cat == v.c).forEach(p => { p.price = R2(p.price * k); p.sizes?.forEach(z => z.p = R2(z.p * k)) }); log('bulkPrice', `${v.p}% ${v.c || 'all'}`, who); toast('تم التحديث', 's') }));
A['mn.act'] = () => ask('تفعيل / إيقاف', [['c', 'القسم', 'sel', sel(act(DB.cats))], ['a', 'الحالة', 'sel', [[1, 'تفعيل'], [0, 'إيقاف']]]], {}, v => { act(DB.prods).filter(p => p.cat == v.c).forEach(p => p.active = +v.a); toast('تم') });
A['mn.exp'] = () => exportCSV('menu', [['name', 'category', 'price', 'cost', 'barcode'], ...act(DB.prods).map(p => [p.name, DB.cats.find(c => c.id == p.cat)?.name, p.price, p.cost, p.bc])]);
I.mimp = el => { const f = el.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { let n = 0; r.result.replace(/^\ufeff/, '').split(/\r?\n/).slice(1).forEach(l => { const c = l.split(',').map(x => x.replace(/^"|"$/g, '').trim()); if (!c[0] || !(+c[2] >= 0)) return; let cat = DB.cats.find(x => x.name == c[1] && !x.del); if (!cat) { cat = { id: uid(), name: c[1] || 'عام', ico: '🍽', stn: 'kit', color: '#7c3aed', ord: 99, active: 1 }; DB.cats.push(cat) } DB.prods.push({ id: uid(), name: c[0], cat: cat.id, price: +c[2], cost: +c[3] || 0, bc: c[4] || '', stn: cat.stn, ico: '🍽', active: 1, rec: [], track: 0, stock: 0, sizes: [], adds: [] }); n++ }); toast('تم استيراد ' + n + ' صنف', 's'); save(); view() }; r.readAsText(f) };
A['pm.dup'] = el => { const p = prodOf(el.dataset.id); DB.prods.push({ ...JSON.parse(JSON.stringify(p)), id: uid(), name: p.name + ' (نسخة)' }); toast('تم النسخ'); view() };
A['pm.del'] = el => guard('delete', 'حذف صنف', () => confirmBox('الصنف هيتأرشف (مش هيظهر في البيع ولا يتحذف من الفواتير). متأكد؟', () => { const p = prodOf(el.dataset.id); p.del = 1; p.active = 0; log('delete', 'product ' + p.name) }, { danger: 1, ok: 'حذف' }));
A['pm.edit'] = el => {
  const run = () => {
    const id = el?.dataset?.id, p = id ? prodOf(id) : { cat: act(DB.cats)[0]?.id, price: 0, cost: 0, active: 1, ico: '🍽', rec: [], sizes: [], adds: [], track: 0, stock: 0, stn: 'kit' };
    const rowH = (r = ['', 0]) => `<div class="bar rr" style="margin:3px 0"><select data-rm style="flex:1">${DB.mats.filter(m => !m.del).map(m => `<option value="${m.id}" ${r[0] == m.id ? 'selected' : ''}>${E(m.name)} (${E(m.unit)})</option>`).join('')}</select><input data-rq type=number step=any value="${r[1]}" style="width:90px" placeholder="الكمية"><button class="r s" data-a=pm.rr>✕</button></div>`;
    modal({
      t: id ? 'تعديل صنف' : 'صنف جديد', w: 1, b: `<div class=fm><div class=row><label>الاسم<input name=name value="${E(p.name || '')}"></label><label>القسم<select name=cat>${act(DB.cats).map(c => `<option value=${c.id} ${p.cat == c.id ? 'selected' : ''}>${E(c.name)}</option>`).join('')}</select></label></div>
      <div class=row><label>السعر<input name=price type=number step=any value="${p.price}"></label><label>التكلفة<input name=cost type=number step=any value="${p.cost}"></label></div>
      <div class=row><label>الباركود<input name=bc value="${E(p.bc || '')}"></label><label>إيموجي<input name=ico value="${E(p.ico || '')}"></label></div>
      <div class=row><label>المحطة<select name=stn>${[['kit', 'مطبخ'], ['bar', 'بار'], ['shisha', 'شيشة'], ['none', 'بدون']].map(([v, l]) => `<option value=${v} ${p.stn == v ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label style="display:flex;gap:8px;align-items:center;margin-top:22px"><input type=checkbox name=active ${p.active !== 0 ? 'checked' : ''} style="width:auto;min-height:0"> نشط</label></div>
      <div class=row><label style="display:flex;gap:8px;align-items:center"><input type=checkbox name=track ${p.track ? 'checked' : ''} style="width:auto;min-height:0"> تتبع مخزون مباشر (من غير وصفة)</label><label>الكمية بالمخزن<input name=stock type=number step=any value="${p.stock || 0}"></label></div>
      <div class=row><label>الأحجام (سطر لكل حجم: الاسم:السعر)<textarea name=sizes rows=3>${E((p.sizes || []).map(z => z.n + ':' + z.p).join('\n'))}</textarea></label><label>الإضافات (الاسم:السعر)<textarea name=adds rows=3>${E((p.adds || []).map(z => z.n + ':' + z.p).join('\n'))}</textarea></label></div></div>
      <h3>الوصفة (خصم تلقائي من المخزون عند البيع)</h3><div id=rcl>${(p.rec || []).map(rowH).join('')}</div><button class=g data-a=pm.ra>＋ خامة</button>`,
      btns: [{
        t: 'حفظ', c: 'o', f: m => {
          const v = rd(m); if (!v.name.trim()) { toast('الاسم مطلوب', 'e'); return false } if (!(v.price >= 0)) { toast('السعر غير صحيح', 'e'); return false }
          const parse = s => s.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.lastIndexOf(':'); return i < 0 ? null : { n: l.slice(0, i).trim(), p: +l.slice(i + 1) || 0 } }).filter(x => x && x.n);
          const rec = $$('.rr', m).map(r => [$('[data-rm]', r).value, +$('[data-rq]', r).value || 0]).filter(r => r[0] && r[1] > 0);
          const o = { name: v.name, cat: v.cat, price: v.price, cost: v.cost, bc: v.bc, ico: v.ico, stn: v.stn, active: v.active, track: v.track, stock: v.stock, sizes: parse(v.sizes), adds: parse(v.adds), rec };
          if (id) { if (p.price != v.price) log('priceEdit', `${p.name} ${p.price}→${v.price}`); Object.assign(p, o) } else DB.prods.push({ id: uid(), ...o }); toast('تم الحفظ', 's');
        }
      }], onOpen: m => { A['pm.ra'] = () => $('#rcl', m).insertAdjacentHTML('beforeend', rowH()); A['pm.rr'] = e => e.closest('.rr').remove() }
    });
  };
  can('menu') ? run() : guard('menu', 'تعديل المنيو', run);
};

// ====================== Inventory ======================
PG.inventory = () => {
  const low = !!S.invLow, L = act(DB.mats).filter(m => !low || m.qty <= m.min);
  return `<div class=bar><h2>المخزون</h2><button data-a=cr.add data-k=mats>+ خامة</button><button class=o data-a=inv.count>📋 جرد</button><button class=w data-a=inv.waste>🗑 هالك</button><button class=g data-a=inv.adj>⚖ تسوية</button><button class="${low ? 'r' : 'g'}" data-a=inv.low>🔔 النواقص (${lowN()})</button><button class=g data-a=inv.print>🖨 قائمة النواقص</button><button class=g data-a=inv.csv>تصدير</button><button class=g data-a=go data-h=menu>الوصفات (المنيو)</button></div>
  <div class=bar><span class=tag>قيمة المخزون: ${money(sum(act(DB.mats), m => m.qty * m.cost))}</span></div>` +
    tbl([...CR.mats.cols, ['', m => btn('inv.mv', m.id, 'حركة', 'g') + btn('cr.edit', m.id, 'تعديل', 'w', 'data-k=mats') + btn('cr.del', m.id, 'حذف', 'r', 'data-k=mats')]], L, { empty: 'لا خامات' }) +
    (act(DB.prods).some(p => p.track && !p.rec?.length) ? `<h3>أصناف بمخزون مباشر</h3>` + tbl([['الصنف', p => E(p.name)], ['المتاح', p => p.stock, 'n'], ['', p => btn('inv.pst', p.id, 'تعديل الكمية', 'g')]], act(DB.prods).filter(p => p.track && !p.rec?.length)) : '');
};
A['inv.low'] = () => { S.invLow = !S.invLow; view() };
A['inv.csv'] = () => exportCSV('inventory', [['الخامة', 'الوحدة', 'الكمية', 'الحد', 'التكلفة'], ...act(DB.mats).map(m => [m.name, m.unit, m.qty, m.min, m.cost])]);
A['inv.print'] = () => printDoc(`${hdrDoc()}<h3>قائمة النواقص</h3><div class=s>${fDT(Date.now())}</div><table class=r><tr><th>الخامة<th class=n>المتاح<th class=n>الحد<th class=n>المطلوب</tr>${act(DB.mats).filter(m => m.qty <= m.min).map(m => `<tr><td>${E(m.name)}<td class=n>${R2(m.qty)} ${E(m.unit)}<td class=n>${m.min}<td class=n>${R2(Math.max(0, m.min * 2 - m.qty))}`).join('')}</table>`, 'rep', { dialog: 1 });
A['inv.pst'] = el => { const p = prodOf(el.dataset.id); ask('كمية ' + p.name, [['q', 'الكمية الفعلية', 'number'], ['why', 'السبب']], { q: p.stock }, v => { smvPush('p', p.id, v.q - p.stock, 'adjust', v.why || 'جرد'); p.stock = v.q }) };
A['inv.count'] = () => guard('inv', 'جرد المخزون', () => modal({
  t: 'جرد المخزون', w: 1, b: `<p class=mut>اكتب الكمية الفعلية لكل خامة — الفروق هتتسجل كحركة جرد.</p>${tbl([['الخامة', m => E(m.name)], ['بالنظام', m => R2(m.qty) + ' ' + E(m.unit), 'n'], ['الفعلي', m => `<input type=number step=any data-cnt="${m.id}" value="${R2(m.qty)}" style="width:100px">`], ['الفرق', m => `<span id="cd-${m.id}">0</span>`, 'n']], act(DB.mats))}`,
  btns: [{ t: 'اعتماد الجرد', c: 'o', f: m => { let n = 0, val = 0; $$('[data-cnt]', m).forEach(e => { const x = matOf(e.dataset.cnt), v = +e.value; if (isNaN(v)) return; const d = R2(v - x.qty); if (Math.abs(d) > 1e-9) { smvPush('m', x.id, d, 'count', 'جرد'); x.qty = v; n++; val += d * x.cost } }); log('stockCount', `${n} أصناف — فرق ${f2(val)}`); toast(`تم الجرد — ${n} فروق (${money(val)})`, 's') } }],
  onOpen: m => m.addEventListener('input', e => { const i = e.target.dataset.cnt; if (i) $('#cd-' + i, m).textContent = R2(+e.target.value - matOf(i).qty) })
}));
A['inv.waste'] = () => ask('تسجيل هالك', [['m', 'الخامة', 'sel', sel(act(DB.mats))], ['q', 'الكمية', 'number'], ['why', 'السبب (إجباري)']], {}, v => { if (!(v.q > 0) || !v.why.trim()) { toast('اكتب الكمية والسبب', 'e'); return false } const m = matOf(v.m); m.qty = R2(m.qty - v.q); smvPush('m', m.id, -v.q, 'waste', v.why); log('waste', `${m.name} ${v.q} — ${v.why}`); toast('تم تسجيل الهالك') }, { ok: 'تسجيل' });
A['inv.adj'] = () => guard('inv', 'تسوية مخزون', () => ask('تسوية / تحويل', [['m', 'الخامة', 'sel', sel(act(DB.mats))], ['q', 'الفرق (+ زيادة / − نقص)', 'number'], ['why', 'السبب (إجباري)']], {}, v => { if (!v.q || !v.why.trim()) { toast('اكتب الفرق والسبب', 'e'); return false } const m = matOf(v.m); m.qty = R2(m.qty + v.q); smvPush('m', m.id, v.q, 'adjust', v.why); log('stockAdj', `${m.name} ${v.q} — ${v.why}`) }));
A['inv.mv'] = el => { const m = matOf(el.dataset.id); modal({ t: 'حركة ' + E(m.name), w: 1, b: tbl([['التاريخ', x => fDT(x.t), 'n'], ['النوع', x => ({ sale: 'بيع', purchase: 'شراء', waste: 'هالك', adjust: 'تسوية', count: 'جرد', restore: 'مرتجع/إعادة', ret: 'مرتجع مشتريات' })[x.type] || x.type], ['الكمية', x => (x.qty > 0 ? '+' : '') + x.qty, 'n'], ['ملاحظة', x => E(x.note)], ['المستخدم', x => E(x.by)]], DB.smv.filter(x => x.kind == 'm' && x.ref == m.id).slice(-100).reverse(), { empty: 'لا حركات' }) }) };

// ====================== Purchases & suppliers ======================
PG.purchases = () => {
  const tab = S.pt ||= 'inv';
  const tabs = `<div class=tabs>${[['inv', 'فواتير الشراء'], ['sup', 'الموردين']].map(([k, l]) => `<button class="${tab == k ? 'o' : 'g'}" data-a=pu.tab data-id=${k}>${l}</button>`).join('')}</div>`;
  if (tab == 'sup') return `<div class=bar><h2>المشتريات</h2></div>${tabs}` + crudPage('sups', s => btn('pu.new', s.id, 'فاتورة شراء', 'o') + btn('pu.pay', s.id, 'سداد', 'w') + btn('pu.ret', s.id, 'مرتجع', 'g') + btn('pu.stmt', s.id, 'كشف حساب', 'g'));
  return `<div class=bar><h2>المشتريات</h2><button class=o data-a=pu.new>+ فاتورة شراء</button><button class=g data-a=pu.csv>تصدير</button></div>${tabs}` + tbl([['#', p => p.no, 'n'], ['التاريخ', p => fD(p.d), 'n'], ['المورد', p => E(supOf(p.sup)?.name || '')], ['الأصناف', p => p.items.map(i => E(matOf(i.m)?.name) + ' ×' + i.q).join('، ')], ['الإجمالي', p => money(p.total), 'n'], ['المدفوع', p => money(p.paid), 'n'], ['المتبقي', p => money(p.total - p.paid), 'n'], ['', p => btn('pu.prt', p.id, '🖨', 'g')]], DB.purch.slice().reverse(), { empty: 'لا فواتير شراء' });
};
A['pu.tab'] = el => { S.pt = el.dataset.id; view() };
A['pu.csv'] = () => exportCSV('purchases', [['#', 'التاريخ', 'المورد', 'الإجمالي', 'المدفوع'], ...DB.purch.map(p => [p.no, fD(p.d), supOf(p.sup)?.name, p.total, p.paid])]);
A['pu.new'] = el => guard('inv', 'فاتورة شراء', () => {
  const M = act(DB.mats); if (!M.length) return toast('أضف خامة في المخزون الأول', 'w', 'inventory'); if (!act(DB.sups).length) return toast('أضف مورد الأول', 'w');
  const rowH = () => `<div class="bar pr" style="margin:3px 0"><select data-pm style="flex:1">${M.map(m => `<option value=${m.id}>${E(m.name)} (${E(m.unit)})</option>`).join('')}</select><input data-pq type=number step=any placeholder="الكمية" style="width:90px"><input data-pc type=number step=any placeholder="سعر الوحدة" style="width:100px"><button class="r s" data-a=pu.rr>✕</button></div>`;
  modal({
    t: 'فاتورة شراء', w: 1, b: `<div class=fm><div class=row><label>المورد<select name=sup>${sel(act(DB.sups)).map(([v, l]) => `<option value=${v} ${el?.dataset?.id == v ? 'selected' : ''}>${E(l)}</option>`).join('')}</select></label><label>التاريخ<input name=date type=date value="${ymd(Date.now())}"></label></div></div><div id=pil>${rowH()}</div><button class=g data-a=pu.ra>＋ صنف</button><div class=bar style="margin-top:8px"><b>الإجمالي:</b><span class=big id=put>0.00</span></div>
    <div class=fm><div class=row><label>المدفوع<input name=paid type=number step=any value=0></label><label>طريقة الدفع<select name=m><option value=cash>نقدي من الدرج</option><option value=other>من خارج الدرج</option></select></label></div><label>ملاحظات<input name=note></label></div>`,
    btns: [{
      t: 'حفظ الفاتورة', c: 'o', f: m => {
        const v = rd(m), items = $$('.pr', m).map(r => ({ m: $('[data-pm]', r).value, q: +$('[data-pq]', r).value, c: +$('[data-pc]', r).value })).filter(i => i.q > 0 && i.c >= 0); if (!items.length) { toast('أضف صنف بكمية وسعر', 'e'); return false }
        const total = R2(sum(items, i => i.q * i.c)); if (v.paid > total + .005) { toast('المدفوع أكبر من الإجمالي', 'e'); return false } if (v.paid > 0 && v.m == 'cash' && !openShiftOrAsk()) return false;
        items.forEach(i => { const x = matOf(i.m); x.cost = R2(((x.qty > 0 ? x.qty : 0) * x.cost + i.q * i.c) / ((x.qty > 0 ? x.qty : 0) + i.q)); x.qty = R2(x.qty + i.q); smvPush('m', x.id, i.q, 'purchase', 'فاتورة شراء') });
        const s = supOf(v.sup), no = (DB.purch.at(-1)?.no || 0) + 1; DB.purch.push({ id: uid(), no, d: parseYmd(v.date), sup: v.sup, items, total, paid: v.paid, note: v.note, by: S.user.name });
        s.bal = R2((s.bal || 0) + total - v.paid); DB.smov.push({ id: uid(), sup: v.sup, t: Date.now(), type: 'inv', amt: total, note: 'فاتورة #' + no, bal: s.bal });
        if (v.paid > 0) { DB.smov.push({ id: uid(), sup: v.sup, t: Date.now(), type: 'pay', amt: -v.paid, note: 'دفعة مع فاتورة #' + no, bal: s.bal }); if (v.m == 'cash') DB.tmov.push({ id: uid(), t: Date.now(), amt: -v.paid, note: 'مشتريات ' + s.name + ' #' + no, shift: DB.cur.id, by: S.user.name, kind: 'sup' }) }
        log('purchase', `#${no} ${s.name} ${total}`); toast('تم حفظ الفاتورة وتحديث المخزون', 's');
      }
    }],
    onOpen: m => { const upd = () => { $('#put', m).textContent = f2(sum($$('.pr', m), r => (+$('[data-pq]', r).value || 0) * (+$('[data-pc]', r).value || 0))) }; A['pu.ra'] = () => $('#pil', m).insertAdjacentHTML('beforeend', rowH()); A['pu.rr'] = e => { e.closest('.pr').remove(); upd() }; m.addEventListener('input', upd) }
  });
});
A['pu.prt'] = el => { const p = DB.purch.find(x => x.id == el.dataset.id); printDoc(`${hdrDoc()}<h3>فاتورة شراء #${p.no}</h3><div class=s>${E(supOf(p.sup)?.name)} — ${fD(p.d)}</div><table class=r><tr><th>الخامة<th class=n>الكمية<th class=n>السعر<th class=n>الإجمالي</tr>${p.items.map(i => `<tr><td>${E(matOf(i.m)?.name)}<td class=n>${i.q}<td class=n>${f2(i.c)}<td class=n>${f2(i.q * i.c)}`).join('')}</table><h3>الإجمالي ${f2(p.total)} — المدفوع ${f2(p.paid)}</h3>`, 'rep', { dialog: 1 }) };
A['pu.pay'] = el => { const s = supOf(el.dataset.id); guard('money', 'سداد لمورد', () => ask('سداد للمورد — ' + s.name + ' (المستحق ' + money(s.bal || 0) + ')', [['a', 'المبلغ', 'number'], ['m', 'من', 'sel', [['cash', 'الدرج'], ['other', 'خارج الدرج']]]], { a: s.bal }, v => { if (!(v.a > 0)) { toast('اكتب مبلغ', 'e'); return false } if (v.a > (s.bal || 0) + .005) { toast('المبلغ أكبر من المستحق', 'e'); return false } if (v.m == 'cash' && !openShiftOrAsk()) return false; s.bal = R2(s.bal - v.a); DB.smov.push({ id: uid(), sup: s.id, t: Date.now(), type: 'pay', amt: -v.a, note: 'سداد', bal: s.bal }); if (v.m == 'cash') DB.tmov.push({ id: uid(), t: Date.now(), amt: -v.a, note: 'سداد مورد ' + s.name, shift: DB.cur.id, by: S.user.name, kind: 'sup' }); log('supPay', `${s.name} ${v.a}`); toast('تم السداد', 's') }, { ok: 'سداد', c: 'o' })) };
A['pu.ret'] = el => { const s = supOf(el.dataset.id); guard('inv', 'مرتجع مشتريات', () => ask('مرتجع مشتريات — ' + s.name, [['m', 'الخامة', 'sel', sel(act(DB.mats))], ['q', 'الكمية', 'number'], ['c', 'سعر الوحدة', 'number'], ['why', 'السبب']], {}, v => { if (!(v.q > 0)) { toast('اكتب الكمية', 'e'); return false } const x = matOf(v.m); x.qty = R2(x.qty - v.q); smvPush('m', x.id, -v.q, 'ret', 'مرتجع لـ ' + s.name); const a = R2(v.q * v.c); s.bal = R2((s.bal || 0) - a); DB.smov.push({ id: uid(), sup: s.id, t: Date.now(), type: 'ret', amt: -a, note: 'مرتجع ' + x.name, bal: s.bal }); log('purchRet', `${s.name} ${a}`) })) };
A['pu.stmt'] = el => { const s = supOf(el.dataset.id); printDoc(`${hdrDoc()}<h3>كشف حساب مورد — ${E(s.name)}</h3><table class=r><tr><th>التاريخ<th>البيان<th class=n>مدين<th class=n>دائن<th class=n>الرصيد</tr>${DB.smov.filter(x => x.sup == s.id).map(x => `<tr><td>${fD(x.t)}<td>${E(x.note)}<td class=n>${x.amt < 0 ? f2(-x.amt) : ''}<td class=n>${x.amt > 0 ? f2(x.amt) : ''}<td class=n>${f2(x.bal)}`).join('')}</table><h3>المستحق: ${f2(s.bal || 0)}</h3>`, 'rep', { dialog: 1 }) };

// ====================== Expenses & Treasury ======================
PG.expenses = () => {
  const [a, b] = rangeOf('rge'), L = DB.exps.filter(e => !e.del && e.t >= a && e.t < b).sort((x, y) => y.t - x.t);
  return `<div class=bar><h2>المصروفات</h2><button data-a=ex.add>+ مصروف</button><button class=g data-a=ex.cats>البنود</button><button class=g data-a=go data-h=treasury>الخزنة</button></div>${rangeBar('rge')}` + tbl([['التاريخ', e => fDT(e.t), 'n'], ['البند', e => E(e.cat)], ['المبلغ', e => money(e.amount), 'n'], ['الطريقة', e => e.method == 'cash' ? 'درج' : 'خارج الدرج'], ['ملاحظة', e => E(e.note)], ['المستخدم', e => E(e.by)], ['', e => btn('ex.del', e.id, 'حذف', 'r')]], L, { foot: ['', 'الإجمالي', money(sum(L, 'amount')), '', '', '', ''], empty: 'لا مصروفات' });
};
A['ex.add'] = () => guard('money', 'تسجيل مصروف', () => ask('مصروف جديد', [['cat', 'البند', 'sel', act(DB.expc).map(c => [c.name, c.name])], ['amount', 'المبلغ', 'number'], ['date', 'التاريخ', 'date'], ['method', 'الدفع من', 'sel', [['cash', 'الدرج (يخصم من الوردية)'], ['other', 'خارج الدرج']]], ['note', 'ملاحظة']], { date: ymd(Date.now()), method: 'cash' }, v => {
  if (!(v.amount > 0)) { toast('اكتب المبلغ', 'e'); return false } if (v.method == 'cash' && !openShiftOrAsk()) return false;
  const t = v.date == ymd(Date.now()) ? Date.now() : parseYmd(v.date) + 12 * 36e5; DB.exps.push({ id: uid(), cat: v.cat, amount: v.amount, t, method: v.method, note: v.note, shift: DB.cur?.id || null, by: S.user.name }); log('expense', `${v.cat} ${v.amount}`); toast('تم التسجيل', 's');
}, { ok: 'تسجيل', c: 'o' }));
A['ex.del'] = el => guard('delete', 'حذف مصروف', () => confirmBox('حذف المصروف؟', () => { const e = DB.exps.find(x => x.id == el.dataset.id); e.del = 1; log('expenseDel', `${e.cat} ${e.amount}`) }, { danger: 1, ok: 'حذف' }));
A['ex.cats'] = () => modal({ t: 'بنود المصروفات', b: crudPage('expc'), w: 0 });
function cashMoves(a, b) {
  const M = [];
  paidIn(a, b).forEach(o => { const c = sum((o.pays || []).filter(p => p.m == 'cash'), 'a'); if (c) M.push({ t: o.paidAt, k: 'مبيعات نقدي', note: 'فاتورة #' + o.no, amt: c }) });
  DB.cmov.filter(x => x.t >= a && x.t < b && x.type == 'pay' && x.m == 'cash').forEach(x => M.push({ t: x.t, k: 'تحصيل آجل', note: custOf(x.cu)?.name || '', amt: -x.amt }));
  DB.exps.filter(x => !x.del && x.t >= a && x.t < b && x.method == 'cash').forEach(x => M.push({ t: x.t, k: 'مصروف', note: x.cat + ' ' + (x.note || ''), amt: -x.amount }));
  DB.refunds.filter(x => x.t >= a && x.t < b && x.m == 'cash').forEach(x => M.push({ t: x.t, k: 'مرتجع', note: 'فاتورة #' + x.onum, amt: -x.amt }));
  DB.tmov.filter(x => x.t >= a && x.t < b).forEach(x => M.push({ t: x.t, k: { dep: 'إيداع', wd: 'سحب', sup: 'مورد', pre: 'عربون جلسة' }[x.kind] || (x.amt > 0 ? 'إيداع' : 'سحب'), note: x.note, amt: x.amt }));
  return M.sort((x, y) => x.t - y.t);
}
PG.treasury = () => {
  const [a, b] = rangeOf('rgt'), M = cashMoves(a, b), inn = sum(M.filter(x => x.amt > 0), 'amt'), out = -sum(M.filter(x => x.amt < 0), 'amt'), bal = sum(cashMoves(0, 9e15), 'amt');
  return `<div class=bar><h2>الخزنة</h2><button class=o data-a=tr.dep>إيداع</button><button class=r data-a=tr.wd>سحب</button><button class=g data-a=tr.print>🖨 طباعة</button><button class=g data-a=go data-h=expenses>المصروفات</button></div>${rangeBar('rgt')}
  <div class=grid><div class=card><div class=kpi>داخل</div><div class=big style="color:var(--g)">${money(inn)}</div></div><div class=card><div class=kpi>خارج</div><div class=big style="color:var(--r)">${money(out)}</div></div><div class=card><div class=kpi>صافي الفترة</div><div class=big>${money(inn - out)}</div></div><div class=card><div class=kpi>رصيد الخزنة الحالي</div><div class=big style="color:var(--ac)">${money(bal)}</div></div></div><h3>الحركات</h3>` +
    tbl([['الوقت', x => fDT(x.t), 'n'], ['النوع', x => x.k], ['البيان', x => E(x.note)], ['المبلغ', x => `<span style="color:var(--${x.amt < 0 ? 'r' : 'g'})">${money(x.amt)}</span>`, 'n']], M.slice().reverse(), { empty: 'لا حركات' });
};
A['tr.print'] = () => { const [a, b] = rangeOf('rgt'), M = cashMoves(a, b); printDoc(`${hdrDoc()}<h3>كشف الخزنة</h3><div class=s>${fD(a)} — ${fD(b - 1)}</div><table class=r><tr><th>الوقت<th>النوع<th>البيان<th class=n>المبلغ</tr>${M.map(x => `<tr><td>${fDT(x.t)}<td>${x.k}<td>${E(x.note)}<td class=n>${f2(x.amt)}`).join('')}</table><h3>الصافي: ${f2(sum(M, 'amt'))}</h3>`, 'rep', { dialog: 1 }) };
const trMove = sg => guard('money', sg > 0 ? 'إيداع بالخزنة' : 'سحب من الخزنة', who => ask(sg > 0 ? 'إيداع' : 'سحب', [['a', 'المبلغ', 'number'], ['n', 'البيان']], {}, v => { if (!(v.a > 0)) { toast('اكتب المبلغ', 'e'); return false } if (!openShiftOrAsk()) return false; DB.tmov.push({ id: uid(), t: Date.now(), amt: sg * v.a, note: v.n || (sg > 0 ? 'إيداع' : 'سحب'), shift: DB.cur.id, by: who, kind: sg > 0 ? 'dep' : 'wd' }); log('treasury', sg * v.a, who) }, { ok: 'تأكيد' }));
A['tr.dep'] = () => trMove(1); A['tr.wd'] = () => trMove(-1);

// ====================== Staff ======================
PG.staff = () => {
  const tab = S.sft ||= 'emp';
  const tabs = `<div class=tabs>${[['emp', 'الموظفين'], ['att', 'الحضور'], ['adv', 'سلف وخصومات'], ['pay', 'الرواتب'], ['perf', 'أداء الكاشير']].map(([k, l]) => `<button class="${tab == k ? 'o' : 'g'}" data-a=sf.tab data-id=${k}>${l}</button>`).join('')}</div>`;
  const head = `<div class=bar><h2>الموظفين</h2></div>${tabs}`;
  if (tab == 'emp') return head + crudPage('emps');
  if (tab == 'att') { const t0 = today(), rec = e => DB.att.find(a => a.emp == e.id && !a.out); return head + tbl([['الموظف', e => E(e.name)], ['الحالة', e => rec(e) ? tag('حاضر منذ ' + fT(rec(e).in), 'g') : tag('غير موجود', 'r')], ['اليوم', e => durTxt(sum(DB.att.filter(a => a.emp == e.id && a.in >= t0), a => ((a.out || Date.now()) - a.in) / 6e4))], ['', e => rec(e) ? btn('sf.out', e.id, 'انصراف', 'w') : btn('sf.in', e.id, 'حضور', 'o')]], act(DB.emps)) + `<h3>السجل</h3>` + tbl([['الموظف', a => E(DB.emps.find(e => e.id == a.emp)?.name)], ['حضور', a => fDT(a.in), 'n'], ['انصراف', a => a.out ? fDT(a.out) : '—', 'n'], ['المدة', a => durTxt(((a.out || Date.now()) - a.in) / 6e4), 'n'], ['', a => btn('sf.edit', a.id, 'تعديل', 'g')]], DB.att.slice(-60).reverse(), { empty: 'لا سجل' }); }
  if (tab == 'adv') return head + `<div class=bar><button data-a=sf.advadd>+ سلفة / خصم / مكافأة</button></div>` + tbl([['التاريخ', x => fDT(x.t), 'n'], ['الموظف', x => E(DB.emps.find(e => e.id == x.emp)?.name)], ['النوع', x => ({ adv: 'سلفة', ded: 'خصم', bon: 'مكافأة' })[x.type]], ['المبلغ', x => money(x.amt), 'n'], ['ملاحظة', x => E(x.note)]], DB.adv.slice().reverse(), { empty: 'لا بيانات' });
  if (tab == 'pay') { const mo = S.pm ||= new Date().toISOString().slice(0, 7), P = payroll(mo); return head + `<div class=bar><input type=month value="${mo}" data-i=pmo><button class=g data-a=sf.pprint>🖨 طباعة</button></div>` + tbl([['الموظف', r => E(r.e.name)], ['المرتب', r => money(r.e.salary), 'n'], ['سلف', r => money(r.adv), 'n'], ['خصومات', r => money(r.ded), 'n'], ['مكافآت', r => money(r.bon), 'n'], ['الصافي', r => `<b>${money(r.net)}</b>`, 'n']], P, { foot: ['الإجمالي', money(sum(P, r => r.e.salary)), money(sum(P, 'adv')), money(sum(P, 'ded')), money(sum(P, 'bon')), money(sum(P, 'net'))] }) }
  const [a, b] = rangeOf('rgsf'), os = paidIn(a, b);
  return head + rangeBar('rgsf') + tbl([['المستخدم', u => E(u.name)], ['الدور', u => ROLES[u.role]], ['الفواتير', u => os.filter(o => o.uid == u.id).length, 'n'], ['المبيعات', u => money(sum(os.filter(o => o.uid == u.id), o => T(o).total)), 'n'], ['الخصومات', u => money(sum(os.filter(o => o.uid == u.id), o => T(o).d)), 'n'], ['الإلغاءات', u => DB.log.filter(l => l.t >= a && l.t < b && l.u == u.name && (l.a == 'void' || l.a == 'cancel')).length, 'n'], ['الهدايا', u => DB.log.filter(l => l.t >= a && l.t < b && l.u == u.name && l.a == 'gift').length, 'n'], ['المرتجعات', u => money(sum(DB.refunds.filter(r => r.t >= a && r.t < b && r.uid == u.id), 'amt')), 'n']], act(DB.users));
};
function payroll(mo) { const a = parseYmd(mo + '-01'), d = new Date(a); d.setMonth(d.getMonth() + 1); const b = d.getTime(); return act(DB.emps).map(e => { const x = DB.adv.filter(z => z.emp == e.id && z.t >= a && z.t < b), adv = sum(x.filter(z => z.type == 'adv'), 'amt'), ded = sum(x.filter(z => z.type == 'ded'), 'amt'), bon = sum(x.filter(z => z.type == 'bon'), 'amt'); return { e, adv, ded, bon, net: R2(e.salary - adv - ded + bon) } }) }
A['sf.tab'] = el => { S.sft = el.dataset.id; view() }; I.pmo = el => { S.pm = el.value; view() };
A['sf.pprint'] = () => { const mo = S.pm, P = payroll(mo); printDoc(`${hdrDoc()}<h3>كشف مرتبات ${mo}</h3><table class=r><tr><th>الموظف<th class=n>المرتب<th class=n>سلف<th class=n>خصومات<th class=n>مكافآت<th class=n>الصافي</tr>${P.map(r => `<tr><td>${E(r.e.name)}<td class=n>${f2(r.e.salary)}<td class=n>${f2(r.adv)}<td class=n>${f2(r.ded)}<td class=n>${f2(r.bon)}<td class=n><b>${f2(r.net)}</b>`).join('')}</table>`, 'rep', { dialog: 1 }) };
A['sf.in'] = el => { DB.att.push({ id: uid(), emp: el.dataset.id, in: Date.now(), out: null }); view() };
A['sf.out'] = el => { DB.att.find(a => a.emp == el.dataset.id && !a.out).out = Date.now(); view() };
A['sf.edit'] = el => { const a = DB.att.find(x => x.id == el.dataset.id), f = t => t ? new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : ''; guard('staff', 'تعديل الحضور', () => ask('تعديل الحضور', [['in', 'حضور', 'datetime-local'], ['out', 'انصراف', 'datetime-local']], { in: f(a.in), out: f(a.out) }, v => { a.in = new Date(v.in).getTime(); a.out = v.out ? new Date(v.out).getTime() : null; log('attEdit', a.id) })) };
A['sf.advadd'] = () => guard('staff', 'سلفة / خصم', () => ask('سلفة / خصم / مكافأة', [['emp', 'الموظف', 'sel', sel(act(DB.emps))], ['type', 'النوع', 'sel', [['adv', 'سلفة'], ['ded', 'خصم'], ['bon', 'مكافأة']]], ['amt', 'المبلغ', 'number'], ['note', 'ملاحظة']], {}, v => { if (!(v.amt > 0)) { toast('اكتب المبلغ', 'e'); return false } DB.adv.push({ id: uid(), t: Date.now(), ...v }); log('staffAdv', `${v.type} ${v.amt}`) }));

// ====================== Audit log ======================
PG.audit = () => { const [a, b] = rangeOf('rgl'), L = DB.log.filter(l => l.t >= a && l.t < b).slice().reverse().slice(0, 500); return `<div class=bar><h2>سجل العمليات (Audit)</h2></div>${rangeBar('rgl')}` + tbl([['الوقت', l => fDT(l.t), 'n'], ['المستخدم', l => E(l.u)], ['العملية', l => E(l.a)], ['التفاصيل', l => E(l.x)], ['موافقة', l => E(l.ov)]], L, { empty: 'لا عمليات' }) };
