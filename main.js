'use strict';
// OFFSIDE - Electron main process: file storage, silent printing, license, backups.
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), crypto = require('crypto');
const { execFileSync, execFile } = require('child_process');

if (!app.requestSingleInstanceLock()) { app.quit(); return; }

const UD = app.getPath('userData');
const F = path.join(UD, 'offside-data.json'), FB = F + '.bak', BK = path.join(UD, 'backups'), CFG = path.join(UD, 'config.json');
fs.mkdirSync(BK, { recursive: true });
const DAY = 864e5;
const PUB = { kty: 'EC', crv: 'P-256', x: 'Z094xUX8I96nJ9vpW2jhPTy1srILAvfB4_GYORG8a_4', y: 'liJSTTK5pdqiMSPNqXz7LFKsSDIA0h9O_OaIDFjfR88' };

let win = null;
const rj = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const cfg = () => rj(CFG, {}), setCfg = o => fs.writeFileSync(CFG, JSON.stringify({ ...cfg(), ...o }));

// ---------- storage (atomic write + rolling .bak + daily backups) ----------
function load() {
  for (const f of [F, FB]) { try { const s = fs.readFileSync(f, 'utf8'); JSON.parse(s); return s; } catch { } }
  return null;
}
function dailyBackup() {
  const d = new Date().toISOString().slice(0, 10), name = 'offside-' + d + '.json', p = path.join(BK, name);
  if (fs.existsSync(p) || !fs.existsSync(F)) return;
  fs.copyFileSync(F, p);
  const all = fs.readdirSync(BK).filter(x => /^offside-\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort();
  all.slice(0, Math.max(0, all.length - 30)).forEach(x => { try { fs.unlinkSync(path.join(BK, x)); } catch { } });
  const ext = cfg().backupDir;
  if (ext) { try { fs.mkdirSync(ext, { recursive: true }); fs.copyFileSync(F, path.join(ext, name)); } catch { } }
}
function save(json) {
  try {
    const tmp = F + '.tmp';
    fs.writeFileSync(tmp, json);
    try { if (fs.existsSync(F) && (!fs.existsSync(FB) || Date.now() - fs.statSync(FB).mtimeMs > 3e5)) fs.copyFileSync(F, FB); } catch { }
    fs.renameSync(tmp, F);
    dailyBackup();
    return true;
  } catch (e) { return false; }
}
ipcMain.on('db:load', e => { e.returnValue = load(); });
ipcMain.on('db:saveSync', (e, j) => { e.returnValue = save(j); });
ipcMain.handle('db:save', (_, j) => save(j));
ipcMain.handle('backup:info', () => ({ dir: BK, ext: cfg().backupDir || '', files: fs.readdirSync(BK).length, data: F }));
ipcMain.handle('backup:pickDir', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return null; setCfg({ backupDir: r.filePaths[0] }); return r.filePaths[0];
});
ipcMain.handle('app:openFolder', (_, which) => shell.openPath(which === 'data' ? UD : BK));
ipcMain.handle('file:save', async (_, { name, data, filters }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name, filters: filters || [] });
  if (r.canceled) return false;
  fs.writeFileSync(r.filePath, data); return r.filePath;
});
ipcMain.handle('file:open', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled) return null; return fs.readFileSync(r.filePaths[0], 'utf8');
});

