/// <reference types="vite/client" />

interface SampleGraphBridge {
  readAudioFile: (filePath: string) => Promise<ArrayBuffer | Uint8Array>;
  startDrag: (filePaths: string[]) => void;
  exportPng?: () => Promise<string>;
}

interface Window {
  samplegraph?: SampleGraphBridge;
  __SAMPLEGRAPH_DEV__?: {
    getSnapshot: (full?: boolean) => Promise<unknown>;
    clickNode: (id: number) => Promise<unknown>;
    setColorBy: (colorBy: string) => Promise<unknown>;
    setLayoutMode: (mode: string) => Promise<unknown>;
    exportPng: () => Promise<string>;
    perf: () => { graph: unknown; bridge: unknown };
  };
}