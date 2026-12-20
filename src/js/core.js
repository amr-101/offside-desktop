'use strict';
// ====================== OFFSIDE core: helpers, storage, DB, perms, totals, UI kit, printing ======================
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const R2 = n => Math.round(((+n || 0) + (n < 0 ? -1 : 1) * 1e-9) * 100) / 100;
const sum = (a, f) => a.reduce((s, x) => s + (+(typeof f == 'function' ? f(x) : x[f]) || 0), 0);
const DAY = 864e5;
const TY = { dine: 'صالة', take: 'تيك أواي', delivery: 'دليفري', ps: 'بلايستيشن' };
const PAYM = { cash: 'نقدي', card: 'فيزا/كارت', wallet: 'محفظة', credit: 'آجل', pts: 'نقاط', pre: 'مقدم' };
const WALLETS = ['فودافون كاش', 'انستاباي', 'اتصالات كاش', 'أورنج كاش', 'WE Pay'];

// ---------- SHA-256 (sync) for PIN hashing ----------
const SK = [], SH0 = [];
for (let i = 2, n = 0; n < 64; i++) { let p = 1; for (let j = 2; j * j <= i; j++) if (i % j == 0) { p = 0; break } if (p) { SK.push((Math.cbrt(i) % 1 * 4294967296) | 0); if (n < 8) SH0.push((Math.sqrt(i) % 1 * 4294967296) | 0); n++ } }
const rr = (x, n) => (x >>> n) | (x << (32 - n));
function sha256(s) {
  const b = new TextEncoder().encode(s), l = b.length, n = ((l + 8) >> 6) + 1, w = new Int32Array(n * 16);
  for (let i = 0; i < l; i++) w[i >> 2] |= b[i] << (24 - (i & 3) * 8);
  w[l >> 2] |= 0x80 << (24 - (l & 3) * 8); w[n * 16 - 1] = l * 8;
  const h = SH0.slice(), x = new Int32Array(64);
  for (let o = 0; o < n * 16; o += 16) {
    for (let i = 0; i < 16; i++) x[i] = w[o + i];
    for (let i = 16; i < 64; i++) { const a = x[i - 15], c = x[i - 2]; x[i] = (x[i - 16] + (rr(a, 7) ^ rr(a, 18) ^ (a >>> 3)) + x[i - 7] + (rr(c, 17) ^ rr(c, 19) ^ (c >>> 10))) | 0 }
    let [a, b2, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + SK[i] + x[i]) | 0, t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b2) ^ (a & c) ^ (b2 & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b2; b2 = a; a = (t1 + t2) | 0;
    }
    [a, b2, c, d, e, f, g, hh].forEach((v, i) => h[i] = (h[i] + v) | 0);
  }
  return h.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
const hashPin = (pin, salt) => { let h = sha256(salt + pin); for (let i = 0; i < 1500; i++) h = sha256(h + salt); return h };
const mkUser = (name, un, pin, role) => { const salt = uid(); return { id: uid(), name, un, salt, ph: hashPin(String(pin), salt), role, active: 1 } };
const pinOk = (u, pin) => u && u.ph === hashPin(String(pin), u.salt);

// ---------- platform API (Electron preload, or browser fallback for development) ----------
const API = window.offside || {
  desktop: false,
  load: () => localStorage.getItem('offside_db'),
  save: async j => { try { localStorage.setItem('offside_db', j); return true } catch { return false } },
  saveSync: j => { try { localStorage.setItem('offside_db', j); return true } catch { return false } },
  print: async o => { const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; document.body.append(f); const d = f.contentWindow.document; d.open(); d.write(o.html); d.close(); setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000) }, 250); return { ok: true } },
  pdf: async () => false, printers: async () => [], drawer: async () => ({ ok: false, error: 'متاح في نسخة الديسكتوب' }),
  saveFile: async (name, data) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = name; a.click(); return name },
  openFile: () => new Promise(r => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = () => { const f = i.files[0]; if (!f) return r(null); const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsText(f) }; i.click() }),
  pickBackupDir: async () => null, backupInfo: async () => ({ dir: '(المتصفح)', ext: '', files: 0, data: '' }), openFolder: async () => { },
  lic: async () => ({ k: 'active', id: 'AZ-DEV0-0000', br: 1, plan: 'dev', left: null }), activate: async () => ({ ok: false, error: 'للنسخة الديسكتوب فقط' }), info: async () => ({ ver: 'dev', id: 'AZ-DEV0-0000', data: '', platform: 'browser' })
};

