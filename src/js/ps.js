'use strict';
// ====================== PlayStation engine ======================
// A session is a list of SEGMENTS. Each segment freezes (controllers, rate, device) when it starts, so
//   - moving device / changing controllers / editing device rates never re-prices time already played,
//   - single-player time and multi-player time are billed separately, each at its own rate,
//   - rounding (15/30/60 min, minimum, grace) is applied ONCE on the total — not on every pause.
const ctlLabel = c => c == 1 ? 'فردي' : c == 2 ? 'زوجي' : c + ' دراعات';
const rateFor = (d, ctl) => R2((ctl > 1 ? d.rateM : d.rate) + (+DB.rooms.find(z => z.id == d.room)?.fee || 0));
const sessOf = id => DB.sess.find(s => s.id == id);
const psEv = (s, ev) => (s.hist ||= []).push({ t: Date.now(), ev });
function psOpenSeg(s) { const d = devOf(s.dev); s.rate = rateFor(d, s.ctl); s.mark = Date.now() }
function psCloseSeg(s) { if (s.mark) { s.segs.push({ c: s.ctl, ms: Date.now() - s.mark, rate: s.rate, dev: s.dev }); s.mark = null } }
const psSegs = (s, now = Date.now()) => s.mark ? [...s.segs, { c: s.ctl, ms: now - s.mark, rate: s.rate, dev: s.dev }] : s.segs;
const psMs = (s, now) => sum(psSegs(s, now), 'ms');

function psCost(s, now = Date.now()) {
  const st = DB.s, d = devOf(s.dev), segs = psSegs(s, now), map = new Map();
  segs.forEach(g => { const k = g.c + '|' + g.rate + '|' + g.dev, r = map.get(k) || { c: g.c, rate: g.rate, dev: g.dev, ms: 0 }; r.ms += g.ms; map.set(k, r) });
  const rows = [...map.values()].map(r => ({ ...r, min: r.ms / 60000, l: ctlLabel(r.c) + (devOf(r.dev)?.id != s.dev0 && s.dev0 && r.dev != s.dev0 ? ' (' + (devOf(r.dev)?.name || '') + ')' : '') }));
  const M = sum(rows, 'min'), lastRate = segs.length ? segs[segs.length - 1].rate : rateFor(d, s.ctl);
  let lines = [], total = 0, B = 0;
  if (M < 1e-4) return { M: 0, B: 0, rows: [], lines: [], total: 0, ms: 0 };
  if (!s.pk && st.psGrace > 0 && M <= st.psGrace) return { M, B: 0, ms: sum(rows, 'ms'), rows, lines: rows.map(r => ({ l: r.l + ' — سماح', min: r.min, rate: r.rate, amt: 0, ms: r.ms })), total: 0, grace: 1 };
  const r = +st.psR || 1; B = r > 1 ? Math.ceil(M / r - 1e-6) * r : M; if (st.psMin) B = Math.max(B, +st.psMin);
  if (s.pk) {
    const over = Math.max(0, B - s.pk.min);
    lines.push({ l: 'باقة ' + s.pk.name + ' (' + durTxt(s.pk.min) + ')', min: Math.min(B, s.pk.min), rate: 0, amt: s.pk.price, ms: 0 });
    rows.forEach(x => lines.push({ l: x.l + ' (مدة اللعب)', min: x.min, rate: x.rate, amt: 0, ms: x.ms, info: 1 }));
    if (over > 0) lines.push({ l: 'وقت إضافي', min: over, rate: lastRate, amt: over * lastRate / 60, ms: over * 6e4 });
    total = s.pk.price + over * lastRate / 60;
  } else {
    rows.forEach(x => lines.push({ l: x.l, min: x.min, rate: x.rate, amt: x.min * x.rate / 60, ms: x.ms }));
    const extra = B - M; if (extra > 0.001) lines.push({ l: (r > 1 && B > Math.ceil(M / r - 1e-6) * r) || r <= 1 ? 'حد أدنى للمدة' : 'تقريب الوقت', min: extra, rate: lastRate, amt: extra * lastRate / 60, ms: extra * 6e4 });
    total = sum(lines, 'amt');
    if (d?.min > 0 && total < d.min) { lines.push({ l: 'حد أدنى للحساب', min: 0, rate: 0, amt: d.min - total, ms: 0 }); total = d.min }
  }
  total = R2(total);
  // make the displayed lines add up exactly to the total (cents)
  const billed = lines.filter(x => !x.info); billed.forEach(x => x.amt = R2(x.amt));
  const diff = R2(total - sum(billed, 'amt')); if (billed.length && diff) billed[billed.length - 1].amt = R2(billed[billed.length - 1].amt + diff);
  return { M, B, ms: sum(rows, 'ms'), rows, lines, total };
}

