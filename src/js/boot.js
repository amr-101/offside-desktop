'use strict';
// ====================== Boot: splash, license, login, shell, render ======================
const NAV = [['dash', '📊', 'الرئيسية', 'reports'], ['pos', '🧾', 'نقطة البيع', 'pay'], ['tables', '🪑', 'الطاولات', 'pay'], ['ps', '🎮', 'البلايستيشن', 'ps'], ['kds', '👨‍🍳', 'المطبخ', 'kds'], ['orders', '📋', 'الطلبات', 'pay'], ['shifts', '⏱', 'الورديات', 'shift'], ['customers', '👥', 'العملاء', 'cust'], ['menu', '🍽', 'المنيو', 'menu'], ['inventory', '📦', 'المخزون', 'inv'], ['purchases', '🛒', 'المشتريات', 'inv'], ['expenses', '💸', 'المصروفات', 'money'], ['treasury', '🏦', 'الخزنة', 'money'], ['staff', '🧑‍💼', 'الموظفين', 'staff'], ['reports', '📈', 'التقارير', 'reports'], ['audit', '🛡', 'سجل العمليات', 'settings'], ['settings', '⚙', 'الإعدادات', 'settings']];
function applyTheme() { const s = DB.s; document.body.classList.toggle('light', s.theme == 'light'); document.documentElement.style.fontSize = { S: '14px', M: '16px', L: '18px' }[s.fsz] || '16px' }
let _lastPg = '';
function view() {
  if (!S.user) return login();
  applyTheme();
  const [p0, q] = route(); let p = PG[p0] ? p0 : 'dash';
  const nav = NAV.filter(n => can(n[3]) || n[0] == 'dash' && can('pay') || n[0] == 'pos' && can('pay'));
  if (!nav.some(n => n[0] == p)) p = nav[0]?.[0] || 'kds';
  const old = $('main'), sc = old && _lastPg == p ? old.scrollTop : 0; _lastPg = p;
  AF.length = 0;
  let html; try { html = PG[p](q) } catch (e) { console.error(e); html = `<div class=empty>خطأ في عرض الصفحة: ${E(e.message)}</div>` }
  const al = DB.sess.some(s => s.al == 1), warn = DB.s.pinChanged ? '' : `<span class="tag w" style="cursor:pointer" data-a=us.mypin>⚠ غيّر الـ PIN الافتراضي</span>`;
  $('#app').innerHTML = `<header><img class=wm src="assets/offside_header_wordmark.png" alt="OFFSIDE"><span class=sp></span>${warn}${DB.cur ? `<span class="tag g">وردية: ${E(DB.cur.u)}</span>` : '<span class="tag r">لا توجد وردية</span>'}<span id=hal class="tag r" style="display:${al ? '' : 'none'}">⏰ انتهى وقت</span><b>${E(S.user.name)}</b><button class=g data-a=theme>${DB.s.theme == 'light' ? '🌙' : '☀'}</button><button class=g data-a=lock>🔒</button></header>
  <aside>${nav.map(n => `<a href="#/${n[0]}" class="${n[0] == p ? 'on' : ''}"><i>${n[1]}</i><span>${n[2]}</span></a>`).join('')}<div class=ver>OFFSIDE v${S.ver || ''}</div></aside><main class=in>${html}</main>`;
  const m = $('main'); m.scrollTop = sc; setTimeout(() => m.classList.remove('in'), 300);
  AF.splice(0).forEach(f => { try { f() } catch (e) { console.error(e) } });
  if (DB.sess.some(s => s.al == 1)) renderAlarm();
}
A.theme = () => { DB.s.theme = DB.s.theme == 'light' ? 'dark' : 'light'; save(); view() };
A.lock = () => { saveNow(); S.user = null; view() };
A['us.mypin'] = () => ask('تغيير PIN', [['pin', 'PIN جديد (4-8 أرقام)', 'password']], {}, v => { if (!/^\d{4,8}$/.test(v.pin) || v.pin == '1234') { toast('PIN غير مقبول', 'e'); return false } const u = S.user; u.salt = uid(); u.ph = hashPin(v.pin, u.salt); DB.s.pinChanged = 1; log('pinChange', u.un); toast('تم', 's') });
addEventListener('hashchange', view);