// ---------- DB ----------
let DB, S = { user: null, ov: null }, LIC = { k: 'trial', left: 7 };
const PERMS = [['pay', 'الدفع والتحصيل'], ['disc', 'الخصم'], ['void', 'إلغاء/حذف بعد الإرسال'], ['gift', 'هدية (Comp)'], ['price', 'تعديل السعر'], ['refund', 'المرتجع'], ['reports', 'التقارير'], ['inv', 'المخزون والمشتريات'], ['menu', 'المنيو'], ['cust', 'العملاء'], ['money', 'المصروفات والخزنة'], ['staff', 'الموظفين'], ['settings', 'الإعدادات والمستخدمين'], ['delete', 'الحذف'], ['drawer', 'فتح الدرج'], ['shift', 'فتح/إغلاق الوردية'], ['ps', 'إدارة البلايستيشن'], ['kds', 'شاشة المطبخ']];
const ROLES = { owner: 'مالك', manager: 'مدير', cashier: 'كاشير', waiter: 'ويتر', kitchen: 'مطبخ' };
const rolePreset = r => {
  const all = Object.fromEntries(PERMS.map(p => [p[0], 1])), pick = (...k) => Object.fromEntries(k.map(x => [x, 1]));
  return { owner: all, manager: all, cashier: pick('pay', 'cust', 'shift', 'ps', 'kds', 'drawer'), waiter: pick('kds', 'cust'), kitchen: pick('kds') }[r];
};
const defSettings = () => ({
  shop: 'OFFSIDE', phone: '', addr: '', logo: '', footer: 'شكراً لزيارتكم — OFFSIDE', cur: 'ج.م',
  vat: 14, vatOn: 1, svc: 12, svcOn: 1, svcDine: 1, ent: 10, entOn: 0, ds: 6, round: 'none',
  psR: 1, psMin: 0, psGrace: 0, needShift: 1, negStock: 0, kdsPrint: 1, orderNo: 'global', no: 1, noDay: 0, bkRemind: 1,
  lyOn: 0, lyEarn: 10, lyPts: 100, lyVal: 10, theme: 'dark', accent: '', fsz: 'M', pinChanged: 0, lbk: 0,
  rc: { w: 80, logo: 1, time: 1, cashier: 1, copies: 1, ps: 1 }
});
const defPrn = () => [
  { id: 'receipt', name: 'طابعة الإيصالات', role: 'receipt', dev: '', w: 80, copies: 1, auto: 1, silent: 1 },
  { id: 'kit', name: 'طابعة المطبخ', role: 'kit', dev: '', w: 80, copies: 1, auto: 1, silent: 1 },
  { id: 'bar', name: 'طابعة البار', role: 'bar', dev: '', w: 80, copies: 1, auto: 1, silent: 1 },
  { id: 'rep', name: 'التقارير (A4)', role: 'rep', dev: '', w: 'A4', copies: 1, auto: 0, silent: 0 }
];
function seed(demo = true) {
  const d = {
    v: 2, s: defSettings(), users: [mkUser('المدير', 'admin', '1234', 'owner')], roles: Object.fromEntries(['manager', 'cashier', 'waiter', 'kitchen'].map(r => [r, rolePreset(r)])),
    cats: [], prods: [], mats: [], tables: [], secs: [], devs: [], rooms: [], pkgs: [], orders: [], refunds: [], shifts: [], cur: null, psh: [], sess: [],
    custs: [], cmov: [], sups: [], purch: [], smov: [], exps: [], expc: ['كهرباء', 'مياه', 'إيجار', 'رواتب', 'غاز', 'صيانة', 'نظافة', 'أخرى'].map(n => ({ id: uid(), name: n })), tmov: [], smv: [],
    emps: [], att: [], adv: [], res: [], log: [], prn: defPrn(), drivers: [], seq: 0
  };
  if (demo) demoData(d);
  return d;
}
function demoData(d) {
  const c = [['مشروبات ساخنة', '☕', 'bar', '#f59e0b'], ['مشروبات باردة', '🥤', 'bar', '#06b6d4'], ['وجبات', '🍔', 'kit', '#ef4444'], ['سناكس', '🍟', 'kit', '#10b981'], ['حلويات', '🍰', 'kit', '#ec4899']].map((x, i) => ({ id: 'c' + i, name: x[0], ico: x[1], stn: x[2], color: x[3], ord: i, active: 1 }));
  const m = [['بن', 'كجم', 10, 2, 300], ['لبن', 'لتر', 20, 5, 30], ['سكر', 'كجم', 15, 3, 30], ['شاي', 'كجم', 5, 1, 200], ['لحم برجر', 'قطعة', 60, 15, 22], ['خبز برجر', 'قطعة', 60, 15, 4], ['جبنة شرائح', 'قطعة', 100, 20, 2], ['بطاطس', 'كجم', 25, 5, 25], ['زجاجة مياه', 'قطعة', 48, 12, 4]].map((x, i) => ({ id: 'm' + i, name: x[0], unit: x[1], qty: x[2], min: x[3], cost: x[4] }));
  const P = [
    ['شاي', 15, 0, '🍵', [['m3', .01], ['m2', .01]], 0], ['قهوة تركي', 25, 0, '☕', [['m0', .02], ['m2', .01]], 0, [['صغير', 25], ['دوبل', 40]]], ['نسكافيه', 30, 0, '☕', [['m1', .15]], 0, 0, [['لبن زيادة', 5]]], ['كابتشينو', 40, 0, '☕', [['m0', .02], ['m1', .2]], 0],
    ['عصير برتقال', 35, 1, '🍊', [], 0], ['بيبسي', 20, 1, '🥤', [], 1], ['مياه', 10, 1, '💧', [['m8', 1]], 0], ['ميلك شيك', 45, 1, '🥛', [['m1', .25]], 0],
    ['برجر كلاسيك', 90, 2, '🍔', [['m4', 1], ['m5', 1], ['m6', 1]], 0, 0, [['جبنة زيادة', 10], ['بطاطس', 20]]], ['شاورما', 70, 2, '🌯', [], 0], ['سباجتي', 85, 2, '🍝', [], 0],
    ['بطاطس', 35, 3, '🍟', [['m7', .25]], 0], ['ساندوتش جبنة', 30, 3, '🥪', [['m6', 2]], 0], ['ناجتس', 50, 3, '🍗', [], 0],
    ['تشيز كيك', 55, 4, '🍰', [], 0], ['براونيز', 45, 4, '🍫', [], 0]
  ];
  const cost = { 0: .3, 1: .25, 2: .45, 3: .4, 4: .4 };
  d.cats = c; d.mats = m;
  d.prods = P.map((p, i) => ({
    id: 'p' + i, name: p[1 - 1], cat: 'c' + p[2], price: p[1], cost: R2(p[1] * cost[p[2]]), stn: c[p[2]].stn, ico: p[3], active: 1, rec: p[4] || [], track: p[5] ? 1 : 0, stock: p[5] ? 40 : 0,
    sizes: (p[6] || []).map(x => ({ n: x[0], p: x[1] })), adds: (p[7] || []).map(x => ({ n: x[0], p: x[1] })), bc: ''
  }));
  d.secs = [{ id: 's1', name: 'الصالة' }, { id: 's2', name: 'التراس' }];
  d.tables = [...Array(10)].map((_, i) => ({ id: 't' + i, name: 'طاولة ' + (i + 1), sec: i < 6 ? 's1' : 's2', seats: 4 }));
  d.rooms = [{ id: 'r1', name: 'غرفة 1', fee: 0 }, { id: 'r2', name: 'غرفة 2', fee: 0 }, { id: 'r3', name: 'الصالة العامة', fee: 0 }];
  d.devs = [['PS5 - 1', 'PS5', 'r1', 30, 45], ['PS5 - 2', 'PS5', 'r1', 30, 45], ['PS4 - 1', 'PS4', 'r2', 20, 30], ['PS4 - 2', 'PS4', 'r2', 20, 30], ['PS4 - 3', 'PS4', 'r3', 20, 30]].map((x, i) => ({ id: 'd' + i, name: x[0], type: x[1], room: x[2], rate: x[3], rateM: x[4], min: 0, active: 1 }));
  d.pkgs = [{ id: 'k1', name: 'ساعة', min: 60, price: 25, dtype: '' }, { id: 'k2', name: '3 ساعات', min: 180, price: 50, dtype: 'PS4' }];
  d.custs = [{ id: 'cu1', name: 'أحمد محمد', phone: '01001234567', addr: '', bal: 0, pts: 0, vip: 0, dp: 0, lim: 0, notes: '', at: Date.now() }, { id: 'cu2', name: 'محمود علي', phone: '01111234567', addr: '', bal: 0, pts: 0, vip: 1, dp: 10, lim: 500, notes: '', at: Date.now() }];
  d.sups = [{ id: 'su1', name: 'مورد البن', phone: '', bal: 0 }, { id: 'su2', name: 'مورد المجمدات', phone: '', bal: 0 }];
  d.emps = [{ id: 'e1', name: 'كاشير 1', job: 'كاشير', phone: '', salary: 4000, hire: Date.now() }];
  d.drivers = ['سائق 1', 'سائق 2'];
}
function fixDB(d) {
  const base = seed(false);
  for (const k in base) if (d[k] === undefined) d[k] = base[k];
  d.s = { ...defSettings(), ...d.s }; d.s.rc = { ...defSettings().rc, ...d.s.rc };
  Object.keys(base.roles).forEach(r => { if (!d.roles[r]) d.roles[r] = base.roles[r] });
  defPrn().forEach(p => { if (!d.prn.some(x => x.role == p.role)) d.prn.push(p) });
  return d;
}
function loadDB() {
  let raw = null; try { raw = API.load() } catch { }
  if (raw) { try { const d = JSON.parse(raw); if (d && Array.isArray(d.orders) && d.s) return fixDB(d) } catch { } S.loadErr = 1 }
  return seed(true);
}
let _st = 0, _saveFail = 0;
const save = () => { clearTimeout(_st); _st = setTimeout(saveNow, 300) };
async function saveNow() {
  clearTimeout(_st);
  try { const ok = await API.save(JSON.stringify(DB)); if (ok === false) throw 0; _saveFail = 0 }
  catch { if (!_saveFail++ || _saveFail % 20 == 0) toast('⚠ فشل حفظ البيانات! اعمل نسخة احتياطية فوراً من الإعدادات', 'e') }
}
const flush = () => { try { API.saveSync(JSON.stringify(DB)) } catch { } };

