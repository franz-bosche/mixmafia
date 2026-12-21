// Ponte minimo e in sola lettura verso le chiavette con Engine Library o PIONEER (vedi main.js).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mmUsb', {
  drives: () => ipcRenderer.invoke('usb:drives'),
  list: (root, rel) => ipcRenderer.invoke('usb:list', root, rel),
  stat: (root, rel) => ipcRenderer.invoke('usb:stat', root, rel),
  read: (root, rel, start, end) => ipcRenderer.invoke('usb:read', root, rel, start, end),
  onChange: (cb) => ipcRenderer.on('usb:changed', (e, list) => cb(list))
});
