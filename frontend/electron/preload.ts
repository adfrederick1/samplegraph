import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("samplegraph", {
  readAudioFile: (filePath: string): Promise<Buffer> =>
    ipcRenderer.invoke("read-audio-file", filePath),
});