// ---------- settings/date helpers ----------
const cur = () => DB.s.cur;
const money = n => R2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + cur();
const f2 = n => R2(n).toFixed(2);
const fT = t => new Date(t).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
const fD = t => new Date(t).toLocaleDateString('ar-EG');
const fDT = t => fD(t) + ' ' + fT(t);
const hms = ms => { ms = Math.max(0, Math.floor(ms / 1e3)); return [3600, 60, 1].map((d, i) => String(i ? Math.floor(ms / d) % 60 : Math.floor(ms / d)).padStart(2, '0')).join(':') };
const durTxt = min => { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return (h ? h + 'س ' : '') + (m || !h ? m + 'د' : '') };
const dayStart = ts => { const d = new Date(ts), h = +DB.s.ds || 0; if (d.getHours() < h) d.setDate(d.getDate() - 1); d.setHours(h, 0, 0, 0); return d.getTime() };
const today = () => dayStart(Date.now());
const ymd = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
const parseYmd = (s, end) => { const [y, m, d] = s.split('-').map(Number); const x = new Date(y, m - 1, d, +DB.s.ds || 0, 0, 0, 0).getTime(); return end ? x + DAY : x };
// date range presets used by dashboard / reports / treasury
function RG(k, a, b) {
  const t = today();
  if (k == 'today') return [t, t + DAY];
  if (k == 'yesterday') return [t - DAY, t];
  if (k == 'week') return [t - 6 * DAY, t + DAY];
  if (k == 'month') { const d = new Date(t); d.setDate(1); return [d.getTime(), t + DAY] }
  if (k == 'all') return [0, 9e15];
  return [a ? parseYmd(a) : t, b ? parseYmd(b, 1) : t + DAY];
}
const RANGES = [['today', 'اليوم'], ['yesterday', 'أمس'], ['week', 'آخر 7 أيام'], ['month', 'الشهر'], ['custom', 'مخصص']];

