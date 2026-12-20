// Guscio desktop: apre la web app in una finestra nativa (Windows / macOS / Linux).
const { app, BrowserWindow, session, shell } = require('electron');
const path = require('path');
const SITE_HOSTS = ['mixmafia.vercel.app'];
// aggiornamenti automatici dai Release GitHub: scarica in background e installa alla chiusura
let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch { /* in sviluppo senza dipendenze */ }
function createWindow() {
  const win = new BrowserWindow({
    width: 1500, height: 950, minWidth: 1100, minHeight: 720, backgroundColor: '#0b0d12',
    title: 'MixMafia', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false }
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
app.whenReady().then(() => {
  // console DJ: consente l'accesso MIDI senza chiedere ogni volta
  const allow = new Set(['midi', 'midiSysex']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(allow.has(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => allow.has(perm));
  createWindow();
  if (autoUpdater && app.isPackaged) autoUpdater.checkForUpdatesAndNotify().catch(() => {});
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
