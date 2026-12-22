# ADR 04: PCA as Default Dimensionality Reduction, UMAP Optional

## Status
Accepted

## Context
SampleGraph needs to project high-dimensional audio embeddings (512-dim CLAP,
2048-dim PANNs) down to 3D coordinates for the graph visualization. The main
candidates are PCA, UMAP, and t-SNE. We also need to consider the eventual
migration to a compiled Rust binary where Python libraries will not be available.

## Decision
Use PCA as the default projection method. Offer UMAP as an optional
higher-quality mode.

## Tradeoffs

### PCA (Principal Component Analysis)

PCA finds the linear subspace that preserves the most variance. It is
equivalent to truncated SVD on the centered data matrix.

Strengths:
- **Deterministic**: same input always produces same output. No random seed
  sensitivity, no hyperparameter tuning.
- **Fast**: O(n * d * k) where n=samples, d=features, k=components. For 1,000
  samples with 512 features projected to 3D, this is essentially instant.
- **Interpretable**: the principal components often correspond to meaningful
  audio properties. In audio embeddings, PC1 frequently correlates with
  frequency content (bright vs dark), PC2 with noisiness vs tonality, PC3
  with transient vs sustained. This means the 3D axes carry intuitive meaning.
- **Trivially portable to Rust**: PCA is just mean-centering + SVD. Multiple
  mature Rust crates implement it with no external BLAS: `linfa-reduction`,
  `smartcore`, `datarust`, `training-tools`. The `training-tools` crate even
  has a `transform_3d()` method that returns `Vec<[f32; 3]>` using ~80 lines
  of power iteration.
- **Stable across updates**: adding new samples shifts the projection slightly
  but doesn't reorganize the entire layout. Users' spatial memory is preserved.
- **inverse_transform()**: can map 3D coordinates back to the embedding space,
  enabling "what would a sample at this point in the graph sound like?" queries.

Weaknesses:
- **Linear only**: cannot capture non-linear structure. If two genres live on
  a curved manifold in embedding space, PCA may not separate them cleanly.
- **Global structure over local**: preserves overall variance but can produce
  diffuse, overlapping clusters. Nearby points in PCA space are not guaranteed
  to be true neighbors.
- **Less visually striking clusters**: the projections tend to look like
  elliptical clouds rather than the tight, well-separated islands UMAP produces.

### UMAP (Uniform Manifold Approximation and Projection)

UMAP builds a nearest-neighbor graph in high-D and optimizes a low-D embedding
to preserve that graph's topology.

Strengths:
- **Preserves local neighborhoods**: nearby samples in embedding space stay
  nearby in the projection. This means clusters are tight and well-separated.
- **Preserves some global structure**: unlike t-SNE, UMAP retains meaningful
  distances between clusters, not just within them.
- **Visually striking**: produces the most compelling scatter plots in
  published audio visualization research. Clusters "pop."
- **Mature Rust implementations**: `manifolds-rs` (GPU via wgpu, rayon
  parallelism), `umap-rs` (scales to 264M samples), `fast-umap` (GPU
  parametric UMAP with MLX on Apple Silicon).

Weaknesses:
- **Non-deterministic**: different random seeds produce different layouts.
  Users' spatial memory is not stable across re-computations.
- **Hyperparameter sensitive**: `n_neighbors` and `min_dist` significantly
  affect the output. Requires tuning per dataset size.
- **Slower**: O(n * k * log(n)) for the nearest-neighbor graph construction
  plus iterative optimization. Noticeable for 10k+ samples.
- **Harder to debug**: when the projection looks wrong, it is difficult to
  diagnose whether the issue is in the embeddings or the UMAP parameters.
- **No inverse_transform** (non-parametric variant): cannot map coordinates
  back to embedding space.

### t-SNE

Ruled out as a default. Produces good local clusters but distorts global
structure, is slower than UMAP, more parameter-sensitive (perplexity), and
does not scale well. Research papers on audio visualization consistently
recommend UMAP over t-SNE.

### The Straightforward Linear Algebra Approach

PCA is fundamentally just:
1. Center the data: subtract the mean embedding
2. Compute the covariance matrix: X_centered^T * X_centered / (n - 1)
3. Eigendecompose (or SVD): take the top 3 eigenvectors
4. Project: multiply each embedding by the 3 eigenvectors

This is about 20 lines of linear algebra with no special libraries. For the
Rust binary, it can be implemented with just `ndarray` and `ndarray-linalg`,
or even with raw f32 arrays and a power iteration loop (as `training-tools`
demonstrates in ~80 lines).

## Practical Recommendation

For SampleGraph's use case (1,000-10,000 samples, 512-dim CLAP embeddings):

| Scenario | Use |
|----------|-----|
| Default 3D layout | PCA -- instant, deterministic, portable |
| "Explore clusters" mode | UMAP -- toggled on by user, recomputed in background |
| Warm-start for force-directed graph | PCA -- gives nodes reasonable starting positions |
| New sample added | PCA -- incremental projection via stored components |

## Consequences
- PCA is the only projection shipped in the initial Rust binary
- UMAP is available in the Python prototyping phase and can be added to the
  Rust binary later via `manifolds-rs` or `umap-rs` if users request it
- The force-directed graph layout (d3-force-3d) will often override PCA
  positions anyway -- PCA mainly matters for the scatter/projection view
  and for warm-starting the force simulation
- Axes in the PCA projection view could be labeled with their approximate
  audio meaning (e.g., "brightness", "noisiness") for interpretability
