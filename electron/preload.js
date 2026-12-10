const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  selectFolder: () => ipcRenderer.invoke("select-storage-folder"),
  isDesktop: () => ipcRenderer.invoke("is-desktop"),
  savePdf: (options) => ipcRenderer.invoke("save-pdf", options),
});
