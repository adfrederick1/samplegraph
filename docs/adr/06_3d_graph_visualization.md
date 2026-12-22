# ADR 06: 3D Graph as Primary Visualization

## Status
Accepted

## Context
SampleGraph's core differentiator is its graph visualization. We need to render in 3D, and choose a rendering library that balances visual
impact, performance, and interactivity. Use 3D as the default graph view, rendered via react-force-graph-3d (Three.js +
WebGL + d3-force-3d). The graph should feel immersive -- orbiting through a
constellation of your sample library.

## Rationale

### Why 3D over 2D
- **Maximum visual pop**: a 3D force-directed graph with colored nodes, glowing
  edges, and depth-of-field is dramatically more striking than a flat scatter plot.
  This is a product that musicians use -- aesthetics matter.
- **Better cluster separation**: the third dimension provides 50% more spatial
  axes for clusters to separate into. Genres that overlap in 2D often separate
  cleanly in 3D.
- **Natural interaction model**: orbit, zoom, and fly-through feel intuitive.
  Producers already work with 3D-ish interfaces in DAWs (mixer faders, spatial
  audio panners).
- **PCA 3D is meaningful**: the top 3 principal components of audio embeddings
  typically capture 40-60% of variance, and the axes often correspond to
  perceptually meaningful dimensions (brightness, noisiness, transient character).

### Library Choice: react-force-graph-3d

| Library | 3D | Max Interactive Nodes | Clustering Force | React API |
|---------|----|-----------------------|-----------------|-----------|
| react-force-graph-3d | Yes | ~170k (instanced) | No (d3-force) | Yes |
| Cosmograph | Yes | 50k+ (GPU sim) | Yes (built-in) | Yes |
| Sigma.js | No (2D only) | 100k+ | No | Yes |
| @cocorof/graphier | Yes | ~5k interactive 3D | No | Yes |

react-force-graph-3d is the best fit because:
- Native 3D with Three.js (orbit controls, lighting, post-processing)
- The June 2025 `nodePositionUpdate` merge enables instanced mesh rendering:
  170k nodes at 30 FPS, 20k nodes at 120+ FPS
- Large community, well-documented, declarative React API
- Supports custom node geometries (spheres, icons, waveform thumbnails)
- WebVR/AR mode available for future exploration

Cosmograph is the upgrade path if we need GPU-accelerated force simulation for
libraries exceeding 50k samples.

### Performance Strategy

For a typical library (1,000-10,000 samples):
- Instanced mesh rendering for nodes (single draw call)
- LineSegments for edges (single draw call)
- Pre-compute layout: `warmupTicks(200)` + `cooldownTicks(0)` to run physics
  before first render, then render statically
- Level-of-detail: show labels only within zoom threshold
- Edge culling: hide edges below a weight threshold at far zoom levels
- Background thread for force simulation (d3-force-3d uses Web Workers)

For large libraries (10k-50k):
- Reduce `nodeResolution` (fewer polygons per sphere)
- Use straight lines instead of curves for edges
- Increase Barnes-Hut theta for faster O(N log N) force approximation
- Consider switching to Cosmograph for GPU-native simulation

## Consequences
- Three.js is a dependency (~150 KB gzipped)
- Requires WebGL 2.0 support (universal on modern browsers/Electron)
- 3D interaction is slightly more complex than 2D (orbit vs pan) -- need
  good defaults for camera position and controls
- Screenshots/exports need a "flatten to 2D" option for sharing
- The 3D scene can support future features: spatial audio preview (sample
  plays from its 3D position), VR mode, animated transitions