// ---------- lookups ----------
const prodOf = id => DB.prods.find(p => p.id == id), devOf = id => DB.devs.find(d => d.id == id), custOf = id => DB.custs.find(c => c.id == id), matOf = id => DB.mats.find(m => m.id == id);
const tn = id => DB.tables.find(t => t.id == id)?.name || '', ord = id => DB.orders.find(o => o.id == id), supOf = id => DB.sups.find(s => s.id == id);
const prn = role => DB.prn.find(p => p.role == role);
const paidIn = (a, b) => DB.orders.filter(o => o.st == 'paid' && o.paidAt >= a && o.paidAt < b);
const act = a => a.filter(x => !x.del);
const lowN = () => DB.mats.filter(m => !m.del && m.qty <= m.min).length;

// ---------- permissions ----------
const can = k => !!S.user && (S.user.role == 'owner' || !!DB.roles[S.user.role]?.[k]);
const mgrUsers = () => DB.users.filter(u => !u.del && u.active !== 0 && (u.role == 'owner' || u.role == 'manager'));
function log(a, x, by) { DB.log.push({ t: Date.now(), u: S.user?.name || '-', a, x: x || '', ov: by && by !== S.user?.name ? by : '' }); if (DB.log.length > 20000) DB.log.splice(0, 2000); save() }
// guard: run fn if the current user has the permission, else ask for a manager PIN
function guard(k, why, fn) {
  if (can(k)) return fn(S.user.name);
  modal({
    t: 'مطلوب موافقة المدير', b: `<p>${E(why)}</p><div class=fm><label>PIN المدير<input id=ovp type=password inputmode=numeric autocomplete=off></label></div>`,
    btns: [{ t: 'موافقة', c: 'o', f: () => { const p = $('#ovp').value; const u = mgrUsers().find(u => pinOk(u, p)); if (!u) { toast('PIN غير صحيح', 'e'); return false } cm(); log('override', why, u.name); fn(u.name); return false } }]
  });
}
const needReason = (title, cb) => ask(title, [['why', 'السبب (إجباري)', 'text']], {}, v => { if (!v.why.trim()) { toast('اكتب السبب', 'e'); return false } cb(v.why.trim()) });