// ---------- printing (silent, per-printer, thermal roll or A4) ----------
ipcMain.handle('print:list', async () => {
  try { return (await win.webContents.getPrintersAsync()).map(p => ({ name: p.name, def: p.isDefault, desc: p.description || '' })); } catch { return []; }
});
ipcMain.handle('print:html', async (_, o) => {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  try {
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(o.html));
    const h = await w.webContents.executeJavaScript('Math.max(document.body.scrollHeight,document.documentElement.scrollHeight)');
    const opt = { silent: !!o.silent, printBackground: true, copies: Math.max(1, o.copies | 0), margins: { marginType: 'none' } };
    if (o.printer) opt.deviceName = o.printer;
    if (o.width === 'A4') { opt.pageSize = 'A4'; opt.margins = { marginType: 'default' }; }
    else opt.pageSize = { width: Math.round((o.width || 80) * 1000), height: Math.max(40000, Math.round(h * 264.583) + 8000) };
    return await new Promise(res => w.webContents.print(opt, (ok, why) => res({ ok, error: ok ? '' : why })));
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
  finally { setTimeout(() => { try { w.destroy(); } catch { } }, 1500); }
});
ipcMain.handle('print:pdf', async (_, { html, name }) => {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const buf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true });
    const r = await dialog.showSaveDialog(win, { defaultPath: name || 'report.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled) return false; fs.writeFileSync(r.filePath, buf); return r.filePath;
  } finally { w.destroy(); }
});
// cash drawer kick via ESC/POS raw bytes (Windows only; needs the printer's RJ11 drawer port)
const PS1 = `
$code=@"
using System;using System.Runtime.InteropServices;
public class RawP{
[StructLayout(LayoutKind.Sequential,CharSet=CharSet.Ansi)]public class DOCINFOA{[MarshalAs(UnmanagedType.LPStr)]public string pDocName;[MarshalAs(UnmanagedType.LPStr)]public string pOutputFile;[MarshalAs(UnmanagedType.LPStr)]public string pDataType;}
[DllImport("winspool.Drv",EntryPoint="OpenPrinterA",SetLastError=true,CharSet=CharSet.Ansi,ExactSpelling=true)]public static extern bool OpenPrinter(string n,out IntPtr h,IntPtr d);
[DllImport("winspool.Drv",EntryPoint="ClosePrinter",SetLastError=true,ExactSpelling=true)]public static extern bool ClosePrinter(IntPtr h);
[DllImport("winspool.Drv",EntryPoint="StartDocPrinterA",SetLastError=true,CharSet=CharSet.Ansi,ExactSpelling=true)]public static extern bool StartDocPrinter(IntPtr h,int l,[In,MarshalAs(UnmanagedType.LPStruct)]DOCINFOA di);
[DllImport("winspool.Drv",EntryPoint="EndDocPrinter",SetLastError=true,ExactSpelling=true)]public static extern bool EndDocPrinter(IntPtr h);
[DllImport("winspool.Drv",EntryPoint="StartPagePrinter",SetLastError=true,ExactSpelling=true)]public static extern bool StartPagePrinter(IntPtr h);
[DllImport("winspool.Drv",EntryPoint="EndPagePrinter",SetLastError=true,ExactSpelling=true)]public static extern bool EndPagePrinter(IntPtr h);
[DllImport("winspool.Drv",EntryPoint="WritePrinter",SetLastError=true,ExactSpelling=true)]public static extern bool WritePrinter(IntPtr h,IntPtr b,int c,out int w);
public static bool Send(string p,byte[] bytes){IntPtr h;if(!OpenPrinter(p,out h,IntPtr.Zero))return false;var di=new DOCINFOA();di.pDocName="drawer";di.pDataType="RAW";bool ok=false;if(StartDocPrinter(h,1,di)){if(StartPagePrinter(h)){IntPtr u=Marshal.AllocCoTaskMem(bytes.Length);Marshal.Copy(bytes,0,u,bytes.Length);int w;ok=WritePrinter(h,u,bytes.Length,out w);Marshal.FreeCoTaskMem(u);EndPagePrinter(h);}EndDocPrinter(h);}ClosePrinter(h);return ok;}}
"@
Add-Type -TypeDefinition $code
if([RawP]::Send($args[0],[byte[]](27,112,0,50,250))){exit 0}else{exit 1}
`;
ipcMain.handle('drawer:open', (_, printer) => new Promise(res => {
  if (process.platform !== 'win32') return res({ ok: false, error: 'متاح على ويندوز فقط' });
  if (!printer) return res({ ok: false, error: 'اختار طابعة الريسيت الأول' });
  const f = path.join(os.tmpdir(), 'offside-drawer.ps1'); fs.writeFileSync(f, PS1);
  execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', f, printer], { timeout: 15000 }, err => res({ ok: !err, error: err ? 'فشل إرسال أمر الدرج' : '' }));
}));

