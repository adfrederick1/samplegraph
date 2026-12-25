/// <reference types="vite/client" />

interface SampleGraphBridge {
  readAudioFile: (filePath: string) => Promise<ArrayBuffer | Uint8Array>;
}

interface Window {
  samplegraph?: SampleGraphBridge;
}