// ---------- totals ----------
const isTime = i => !!i.time;
const lineAmt = i => i.void ? 0 : i.gift ? 0 : R2(i.price * i.qty);
function calc(o) {
  const s = DB.s, L = o.items.filter(i => !i.void), sub = R2(sum(L, lineAmt)), tsub = R2(sum(L.filter(isTime), lineAmt));
  const dv = o.disc ? +o.disc.v || 0 : 0, d = R2(Math.min(sub, o.disc?.t == 'f' ? dv : sub * dv / 100)), b = R2(sub - d);
  const k = sub > 0 ? b / sub : 0, tAfter = R2(tsub * k), fbase = R2(b - tAfter);
  const svc = s.svcOn && (!s.svcDine || o.type == 'dine') ? R2(fbase * s.svc / 100) : 0;
  const ent = s.entOn ? R2(tAfter * s.ent / 100) : 0, vat = s.vatOn ? R2((b + svc) * s.vat / 100) : 0;
  const fee = o.type == 'delivery' ? R2(+o.dl?.fee || 0) : 0, raw = R2(b + svc + ent + vat + fee);
  let total = raw; const m = s.round;
  if (m && m != 'none') { const st = +m; total = R2(Math.round(raw / st) * st) }
  return { sub, d, svc, vat, ent, fee, rnd: R2(total - raw), total };
}
const T = o => (o.t && o.st != 'open' && o.st != 'held') ? o.t : calc(o);
const orderDue = o => { const t = T(o); return R2(t.total) };

// ---------- customers / ledger ----------
const waNum = p => { p = String(p || '').replace(/\D/g, ''); return p.startsWith('0') ? '2' + p : p };
const waLink = (p, text) => 'https://wa.me/' + waNum(p) + '?text=' + encodeURIComponent(text);
function cAdd(cu, type, amt, note, extra = {}) { // amt: + increases debt
  const c = custOf(cu); if (!c) return;
  c.bal = R2((c.bal || 0) + amt);
  DB.cmov.push({ id: uid(), cu, t: Date.now(), type, amt: R2(amt), bal: c.bal, note: note || '', shift: DB.cur?.id || null, by: S.user?.name || '', ...extra });
}
const ptsEarned = total => DB.s.lyOn && DB.s.lyEarn > 0 ? Math.floor(total / DB.s.lyEarn) : 0;

// ---------- stock ----------
function stockLevel(p) { // max sellable qty or Infinity
  if (p.rec?.length) { let mx = Infinity; p.rec.forEach(([m, q]) => { const x = matOf(m); if (x && q > 0) mx = Math.min(mx, Math.floor((x.qty + 1e-9) / q)) }); return mx }
  if (p.track) return p.stock;
  return Infinity;
}
const inStock = (p, q = 1) => DB.s.negStock || stockLevel(p) >= q;
function smvPush(kind, ref, qty, type, note) { DB.smv.push({ id: uid(), t: Date.now(), kind, ref, qty: R2(qty), type, note: note || '', by: S.user?.name || '' }) }
function stockApply(o, sign, note) { // sign -1 sale, +1 restore
  o.items.forEach(i => {
    if (i.void || i.time) return; const p = prodOf(i.pid); if (!p) return;
    const q = i.qty - (sign > 0 ? 0 : 0);
    if (p.rec?.length) p.rec.forEach(([m, r]) => { const x = matOf(m); if (x) { x.qty = R2(x.qty + sign * r * q); smvPush('m', m, sign * r * q, sign < 0 ? 'sale' : 'restore', note) } });
    else if (p.track) { p.stock = R2(p.stock + sign * q); smvPush('p', p.id, sign * q, sign < 0 ? 'sale' : 'restore', note) }
  });
}

// ---------- shift helpers ----------
const curShift = () => DB.cur;
function shiftCash(sh) { // everything that touched the drawer during a shift, computed once from records
  const id = sh.id, os = DB.orders.filter(o => o.st == 'paid' && o.shift == id);
  const by = m => R2(sum(os, o => sum((o.pays || []).filter(p => p.m == m), 'a')));
  const cashSales = R2(sum(os, o => sum((o.pays || []).filter(p => p.m == 'cash'), 'a')));
  const col = R2(sum(DB.cmov.filter(x => x.shift == id && x.type == 'pay' && x.m == 'cash'), x => -x.amt));
  const exp = R2(sum(DB.exps.filter(x => !x.del && x.shift == id && x.method == 'cash'), 'amount'));
  const rf = R2(sum(DB.refunds.filter(x => x.shift == id && x.m == 'cash'), 'amt'));
  const tm = R2(sum(DB.tmov.filter(x => x.shift == id), 'amt'));
  return { n: os.length, sales: R2(sum(os, o => T(o).total)), cashSales, card: by('card'), wallet: by('wallet'), credit: by('credit'), pts: by('pts'), pre: by('pre'), col, exp, rf, tm, tips: R2(sum(os, o => o.tip || 0)), expected: R2((sh.oc || 0) + cashSales + col - exp - rf + tm) };
}

