// Guscio desktop: apre la web app in una finestra nativa (Windows / macOS / Linux).
const { app, BrowserWindow, session, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const SITE_HOSTS = ['mixmafia.vercel.app'];
// aggiornamenti automatici dai Release GitHub: scarica in background e installa alla chiusura
let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch { /* in sviluppo senza dipendenze */ }
function createWindow() {
  const win = new BrowserWindow({
    width: 1500, height: 950, minWidth: 1100, minHeight: 720, backgroundColor: '#0b0d12',
    title: 'MixMafia', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') }
  });
  // i link esterni (sito MixMafia, collegamento account) si aprono nel browser predefinito
  // le pagine MixMafia (accesso, collegamento, pagamento) si aprono in una finestra dentro l'app;
  // gli altri link esterni nel browser predefinito
  win.webContents.setWindowOpenHandler(({ url }) => {
    let host = '';
    try { host = new URL(url).hostname; } catch {}
    if (SITE_HOSTS.includes(host)) {
      return { action: 'allow', overrideBrowserWindowOptions: { parent: win, modal: true, width: 560, height: 820, autoHideMenuBar: true, backgroundColor: '#0b0d12', title: 'MixMafia', icon: path.join(__dirname, 'icon.png') } };
    }
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadFile(path.join(__dirname, 'index.html'));
}
// l'audio deve partire anche senza clic iniziale e non rallentare in background
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// ---------- chiavette: come sulle console, si vedono appena inserite ----------
// Si considerano solo le unità con "Engine Library" o "PIONEER" e si leggono soltanto, mai scritte.
let drives = [];
function candidates() {
  if (process.platform === 'win32') { const out = []; for (let c = 68; c <= 90; c++) out.push(String.fromCharCode(c) + ':\\'); return out; }
  const dirs = process.platform === 'darwin' ? ['/Volumes'] : ['/media/' + os.userInfo().username, '/run/media/' + os.userInfo().username, '/media', '/mnt'];
  const out = [];
  for (const d of dirs) { try { for (const n of fs.readdirSync(d)) out.push(path.join(d, n)); } catch { } }
  return out;
}
function scanDrives() {
  const list = [];
  for (const r of candidates()) {
    try {
      const engine = fs.existsSync(path.join(r, 'Engine Library', 'Database2', 'm.db')), pioneer = fs.existsSync(path.join(r, 'PIONEER', 'rekordbox', 'export.pdb'));
      if (engine || pioneer) list.push({ root: r, name: path.basename(r) || r.replace(/[\\/:]+$/, ''), engine, pioneer });
    } catch { }
  }
  return list;
}
function inside(root, rel) {
  if (!drives.some(d => d.root === root)) throw new Error('unità non collegata');
  const p = path.resolve(root, String(rel || '').replace(/^[\\/]+/, ''));
  if (p !== path.resolve(root) && !p.startsWith(path.resolve(root) + path.sep)) throw new Error('percorso non valido');
  return p;
}
ipcMain.handle('usb:drives', () => drives);
ipcMain.handle('usb:list', async (e, root, rel) => {
  const dir = inside(root, rel), out = [];
  for (const d of await fs.promises.readdir(dir, { withFileTypes: true })) {
    if (d.isDirectory()) out.push({ name: d.name, dir: true });
    else if (d.isFile()) { try { const st = await fs.promises.stat(path.join(dir, d.name)); out.push({ name: d.name, dir: false, size: st.size, mtime: st.mtimeMs }); } catch { } }
  }
  return out;
});
ipcMain.handle('usb:stat', async (e, root, rel) => { const st = await fs.promises.stat(inside(root, rel)); return { size: st.size, mtime: st.mtimeMs }; });
ipcMain.handle('usb:read', async (e, root, rel, start, end) => {
  const p = inside(root, rel);
  if (start == null) return fs.promises.readFile(p);
  const fh = await fs.promises.open(p, 'r');
  try { const n = Math.max(0, end - start), buf = Buffer.alloc(n); const { bytesRead } = await fh.read(buf, 0, n, start); return buf.subarray(0, bytesRead); } finally { await fh.close(); }
});
function pollDrives() {
  const list = scanDrives();
  if (JSON.stringify(list) !== JSON.stringify(drives)) { drives = list; for (const w of BrowserWindow.getAllWindows()) w.webContents.send('usb:changed', drives); }
}

app.whenReady().then(() => {
  drives = scanDrives(); setInterval(pollDrives, 3000);
  // console DJ: consente l'accesso MIDI senza chiedere ogni volta
  const allow = new Set(['midi', 'midiSysex']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(allow.has(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => allow.has(perm));
  createWindow();
  if (autoUpdater && app.isPackaged) autoUpdater.checkForUpdatesAndNotify().catch(() => {});
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