// ---------- lifecycle ----------
function psStartModal(did) {
  const d = devOf(did), pk = act(DB.pkgs).filter(p => !p.dtype || p.dtype == d.type);
  modal({
    t: 'بدء جلسة — ' + E(d.name), b: form([
      ['mode', 'نظام الحساب', 'sel', [['open', 'وقت مفتوح'], ['fixed', 'وقت محدد (عد تنازلي)'], ['pkg', 'باقة']]], ['fix', 'الدقائق (للوقت المحدد)', 'number'],
      ['pk', 'الباقة', 'sel', [['', '—'], ...pk.map(p => [p.id, `${p.name} (${p.min}د = ${p.price})`])]],
      ['ctl', 'عدد الدراعات', 'sel', [[1, `فردي — ${rateFor(d, 1)}/س`], [2, `زوجي — ${rateFor(d, 2)}/س`], [3, `3 دراعات — ${rateFor(d, 3)}/س`], [4, `4 دراعات — ${rateFor(d, 4)}/س`]]],
      ['cu', 'العميل / العضو', 'sel', [['', 'بدون'], ...act(DB.custs).map(c => [c.id, c.name + (c.phone ? ' — ' + c.phone : '')])]], ['cn', 'اسم حر (اختياري)'], ['pre', 'مدفوع مقدماً (اختياري)', 'number']], { fix: 60 }),
    btns: [{
      t: 'بدء', c: 'o', f: m => {
        const v = rd(m), p = v.mode == 'pkg' ? DB.pkgs.find(x => x.id == v.pk) : null;
        if (v.mode == 'pkg' && !p) { toast('اختر باقة', 'e'); return false } if (v.mode == 'fixed' && !(v.fix > 0)) { toast('اكتب الدقائق', 'e'); return false }
        if (!openShiftOrAsk()) return false;
        const s = { id: uid(), dev: did, dev0: did, mode: p ? 'pkg' : v.mode, fix: p ? p.min : v.fix, pk: p ? { name: p.name, min: p.min, price: p.price } : null, ctl: +v.ctl, cu: v.cu || null, cn: v.cn, segs: [], mark: null, st: Date.now(), end: null, oid: null, prepaid: Math.max(0, v.pre || 0), hist: [] };
        psOpenSeg(s); psEv(s, 'بدء — ' + ctlLabel(s.ctl)); DB.sess.push(s);
        if (s.prepaid) DB.tmov.push({ id: uid(), t: Date.now(), amt: s.prepaid, note: 'عربون جلسة ' + d.name, shift: DB.cur.id, by: S.user.name, kind: 'pre' });
        toast('بدأت الجلسة', 's');
      }
    }]
  });
}
A['ps.start'] = el => psStartModal(el.dataset.id);
A['ps.pause'] = el => { const s = sessOf(el.dataset.id); if (s.mark) { psCloseSeg(s); psEv(s, 'إيقاف مؤقت') } else { psOpenSeg(s); psEv(s, 'استكمال') } view() };
A['ps.ctl'] = el => {
  const s = sessOf(el.dataset.id), d = devOf(s.dev);
  ask('تغيير عدد الدراعات', [['c', 'الدراعات', 'sel', [[1, `فردي — ${rateFor(d, 1)}/س`], [2, `زوجي — ${rateFor(d, 2)}/س`], [3, `3 دراعات — ${rateFor(d, 3)}/س`], [4, `4 دراعات — ${rateFor(d, 4)}/س`]]]], { c: s.ctl }, v => {
    if (+v.c == s.ctl) return;
    const run = !!s.mark, before = psCost(s); psCloseSeg(s); s.ctl = +v.c; if (run) psOpenSeg(s); psEv(s, `تغيير إلى ${ctlLabel(s.ctl)}`);
    toast(`${before.lines.map(l => `${l.l} ${durTxt(l.min)} = ${f2(l.amt)}`).join(' | ')} — من الآن: ${ctlLabel(s.ctl)} ${rateFor(d, s.ctl)}/س`, 's');
  }, { ok: 'تغيير' });
};
A['ps.move'] = el => {
  const s = sessOf(el.dataset.id), f = act(DB.devs).filter(d => !DB.sess.some(x => x.dev == d.id));
  if (!f.length) return toast('مفيش جهاز فاضي', 'w');
  ask('نقل لجهاز آخر', [['d', 'الجهاز', 'sel', f.map(d => [d.id, (DB.rooms.find(r => r.id == d.room)?.name || '') + ' - ' + d.name + ' (' + rateFor(d, s.ctl) + '/س)'])]], 0, v => {
    const run = !!s.mark, from = devOf(s.dev).name; psCloseSeg(s); s.dev = v.d; if (run) psOpenSeg(s); psEv(s, `نقل من ${from} إلى ${devOf(v.d).name}`); toast('تم النقل — الوقت اللي فات محتفظ بسعره');
  }, { ok: 'نقل' });
};
const psAdd = (s, n) => { s.fix += n; s.w5 = 0; s.al = 0; psEv(s, `تمديد ${n} دقيقة`); renderAlarm(); toast('تم التمديد ' + n + ' دقيقة', 's'); view() };
A['ps.ext'] = el => { const s = sessOf(el.dataset.id); modal({ t: 'تمديد الوقت', b: `<div class=bar>${[15, 30, 60].map(n => `<button data-a=ps.extn data-id=${s.id} data-n=${n}>+${n} د</button>`).join('')}</div><div class=fm><label>مخصص (دقائق)<input id=exn type=number></label></div>`, btns: [{ t: 'تمديد', f: () => { const n = +$('#exn').value; if (!(n > 0)) return false; psAdd(s, n); } }] }) };
A['ps.extn'] = el => { cm(); psAdd(sessOf(el.dataset.id), +el.dataset.n) };
A['ps.cu'] = el => { const s = sessOf(el.dataset.id); ask('العميل', [['cu', 'العميل', 'sel', [['', 'بدون'], ...act(DB.custs).map(c => [c.id, c.name])]], ['cn', 'اسم حر']], s, v => { s.cu = v.cu || null; s.cn = v.cn }) };

