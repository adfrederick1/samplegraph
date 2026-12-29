# Graph performance benchmark summary

Measured against `tmp-perf-baseline.json` (pre-change estimates from code audit).
Latest run: `tmp-perf-latest.json`. Automated diff: `tmp-perf-comparison.json`.

## Changes applied (working set)

| ID | Change | Status |
|----|--------|--------|
| B1 | Shared `SphereGeometry(r, 8, 6)` -- 96 tris/node vs 560 (was 20x14 segments) | Kept |
| B2 | Shared material cache (color-keyed `MeshStandardMaterial` pool) -- ~15-20 materials instead of 4,296 unique | Kept |
| B3 | `warmupTicks={100}`, `cooldownTicks={300}`, `cooldownTime={6000}` | Kept |
| B4 | `d3AlphaDecay={0.05}`, `d3VelocityDecay={0.35}` -- faster simulation settling | Kept |
| B5 | Cluster centroids use `Map` node lookup instead of linear scan | Kept |

| ID | Change | Status |
|----|--------|--------|
| X1 | `forceEngine="ngraph"` -- failed to spread nodes with low cooldown | Reverted |
| X2 | `optimizeNodeRendering` / `optimizeLinkRendering` -- caused 0 draw calls, rendering failure | Reverted |
| X3 | `autoReset=false` on renderer.info -- caused stats accumulation | Reverted |
| X4 | Removing `nodeThreeObject` for `nodeColor`/`nodeVal` -- lost custom material look | Reverted |

Instrumentation: `usePerfStats` hook, dev `PerfOverlay`, `window.__SAMPLEGRAPH_PERF__`,
`window.__SAMPLEGRAPH_GRAPH__`, `npm run validate-ui` captures JSON.

## Results (4,296 nodes, 10,459 links, genre+key edges)

### Interactive browser (non-headless, with GPU)

| Metric | Pre (estimate) | Post (measured) | Delta |
|--------|----------------|-----------------|-------|
| FPS (Tag Connections) | ~20 | 97-118 | +77-98 |
| FPS (Sonic Similarity) | ~15 | 65-78 | +50-63 |
| Triangles (Tag Connections) | ~960,000 | ~302,000-342,000 | -64% |
| Triangles (Sonic Similarity) | ~960,000 | ~548,000-595,000 | -38% |
| Geometries | ~8,600 | 4 | -99.95% |
| Textures | ~120 | 2-26 | -78% to -98% |
| Draw calls (Tag Connections) | ~14,500 | ~11,000-11,200 | -23% |
| Draw calls (key edges only) | -- | ~5,100 | -- |
| Warmup to engine stop | ~3,000 ms | ~8,200-8,400 ms | +5,200 ms |

Note: Warmup increased because `cooldownTicks={300}` and `cooldownTime={6000}` let the
force simulation run longer for better layout quality. With the original `cooldownTicks=0`
the layout snapped immediately but produced poor node spreading.

### Headless Puppeteer benchmark (`npm run validate-ui`)

| Metric | Value |
|--------|-------|
| FPS | 56.9 (software WebGL) |
| Draw calls | 14,757 |
| Triangles | 594,700 |
| Geometries | 4 |
| Textures | 2 |
| Warmup | 8,228 ms |
| Sonic Similarity switch | 2,740 ms |
| Total page load + settle | 33,902 ms |

Headless draw calls are higher than interactive because there is no frustum culling
benefit from camera angle/zoom.

## Verified features (post-optimization)

- Tag Connections layout: nodes spread with cluster labels
- Sonic Similarity layout: PCA projection with all 4,296 nodes visible
- Layout round-trip: Tag -> Sonic -> Tag works without errors
- Color By switching: Genre, Key (with correct legend)
- Edge toggles: Genre on/off, density updates correctly
- Search/filter: "kick" filters to 421 samples
- Node click + info panel: visible in automated screenshot
- PerfOverlay: visible in dev mode with accurate stats
- All 30 backend + 13 frontend tests pass

## How to re-run

```bash
make dev-backend
cd frontend && npm run dev
# another terminal:
cd frontend && npm run validate-ui
```

Use the bottom-right perf overlay in dev for live draw calls and triangles while interacting.

## Known follow-ups

- Draw calls still ~11,000-15,000 (1 per node + 1 per link). The library's
  `optimizeNodeRendering` InstancedMesh path could reduce this to ~20 but has
  compatibility issues with layout switching and the ngraph engine.
- Worker-side force layout would unblock the main thread during simulation.
- Custom `LineSegments` for edges could batch all edges into 1 draw call.
- Warmup time (8.2s) could be reduced by lowering `cooldownTicks` at the cost
  of layout quality, or by implementing progressive/incremental layout.
