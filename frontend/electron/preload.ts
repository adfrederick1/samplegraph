import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("samplegraph", {
  readAudioFile: (filePath: string): Promise<Buffer> =>
    ipcRenderer.invoke("read-audio-file", filePath),
  startDrag: (filePaths: string[]): void =>
    ipcRenderer.send("start-native-drag", filePaths),
});