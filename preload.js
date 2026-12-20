'use strict';
const { contextBridge, ipcRenderer: ipc } = require('electron');
contextBridge.exposeInMainWorld('offside', {
  desktop: true,
  load: () => ipc.sendSync('db:load'),
  save: j => ipc.invoke('db:save', j),
  saveSync: j => ipc.sendSync('db:saveSync', j),
  print: o => ipc.invoke('print:html', o),
  pdf: o => ipc.invoke('print:pdf', o),
  printers: () => ipc.invoke('print:list'),
  drawer: p => ipc.invoke('drawer:open', p),
  saveFile: (name, data, filters) => ipc.invoke('file:save', { name, data, filters }),
  openFile: () => ipc.invoke('file:open'),
  pickBackupDir: () => ipc.invoke('backup:pickDir'),
  backupInfo: () => ipc.invoke('backup:info'),
  openFolder: w => ipc.invoke('app:openFolder', w),
  lic: () => ipc.invoke('lic:status'),
  activate: c => ipc.invoke('lic:activate', c),
  info: () => ipc.invoke('app:info')
});