// end -> breakdown -> POS payment
A['ps.end'] = el => {
  const s = sessOf(el.dataset.id), d = devOf(s.dev), wasRun = !!s.mark; psCloseSeg(s); const end = Date.now(), c = psCost(s, end), o = s.oid && ord(s.oid);
  const items = o ? o.items.filter(i => !i.void && !i.time) : [];
  modal({
    t: 'إنهاء — ' + E(d.name), w: 1, b: `<div class=ps-r><div class=row><span>بدأ</span><b>${fDT(s.st)}</b></div><div class=row><span>انتهى</span><b>${fDT(end)}</b></div><div class=row><span>مدة اللعب الفعلية</span><b>${durTxt(c.M)} (${hms(c.ms)})</b></div>${s.cu || s.cn ? `<div class=row><span>العميل</span><b>${E(custOf(s.cu)?.name || s.cn)}</b></div>` : ''}</div>
    ${tbl([['البند', l => E(l.l)], ['المدة', l => l.info ? '' : durTxt(l.min), 'n'], ['سعر الساعة', l => l.rate ? l.rate : '', 'n'], ['المبلغ', l => l.info ? '' : f2(l.amt), 'n']], c.lines, { foot: ['تكلفة الوقت', '', '', money(c.total)] })}
    ${items.length ? `<h3>المشروبات والطلبات</h3>${tbl([['الصنف', i => E(i.name)], ['الكمية', i => i.qty, 'n'], ['المبلغ', i => f2(lineAmt(i)), 'n']], items)}` : ''}${s.prepaid ? `<p>مدفوع مقدماً: <b>${money(s.prepaid)}</b></p>` : ''}`,
    btns: [{ t: 'تأكيد والانتقال للدفع', c: 'o', f: () => { S.mcb = null; cm(); s.end = end; psEv(s, 'إنهاء'); const p = P(); p.type = 'ps'; p.sid = s.id; p.tid = null; p.oid = null; const ord0 = s.oid && ord(s.oid); if (ord0 && ord0.st == 'open') p.oid = ord0.id; const oo = curOrd() || mkOrder(); if (!oo) { s.end = null; return false } oo.items = oo.items.filter(i => !i.time); oo.items.unshift({ id: uid(), pid: 'time', time: 1, name: 'وقت لعب — ' + d.name, price: c.total, qty: 1, cost: 0, sent: 1, st: 'served', stn: 'none', meta: { dev: d.name, st: s.st, end, min: c.B || c.M, rows: c.lines.filter(l => !l.info).map(l => ({ l: l.l, min: l.min, rate: l.rate, amt: l.amt })) } }); go('pos'); return false } }]
  });
  S.mcb = () => { if (wasRun && !s.end) { psOpenSeg(s) } }; // closing without confirming resumes the timer
};
A['ps.resume'] = el => { const s = sessOf(el.dataset.id), o = s.oid && ord(s.oid); if (o && o.st == 'open') o.items = o.items.filter(i => !i.time); s.end = null; psOpenSeg(s); psEv(s, 'استكمال بعد إنهاء'); toast('رجعت الجلسة تعد'); view() };
function psOrderCancelled(o) { // order voided: free the session (keeps played time, paused) — fixes the stuck-device bug
  const s = DB.sess.find(x => x.id == o.sid); if (!s) return; s.oid = null; if (s.end) { s.end = null; psEv(s, 'إلغاء الفاتورة — الجلسة موقوفة مؤقتاً') } toast('الجلسة رجعت موقوفة مؤقتاً — استكمل أو أنهِ من جديد', 'w');
}
A['ps.free'] = el => guard('ps', 'تحرير جهاز بدون محاسبة', who => needReason('سبب التحرير بدون محاسبة', why => { const s = sessOf(el.dataset.id); psCloseSeg(s); log('psFree', `${devOf(s.dev).name} ${durTxt(psCost(s).M)} — ${why}`, who); DB.sess = DB.sess.filter(x => x !== s); view() }));
function psComplete(s, o) { // called when the order is paid
  const tl = o.items.filter(i => i.time && !i.void), amt = sum(tl, lineAmt), m = tl[0]?.meta || {}, c = psCost(s, s.end || Date.now());
  DB.psh.push({ id: uid(), dev: s.dev0 || s.dev, dev2: s.dev, dn: m.dev || devOf(s.dev)?.name, st: s.st, end: s.end || Date.now(), min: m.min ?? c.B, played: c.M, amt: R2(amt), rows: m.rows || [], oid: o.id, onum: o.no, cu: s.cu, cn: s.cn, shift: DB.cur?.id, pk: s.pk?.name || '', hist: s.hist || [], ctlMax: Math.max(1, ...(s.segs.map(g => g.c))) });
  DB.sess = DB.sess.filter(x => x !== s);
}

