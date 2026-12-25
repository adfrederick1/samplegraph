/// <reference types="vite/client" />

interface SampleGraphBridge {
  readAudioFile: (filePath: string) => Promise<ArrayBuffer | Uint8Array>;
  startDrag: (filePaths: string[]) => void;
}

interface Window {
  samplegraph?: SampleGraphBridge;
}