// ---------- license (verified here, never trusted from the renderer) ----------
function machineId() {
  let id = '';
  try { if (process.platform === 'win32') id = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', windowsHide: true }).split(/\s+/).filter(Boolean).pop(); } catch { }
  if (!id) try { id = fs.readFileSync('/etc/machine-id', 'utf8').trim(); } catch { }
  if (!id) id = os.hostname() + '|' + (os.cpus()[0] || {}).model;
  const h = crypto.createHash('sha256').update('offside|' + id).digest(), A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = ''; for (let i = 0; i < 8; i++) c += A[h[i] % 32];
  return 'AZ-' + c.slice(0, 4) + '-' + c.slice(4);
}
const MID = machineId();
const LF = path.join(UD, 'lic.json'), LF2 = path.join(os.homedir(), '.offside-lic');
function readLic() {
  const a = rj(LF, null), b = rj(LF2, null), now = Date.now();
  const L = { start: Math.min(a?.start || now, b?.start || now), seen: Math.max(a?.seen || 0, b?.seen || 0, 0), code: a?.code || b?.code || '' };
  L.tamper = now < L.seen - DAY;
  L.seen = Math.max(L.seen, now);
  const s = JSON.stringify({ start: L.start, seen: L.seen, code: L.code });
  try { fs.writeFileSync(LF, s); } catch { } try { fs.writeFileSync(LF2, s); } catch { }
  return L;
}
function verify(code) {
  const [a, g] = String(code).trim().split('.');
  const raw = Buffer.from(a, 'base64url'), sig = Buffer.from(g, 'base64url');
  const key = crypto.createPublicKey({ key: PUB, format: 'jwk' });
  if (!crypto.verify('sha256', raw, { key, dsaEncoding: 'ieee-p1363' }, sig)) throw new Error('bad sig');
  return JSON.parse(raw.toString('utf8'));
}
function licStatus() {
  const L = readLic(), n = Date.now();
  if (L.code && !L.tamper) {
    try {
      const p = verify(L.code);
      if (p.id === MID) {
        if (!p.exp) return { k: 'active', id: MID, br: p.br || 1, plan: p.plan, left: null };
        const l = Math.ceil((p.exp - n) / DAY); if (l > 0) return { k: 'active', id: MID, br: p.br || 1, plan: p.plan, left: l };
      }
    } catch { }
  }
  const l = 7 - Math.floor((n - L.start) / DAY);
  return !L.tamper && l > 0 ? { k: 'trial', id: MID, br: 1, left: l } : { k: 'expired', id: MID, br: 1, left: 0, tamper: L.tamper };
}
ipcMain.handle('lic:status', () => licStatus());
ipcMain.handle('lic:activate', (_, code) => {
  try {
    const p = verify(code);
    if (p.id !== MID) return { ok: false, error: 'الكود ده لجهاز تاني' };
    const L = readLic(); const s = JSON.stringify({ start: L.start, seen: L.seen, code: String(code).trim() });
    fs.writeFileSync(LF, s); try { fs.writeFileSync(LF2, s); } catch { }
    return { ok: true, status: licStatus() };
  } catch { return { ok: false, error: 'كود غير صحيح' }; }
});
ipcMain.handle('app:info', () => ({ ver: app.getVersion(), id: MID, data: UD, platform: process.platform }));

// ---------- window ----------
function create() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1366, height: 800, minWidth: 1000, minHeight: 640, show: false, backgroundColor: '#0a0e22',
    title: 'OFFSIDE', icon: path.join(__dirname, 'build', 'icon.ico'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith('file://')) e.preventDefault(); });
  win.on('closed', () => { win = null; });
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
module.exports = { verify, machineId };