// ---------- global ticker: alarms work on every page ----------
let ALM = [], _alT = 0;
function psTick() {
  const now = Date.now(); let changed = false;
  DB.sess.forEach(s => {
    if (!s.mark || s.mode == 'open' || s.end) return;
    const rem = s.fix * 6e4 - psMs(s, now);
    if (rem <= 3e5 && rem > 0 && !s.w5) { s.w5 = 1; toast(`${devOf(s.dev).name} — باقي 5 دقايق`, 'w'); beep(1) }
    if (rem <= 0 && !s.al) { s.al = 1; ALM.push(s.id); changed = true }
  });
  if (changed) renderAlarm();
}
function renderAlarm() {
  ALM = ALM.filter(id => { const s = sessOf(id); return s && s.al == 1 });
  let el = $('#alm');
  const h = $('#hal'); if (h) { h.style.display = ALM.length ? '' : 'none'; h.classList.toggle('alarm-on', !!ALM.length) }
  if (!ALM.length) { el?.remove(); clearInterval(_alT); _alT = 0; return }
  if (!el) { el = document.createElement('div'); el.id = 'alm'; el.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:80;background:#7f1d1d;border:2px solid #ef4444;border-radius:16px;padding:14px 18px;box-shadow:0 20px 60px #000c;min-width:360px;color:#fff'; document.body.append(el) }
  el.innerHTML = `<b style="font-size:1.1rem">⏰ انتهى الوقت</b>${ALM.map(id => { const s = sessOf(id), d = devOf(s.dev); return `<div class=bar style="margin:8px 0 0"><b>${E(d.name)}</b><span class=sp></span>${[15, 30, 60].map(n => `<button class=s data-a=ps.extq data-id=${id} data-n=${n}>+${n}</button>`).join('')}<button class="o s" data-a=ps.endq data-id=${id}>إنهاء وحساب</button><button class="g s" data-a=ps.ign data-id=${id}>تجاهل</button></div>` }).join('')}`;
  if (!_alT) { beep(2); _alT = setInterval(() => beep(2), 1800) }
}
A['ps.extq'] = el => { const s = sessOf(el.dataset.id), n = +el.dataset.n; s.fix += n; s.al = 0; s.w5 = 0; psEv(s, `تمديد ${n} دقيقة`); renderAlarm(); view() };
A['ps.ign'] = el => { sessOf(el.dataset.id).al = 2; renderAlarm() };
A['ps.endq'] = el => { sessOf(el.dataset.id).al = 2; renderAlarm(); go('ps'); setTimeout(() => A['ps.end']({ dataset: { id: el.dataset.id } }), 50) };
function beep(kind = 1) {
  try { const a = beep.ctx ||= new AudioContext(), t = a.currentTime; [kind == 2 ? [880, 0] : [660, 0], [kind == 2 ? 660 : 880, .18]].forEach(([f, d]) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; o.type = 'square'; g.gain.setValueAtTime(.12, t + d); g.gain.exponentialRampToValueAtTime(.001, t + d + .16); o.connect(g).connect(a.destination); o.start(t + d); o.stop(t + d + .17) }) } catch { }
}