// ---------- login ----------
let _pin = '', _lu = '';
function login() {
  const us = act(DB.users).filter(u => u.active !== 0); if (!_lu || !us.some(u => u.id == _lu)) _lu = us[0]?.id;
  $('#app').innerHTML = `<div class=lgw><div class=lg><img src="assets/offside_full_logo.png" alt="OFFSIDE"><select data-c=lu>${us.map(u => `<option value=${u.id} ${u.id == _lu ? 'selected' : ''}>${E(u.name)} — ${ROLES[u.role]}</option>`).join('')}</select><div class=dots>${[0, 1, 2, 3, 4, 5].map(i => `<i class="${i < _pin.length ? 'f' : ''}"></i>`).join('')}</div><div class=pad>${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-a=lg.k data-k=${n}>${n}</button>`).join('')}<button data-a=lg.k data-k=c>مسح</button><button data-a=lg.k data-k=0>0</button><button class=o data-a=lg.k data-k=ok>دخول</button></div><div id=lge style="color:#fca5a5;min-height:20px;margin-top:8px"></div></div></div>`;
}
I.lu = el => { _lu = el.value; _pin = ''; login() };
function lgTry() {
  const u = DB.users.find(x => x.id == _lu); if (!u) return;
  if (u.lock && u.lock > Date.now()) { $('#lge').textContent = `الحساب مقفول ${Math.ceil((u.lock - Date.now()) / 1000)} ثانية`; _pin = ''; return login2() }
  if (pinOk(u, _pin)) { u.fail = 0; S.user = u; _pin = ''; log('login', ''); if (!DB.cur) { } const h = location.hash; if (!h || h == '#/' || h.startsWith('#/lock')) location.hash = '#/' + (can('pay') ? 'pos' : 'kds'); view(); return }
  u.fail = (u.fail || 0) + 1; if (u.fail >= 5) { u.lock = Date.now() + 30000; u.fail = 0 } save(); _pin = ''; login2(); $('#lge').textContent = 'PIN غير صحيح'; $('.lg').classList.add('sk');
}
const login2 = () => { const e = $('#lge')?.textContent; login(); if (e) $('#lge').textContent = e };
A['lg.k'] = el => { const k = el.dataset.k; if (k == 'c') _pin = ''; else if (k == 'ok') return lgTry(); else if (_pin.length < 8) _pin += k; login(); if (k != 'c' && k != 'ok' && _pin.length >= 8) lgTry() };
document.addEventListener('keydown', e => {
  if (!S.user && !$('#boot') && $('.lg')) { if (/^\d$/.test(e.key)) A['lg.k']({ dataset: { k: e.key } }); else if (e.key == 'Backspace') { _pin = _pin.slice(0, -1); login() } else if (e.key == 'Enter') lgTry(); return }
  if (!S.user) return;
  if (e.key == 'Escape' && $('#m')) return cm();
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !e.key.startsWith('F')) return;
  const f = { F1: 'pos', F2: 'tables', F3: 'ps', F4: 'orders', F5: 'dash' }[e.key]; if (f && !$('#m')) { e.preventDefault(); go(f) }
});

// ---------- license ----------
function licScreen(L) {
  $('#app').innerHTML = `<div class=lgw><div class=lg><img src="assets/offside_full_logo.png"><h3>انتهت فترة التجربة</h3><p>رقم الجهاز:</p><div style="direction:ltr;font:700 1.3rem monospace;user-select:all;background:#ffffff18;padding:8px;border-radius:10px">${E(L.id)}</div><p style="font-size:.85rem">ابعت الرقم للمطوّر واستلم كود التفعيل</p><textarea id=lc rows=3 style="width:100%;margin:8px 0;background:#ffffff1a;color:#fff;border:1px solid #ffffff30;border-radius:10px;padding:8px" placeholder="كود التفعيل"></textarea><button class=o data-a=lic.go style="width:100%">تفعيل</button><div id=lge style="color:#fca5a5;margin-top:8px"></div></div></div>`;
}
A['lic.go'] = async () => { const r = await API.activate($('#lc').value.trim()); if (r?.ok) location.reload(); else $('#lge').textContent = r?.error || 'كود غير صحيح' };

// ---------- splash ----------
function splash() {
  return new Promise(res => {
    const b = document.createElement('div'); b.id = 'boot';
    b.innerHTML = `<div class=amb></div><span class=sym style="top:12%;left:10%;color:#f472b6">△</span><span class=sym style="top:16%;right:12%;color:#60a5fa">✕</span><span class=sym style="bottom:20%;left:14%;color:#fb923c">○</span><span class=sym style="bottom:16%;right:10%;color:#34d399">□</span>
    <div class=stage><div class=steam><i></i><i></i><i></i></div><img class=emb src="assets/splash_emblem.png"><div class=ring></div><div class=wd><img src="assets/splash_word.png"></div><div class=tag1>CAFE · RESTAURANT · PLAY</div><div class=tag2>MANAGEMENT SYSTEM</div><div class=gl><i>△</i><i>○</i><i>✕</i><i>□</i></div></div><small>اضغط للتخطي</small>`;
    document.body.append(b); let d = 0; const end = () => { if (d) return; d = 1; b.classList.add('out'); setTimeout(() => { b.remove(); res() }, 700) };
    b.onclick = end; document.addEventListener('keydown', function f(e) { if (e.key == 'Escape' || e.key == ' ') { end(); document.removeEventListener('keydown', f) } }); setTimeout(end, 3600);
  });
}

// ---------- start ----------
(async function () {
  DB = loadDB(); applyTheme();
  const info = await API.info().catch(() => ({})); S.ver = info.ver || '';
  if (S.loadErr) setTimeout(() => toast('⚠ تعذر قراءة ملف البيانات — اتحملت بيانات جديدة. استعد من النسخ الاحتياطية.', 'e'), 800);
  const lic = await API.lic().catch(() => ({ k: 'active' }));
  const sp = splash();
  await sp;
  if (lic.k == 'expired') return licScreen(lic);
  if (lic.k == 'trial' && lic.left <= 3) setTimeout(() => toast(`فترة التجربة: باقي ${lic.left} يوم`, 'w'), 1500);
  view();
  setInterval(() => { try { psTick(); if (S.user && (route()[0] == 'ps')) psUpd(); if (S.user && DB.sess.length && route()[0] == 'pos') { } } catch (e) { console.error(e) } }, 1000);
  setInterval(() => { if (DB.s.bkRemind && S.user) saveNow() }, 60000);
})();