// ====================== UI kit ======================
const A = {}, I = {}, PG = {}, AF = [], KEYS = {};
function toast(m, t, link) {
  const d = document.createElement('div'); d.className = 't ' + (t || ''); d.textContent = m;
  if (link) { const b = document.createElement('button'); b.className = 'g s'; b.textContent = 'فتح ←'; b.onclick = () => go(link); d.append(' ', b) }
  $('#ts').append(d); setTimeout(() => d.remove(), t == 'e' ? 6000 : 3500);
}
const cm = () => { $('#m')?.remove(); if (S.mcb) { const f = S.mcb; S.mcb = null; f() } };
function modal({ t, b, btns = [], w, close = 1, onOpen }) {
  $('#m')?.remove(); S.mcb = null;
  const m = document.createElement('div'); m.id = 'm';
  m.innerHTML = `<div class="md ${w ? 'wide' : ''}"><h3>${t}</h3><div class=mb>${b}</div><div class=bar style="margin:12px 0 0">${btns.map((x, i) => `<button class="${x.c || ''}" data-mi=${i}>${x.t}</button>`).join('')}${close ? '<button class=g data-mi=x>إغلاق</button>' : ''}</div></div>`;
  document.body.append(m);
  m.onclick = e => {
    if (e.target === m && close) return cm();
    const bt = e.target.closest('[data-mi]'); if (!bt) return;
    if (bt.dataset.mi == 'x') return cm();
    const r = btns[bt.dataset.mi].f(m); if (r !== false) { if ($('#m') === m) cm(); save(); if (!r?.keep) view() }
  };
  const fi = m.querySelector('input:not([type=checkbox]),select,textarea'); if (fi) setTimeout(() => fi.focus(), 30);
  onOpen && onOpen(m);
  return m;
}
const closeAfter = fn => { S.mcb = fn };
function form(F, x = {}) {
  return `<div class=fm>${F.map(([k, l, t, o, ex]) => {
    const v = x[k] ?? '';
    if (t == 'sel') return `<label>${l}<select name="${k}">${o.map(([a, b]) => `<option value="${E(a)}" ${String(v) == String(a) ? 'selected' : ''}>${E(b)}</option>`).join('')}</select></label>`;
    if (t == 'area') return `<label>${l}<textarea name="${k}" rows=${ex || 3}>${E(v)}</textarea></label>`;
    if (t == 'chk') return `<label style="display:flex;gap:8px;align-items:center"><input type=checkbox name="${k}" ${v ? 'checked' : ''} style="width:auto;min-height:0"> ${l}</label>`;
    return `<label>${l}<input name="${k}" type="${t || 'text'}" value="${E(v)}" ${t == 'number' ? 'step=any' : ''} ${ex || ''}></label>`;
  }).join('')}</div>`;
}
const rd = (root = $('#m')) => Object.fromEntries($$('[name]', root).map(e => [e.name, e.type == 'number' ? (e.value === '' ? 0 : +e.value) : e.type == 'checkbox' ? (e.checked ? 1 : 0) : e.value]));
const ask = (t, F, x, cb, o = {}) => modal({ t, b: form(F, x || {}), btns: [{ t: o.ok || 'حفظ', c: o.c || '', f: () => cb(rd()) }], w: o.w });
const confirmBox = (msg, cb, o = {}) => modal({ t: o.t || 'تأكيد', b: `<p>${msg}</p>`, btns: [{ t: o.ok || 'تأكيد', c: o.danger ? 'r' : 'o', f: () => cb() }] });
function tbl(cols, rows, o = {}) {
  if (!rows.length) return `<div class=empty>${o.empty || 'لا توجد بيانات'}</div>`;
  return `<table><thead><tr>${cols.map(c => `<th class="${c[2] || ''}">${c[0]}`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${cols.map(c => `<td class="${c[2] || ''}">${c[1](r)}`).join('')}`).join('')}</tbody>${o.foot ? `<tfoot><tr>${o.foot.map((f, i) => `<td class="${cols[i]?.[2] || ''}">${f}`).join('')}</tfoot>` : ''}</table>`;
}
const btn = (a, id, t, c = '', x = '') => `<button class="${c} s" data-a="${a}" data-id="${E(id)}" ${x}>${t}</button>`;
const tag = (t, c) => `<span class="tag ${c}">${t}</span>`;
function rangeBar(key, extra = '') { // reusable date-range filter bound to S[key]
  const r = S[key] ||= { k: 'today', a: ymd(today()), b: ymd(today()) };
  return `<div class=filters>${RANGES.map(([k, l]) => `<button class="${r.k == k ? 'o' : 'g'} s" data-a="rg" data-key="${key}" data-k="${k}">${l}</button>`).join('')}${r.k == 'custom' ? `<label>من<input type=date value="${r.a}" data-i="rgd" data-key="${key}" data-f="a"></label><label>إلى<input type=date value="${r.b}" data-i="rgd" data-key="${key}" data-f="b"></label>` : ''}${extra}</div>`;
}
const rangeOf = key => { const r = S[key] || { k: 'today' }; return RG(r.k, r.a, r.b) };
A.rg = el => { const r = S[el.dataset.key] ||= { k: 'today', a: ymd(today()), b: ymd(today()) }; r.k = el.dataset.k; view() };
I.rgd = el => { S[el.dataset.key][el.dataset.f] = el.value; view() };

// ---------- exports ----------
const csvCell = v => { v = String(v ?? '').replace(/<[^>]*>/g, ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v };
async function exportCSV(name, rows) { const r = await API.saveFile(name + '.csv', '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'), [{ name: 'CSV', extensions: ['csv'] }]); if (r) toast('تم التصدير'); }
async function exportXLS(name, rows) {
  const h = '<html dir="rtl"><head><meta charset="utf-8"></head><body><table border=1>' + rows.map(r => '<tr>' + r.map(c => '<td>' + E(String(c ?? '').replace(/<[^>]*>/g, '')) + '</td>').join('') + '</tr>').join('') + '</table></body></html>';
  const r = await API.saveFile(name + '.xls', h, [{ name: 'Excel', extensions: ['xls'] }]); if (r) toast('تم التصدير');
}

// ---------- routing / events ----------
const go = h => { if (location.hash == '#/' + h) view(); else location.hash = '#/' + h };
const route = () => { const [p, q] = (location.hash.slice(2) || 'dash').split('?'); return [p, new URLSearchParams(q || '')] };
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || el.disabled) return; const f = A[el.dataset.a]; if (f) { try { f(el, e) } catch (x) { console.error(x); toast('خطأ: ' + x.message, 'e') } } });
document.addEventListener('input', e => { const el = e.target.closest('[data-i]'); if (el && I[el.dataset.i]) I[el.dataset.i](el, e) });
document.addEventListener('change', e => { const el = e.target.closest('[data-c]'); if (el && I[el.dataset.c]) I[el.dataset.c](el, e) });
document.addEventListener('contextmenu', e => { const el = e.target.closest('[data-rc]'); if (el) { e.preventDefault(); A[el.dataset.rc](el, e) } });
let _lp = 0;
document.addEventListener('pointerdown', e => { const el = e.target.closest('[data-lp]'); if (el) _lp = setTimeout(() => { _lp = -1; A[el.dataset.lp](el, e) }, 550) });
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => document.addEventListener(ev, () => { if (_lp > 0) clearTimeout(_lp) }));
document.addEventListener('click', e => { if (_lp === -1) { _lp = 0; e.stopImmediatePropagation(); e.preventDefault() } }, true);
addEventListener('beforeunload', flush);

// ====================== Printing ======================
const docCSS = w => { const px = w == 'A4' ? '190mm' : (w - 8) + 'mm'; return `<style>*{box-sizing:border-box}body{direction:rtl;font:${w == 'A4' ? '13px' : '12px'}/1.5 "Segoe UI",Tahoma,Arial,sans-serif;color:#000;margin:0 auto;width:${px};padding:2mm 0}h1,h2,h3{margin:3px 0;text-align:center}table{width:100%;border-collapse:collapse}td,th{padding:2px 3px;vertical-align:top;text-align:right}td.n,th.n{text-align:left;direction:ltr;white-space:nowrap}hr{border:0;border-top:1px dashed #000;margin:5px 0}.c{text-align:center}.b{font-weight:700}.s{font-size:.85em}.big{font-size:1.4em;font-weight:800}.row{display:flex;justify-content:space-between}img.lg{display:block;margin:0 auto 4px;max-width:60%;max-height:20mm}${w == 'A4' ? 'table.r td,table.r th{border:1px solid #888;padding:4px 6px}table.r th{background:#eee}' : ''}</style>` };
const docHTML = (body, w) => `<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8">${docCSS(w)}</head><body>${body}</body></html>`;
async function printDoc(body, role = 'receipt', o = {}) {
  const p = prn(role) || {}, w = role == 'rep' ? 'A4' : (p.w || DB.s.rc.w || 80), html = docHTML(body, w);
  const silent = !!p.dev && p.silent !== 0 && !o.dialog;
  const r = await API.print({ html, printer: p.dev || '', width: w, copies: o.copies || p.copies || 1, silent });
  if (r && r.ok === false) toast('فشلت الطباعة: ' + (r.error || 'تأكد من الطابعة'), 'e');
  return r?.ok !== false;
}
const hdrDoc = () => { const s = DB.s; return `${s.rc.logo && s.logo ? `<img class=lg src="${s.logo}">` : ''}<h2>${E(s.shop)}</h2><div class=c>${E(s.phone)}${s.addr ? '<br>' + E(s.addr) : ''}</div>` };
function psBlock(i) { // PS time details on receipt
  const m = i.meta; if (!m) return `<div class=s>${E(i.name)}</div>`;
  return `<div class="s" style="border:1px dashed #000;padding:3px;margin:3px 0"><div class=b>🎮 ${E(m.dev)}</div>
  <div class=row><span>من</span><span>${fDT(m.st)}</span></div><div class=row><span>إلى</span><span>${fDT(m.end)}</span></div>
  <div class=row><span>المدة</span><span>${durTxt(m.min)}</span></div>
  ${m.rows.map(r => `<div class=row><span>${E(r.l)} ${durTxt(r.min)}${r.rate ? ' × ' + r.rate + '/س' : ''}</span><span>${f2(r.amt)}</span></div>`).join('')}
  <div class="row b"><span>تكلفة الوقت</span><span>${f2(i.price)}</span></div></div>`;
}
function rcpt(o, opt = {}) {
  const s = DB.s, t = T(o), rc = s.rc, L = o.items.filter(i => !i.void), cu = o.cu ? custOf(o.cu) : null;
  const pays = o.pays || [];
  return `${hdrDoc()}${opt.pre ? '<h3>*** فاتورة مبدئية ***</h3>' : ''}${opt.dup ? '<div class=c>(نسخة)</div>' : ''}<hr>
  <div class=row><span>رقم: <b>${o.no}</b></span><span>${rc.time ? fDT(o.paidAt || o.at) : ''}</span></div>
  <div class=s>${o.type == 'dine' ? 'صالة — ' + E(tn(o.tid)) : TY[o.type]}${rc.cashier ? ' | الكاشير: ' + E(o.cash) : ''}${cu ? '<br>العميل: ' + E(cu.name) : ''}</div>
  ${o.type == 'delivery' && o.dl ? `<div class=s>توصيل: ${E(o.dl.name)} ${E(o.dl.phone)}<br>${E(o.dl.addr)}</div>` : ''}${o.note ? `<div class=s>ملاحظة: ${E(o.note)}</div>` : ''}<hr>
  <table>${L.map(i => isTime(i) ? `<tr><td colspan=2>${psBlock(i)}` : `<tr><td>${E(i.name)}${i.sz ? ' (' + E(i.sz) + ')' : ''} ×${i.qty}${(i.ad || []).length ? `<div class=s>+ ${i.ad.map(a => E(a.n)).join('، ')}</div>` : ''}${i.note ? `<div class=s>${E(i.note)}</div>` : ''}<td class=n>${i.gift ? 'هدية' : f2(i.price * i.qty)}`).join('')}</table><hr>
  <div class=row><span>المجموع</span><span>${f2(t.sub)}</span></div>
  ${t.d ? `<div class=row><span>خصم${o.disc?.t == '%' ? ' ' + o.disc.v + '%' : ''}</span><span>-${f2(t.d)}</span></div>` : ''}
  ${t.svc ? `<div class=row><span>خدمة ${s.svc}%</span><span>${f2(t.svc)}</span></div>` : ''}
  ${t.ent ? `<div class=row><span>ضريبة ملاهي ${s.ent}%</span><span>${f2(t.ent)}</span></div>` : ''}
  ${t.vat ? `<div class=row><span>ضريبة ق.م ${s.vat}%</span><span>${f2(t.vat)}</span></div>` : ''}
  ${t.fee ? `<div class=row><span>رسوم توصيل</span><span>${f2(t.fee)}</span></div>` : ''}${t.rnd ? `<div class=row><span>تقريب</span><span>${f2(t.rnd)}</span></div>` : ''}
  <div class="row big"><span>الإجمالي</span><span>${f2(t.total)}</span></div>
  ${o.tip ? `<div class=row><span>إكرامية</span><span>${f2(o.tip)}</span></div>` : ''}
  ${pays.length ? '<hr>' + pays.map(p => `<div class="row s"><span>${PAYM[p.m]}${p.w ? ' (' + E(p.w) + ')' : ''}${p.ref ? ' #' + E(p.ref) : ''}</span><span>${f2(p.a)}</span></div>`).join('') + (o.chg ? `<div class="row b"><span>الباقي</span><span>${f2(o.chg)}</span></div>` : '') : ''}
  ${o.ptsE ? `<div class="c s">نقاط مكتسبة: ${o.ptsE}${cu ? ' | الرصيد: ' + (cu.pts || 0) : ''}</div>` : ''}
  <hr><div class=c>${E(s.footer)}</div>`;
}
function ticket(o, items, o2 = {}) {
  return `<h3>${o2.cancel ? '⛔ إلغاء' : ''} #${o.no}</h3><div class="c big">${o.type == 'dine' ? E(tn(o.tid)) : TY[o.type]}</div><div class="row s"><span>${fT(Date.now())}</span><span>${E(o.cash)}</span></div>${o.note ? `<div class=b>ملاحظة: ${E(o.note)}</div>` : ''}<hr>${items.map(i => `<div style="font-size:1.25em" class=b>${o2.cancel ? '✗ ' : ''}${i.qty} × ${E(i.name)}${i.sz ? ' (' + E(i.sz) + ')' : ''}</div>${(i.ad || []).length ? `<div>+ ${i.ad.map(a => E(a.n)).join('، ')}</div>` : ''}${i.note ? `<div class=b>» ${E(i.note)}</div>` : ''}`).join('')}<hr>`;
}