// ---------- UI ----------
const psBreak = s => {
  const c = psCost(s), rem = s.mode != 'open' ? s.fix * 6e4 - psMs(s) : null;
  return `${c.lines.filter(l => !l.info).map(l => `<div class=row><span>${E(l.l)} <b>${hms(l.ms || l.min * 6e4)}</b>${l.rate ? ' × ' + l.rate + '/س' : ''}</span><span><b>${f2(l.amt)}</b></span></div>`).join('')}${rem !== null ? `<div class=row><span>${rem >= 0 ? 'متبقي' : 'تجاوز'}</span><b style="color:${rem >= 0 ? 'var(--g)' : 'var(--r)'}">${hms(Math.abs(rem))}</b></div>` : ''}`;
};
function dcard(d) {
  const s = DB.sess.find(x => x.dev == d.id);
  if (!s) return `<div class=card><div class=bar style="margin:0"><b>${E(d.name)}</b><small>${E(d.type || '')}</small></div><div class=mut style="margin:8px 0">فاضي</div><div class=ps-r><div class=row><span>فردي</span><b>${rateFor(d, 1)}/س</b></div><div class=row><span>زوجي+</span><b>${rateFor(d, 2)}/س</b></div></div><button class=o data-a=ps.start data-id=${d.id} style="width:100%">▶ بدء</button></div>`;
  const c = psCost(s), late = s.mode != 'open' && !s.end && s.fix * 6e4 - psMs(s) <= 0, o = s.oid && ord(s.oid), its = o ? sum(o.items.filter(i => !i.void && !i.time), lineAmt) : 0;
  return `<div class="card ${s.end ? 'on' : late ? 'busy pulse' : !s.mark ? 'amb' : ''}" data-s="${s.id}"><div class=bar style="margin:0"><b>${E(d.name)}</b><span class="tag b">${ctlLabel(s.ctl)}</span>${!s.mark && !s.end ? tag('موقوف', 'w') : ''}${s.end ? tag('بانتظار الدفع', 'g') : ''}<span class=sp></span>${s.mode == 'pkg' ? tag('باقة', 'b') : s.mode == 'fixed' ? tag('محدد', 'b') : ''}</div>
  ${s.cu || s.cn ? `<small>👤 ${E(custOf(s.cu)?.name || s.cn)}</small>` : ''}<div class="big tm" data-tm>${hms(psMs(s))}</div><div class=ps-r data-bk>${psBreak(s)}</div>
  <div class="row bar" style="margin:4px 0"><span>وقت اللعب:</span><b class="tm" data-cost>${money(c.total)}</b></div>${its ? `<div class="ps-r"><div class=row><span>طلبات</span><b>${money(its)}</b></div></div>` : ''}
  <div class=bar>${s.end ? `<button class="o" data-a=pos.sess data-id=${s.id}>💰 دفع</button><button class=g data-a=ps.resume data-id=${s.id}>استكمال اللعب</button>` : `<button class=w data-a=ps.pause data-id=${s.id}>${s.mark ? '⏸ إيقاف' : '▶ استكمال'}</button><button data-a=pos.sess data-id=${s.id}>🍹 طلبات</button><button class=g data-a=ps.move data-id=${s.id}>نقل</button><button class=g data-a=ps.ctl data-id=${s.id}>🎮 دراعات</button><button class=g data-a=ps.cu data-id=${s.id}>👤</button>${s.mode != 'open' ? `<button class=g data-a=ps.ext data-id=${s.id}>+ وقت</button>` : ''}<button class=r data-a=ps.end data-id=${s.id}>⏹ إنهاء وحساب</button>`}</div>${can('ps') ? `<div style="text-align:left"><button class="g s" data-a=ps.free data-id=${s.id}>تحرير بدون محاسبة</button></div>` : ''}</div>`;
}
function psUpd() { // live refresh each second without re-rendering the page
  $$('[data-s]').forEach(el => { const s = sessOf(el.dataset.s); if (!s) return; const t = $('[data-tm]', el); if (t) t.textContent = hms(psMs(s)); const b = $('[data-bk]', el); if (b) b.innerHTML = psBreak(s); const c = $('[data-cost]', el); if (c) c.textContent = money(psCost(s).total) });
}
const PSTABS = [['dev', 'الأجهزة'], ['pk', 'الباقات'], ['mem', 'الأعضاء والنقاط'], ['hist', 'سجل الجلسات'], ['mgmt', 'إدارة الأجهزة'], ['rep', 'تقارير PS']];
PG.ps = () => {
  const tab = S.pst ||= 'dev';
  let body = '';
  if (tab == 'dev') { const R = [...act(DB.rooms), { id: '', name: 'أجهزة بدون غرفة' }]; body = R.map(r => { const ds = act(DB.devs).filter(d => (d.room || '') == r.id); if (!ds.length) return ''; const b = ds.filter(d => DB.sess.some(s => s.dev == d.id)).length; return `<h3>🚪 ${E(r.name)} <small>${b}/${ds.length} شغّال${r.fee ? ' · رسوم ' + r.fee + '/س' : ''}</small></h3><div class="grid w">${ds.map(dcard).join('')}</div>` }).join('') || '<div class=empty>لا أجهزة — أضف من "إدارة الأجهزة"</div>' }
  if (tab == 'pk') body = crudPage('pkgs');
  if (tab == 'mem') body = psMembers();
  if (tab == 'hist') body = psHistory();
  if (tab == 'mgmt') body = crudPage('devs') + '<div style="height:16px"></div>' + crudPage('rooms');
  if (tab == 'rep') body = psReports();
  return `<div class=bar><h2>🎮 البلايستيشن</h2></div><div class=tabs>${PSTABS.map(([k, l]) => `<button class="${tab == k ? 'o' : 'g'}" data-a=ps.tab data-id=${k}>${l}</button>`).join('')}</div>${body}`;
};
A['ps.tab'] = el => { S.pst = el.dataset.id; view() };
function psMembers() {
  const hrs = c => R2(sum(DB.psh.filter(h => h.cu == c.id), 'min') / 60);
  return `<p class=mut>${DB.s.lyOn ? `القاعدة: نقطة لكل ${DB.s.lyEarn} ${cur()} — كل ${DB.s.lyPts} نقطة = ${DB.s.lyVal} ${cur()}` : 'نظام النقاط متوقف — فعّله من الإعدادات ← الولاء'}</p>` +
    tbl([['العضو', c => E(c.name) + (c.vip ? ' ⭐' : '')], ['التليفون', c => E(c.phone)], ['ساعات اللعب', c => hrs(c), 'n'], ['النقاط', c => c.pts || 0, 'n'], ['', c => btn('ps.pts', c.id, 'تعديل النقاط', 'g')]], act(DB.custs), { empty: 'لا أعضاء — أضف عملاء من شاشة العملاء' }) + `<div class=bar style="margin-top:8px"><button class=g data-a=go data-h=customers>إدارة العملاء</button></div>`;
}
A['ps.pts'] = el => guard('cust', 'تعديل نقاط عميل', who => { const c = custOf(el.dataset.id); ask('تعديل نقاط ' + c.name, [['d', 'الفرق (+ أو −)', 'number'], ['why', 'السبب']], {}, v => { if (!v.why) { toast('اكتب السبب', 'e'); return false } c.pts = Math.max(0, (c.pts || 0) + v.d); DB.cmov.push({ id: uid(), cu: c.id, t: Date.now(), type: 'pts', amt: 0, pts: v.d, note: v.why, by: who, bal: c.bal }); log('points', `${c.name} ${v.d} — ${v.why}`, who) }) });
function psHistory() {
  const [a, b] = rangeOf('rgps'), dv = S.psdev || '', L = DB.psh.filter(h => h.end >= a && h.end < b && (!dv || h.dev == dv)).sort((x, y) => y.end - x.end);
  return rangeBar('rgps', `<label>الجهاز<select data-c=psdev><option value="">الكل</option>${act(DB.devs).map(d => `<option value=${d.id} ${dv == d.id ? 'selected' : ''}>${E(d.name)}</option>`).join('')}</select></label>`) +
    tbl([['الجهاز', h => E(h.dn)], ['العميل', h => E(custOf(h.cu)?.name || h.cn || '—')], ['من', h => fDT(h.st), 'n'], ['إلى', h => fT(h.end), 'n'], ['المدة', h => durTxt(h.min), 'n'], ['التفاصيل', h => (h.rows || []).map(r => `${E(r.l)} ${durTxt(r.min)}`).join(' + ')], ['وقت اللعب', h => money(h.amt), 'n'], ['فاتورة', h => '#' + h.onum], ['', h => btn('ps.rp', h.id, '🖨', 'g')]], L, { foot: ['الإجمالي', '', '', '', durTxt(sum(L, 'min')), '', money(sum(L, 'amt')), '', ''], empty: 'لا جلسات في الفترة' });
}
I.psdev = el => { S.psdev = el.value; view() };
A['ps.rp'] = el => { const h = DB.psh.find(x => x.id == el.dataset.id); printDoc(`${hdrDoc()}<h3>جلسة لعب</h3><hr>${psBlock({ price: h.amt, meta: { dev: h.dn, st: h.st, end: h.end, min: h.min, rows: h.rows } })}<div class=s>فاتورة #${h.onum}</div>`, 'receipt') };
function psStats(a, b) {
  const L = DB.psh.filter(h => h.end >= a && h.end < b), hours = Array(24).fill(0);
  L.forEach(h => { hours[new Date(h.st).getHours()] += h.min / 60 });
  const per = act(DB.devs).map(d => { const x = L.filter(h => h.dev == d.id); return { d, n: x.length, hrs: sum(x, 'min') / 60, amt: sum(x, 'amt'), avg: x.length ? sum(x, 'min') / x.length : 0 } });
  return { L, hours, per };
}
function psReports() {
  const [a, b] = rangeOf('rgpr'), { L, hours, per } = psStats(a, b), mx = Math.max(...hours, 0.001);
  return rangeBar('rgpr') + `<div class=grid><div class=card><div class=kpi>إيراد الوقت</div><div class=big>${money(sum(L, 'amt'))}</div></div><div class=card><div class=kpi>إجمالي الساعات</div><div class=big>${R2(sum(L, 'min') / 60)}</div></div><div class=card><div class=kpi>عدد الجلسات</div><div class=big>${L.length}</div></div><div class=card><div class=kpi>متوسط الجلسة</div><div class=big>${durTxt(L.length ? sum(L, 'min') / L.length : 0)}</div></div></div>
  <h3>لكل جهاز</h3>${tbl([['الجهاز', x => E(x.d.name)], ['الجلسات', x => x.n, 'n'], ['الساعات', x => R2(x.hrs), 'n'], ['الإيراد', x => money(x.amt), 'n'], ['متوسط الجلسة', x => durTxt(x.avg), 'n']], per, { foot: ['الإجمالي', sum(per, 'n'), R2(sum(per, 'hrs')), money(sum(per, 'amt')), ''] })}
  <h3>ساعات الذروة (ساعات اللعب حسب ساعة البدء)</h3><div class=chart><div style="display:flex;align-items:flex-end;gap:3px;height:140px">${hours.map((v, i) => `<div style="flex:1;text-align:center;font-size:.65rem"><div title="${i}:00 — ${R2(v)} س" style="background:linear-gradient(var(--a),var(--a2));height:${v / mx * 110}px;min-height:2px;border-radius:4px 4px 0 0"></div>${i}</div>`).join('')}</div></div>`;
}
