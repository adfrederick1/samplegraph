import AppTauri from "./AppTauri";
import { isTauri } from "./lib/tauri";

export default function App() {
  if (!isTauri()) {
    return (
      <div className="graph-status">
        SampleGraph runs in the Tauri shell. From the repo root, run: npm run dev:tauri
      </div>
    );
  }
  return <AppTauri />;
}