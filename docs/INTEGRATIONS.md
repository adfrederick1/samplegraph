# Integrations

External tools, libraries, MCP servers, and services used in SampleGraph.

## Audio Analysis Libraries

### Essentia
- **What**: comprehensive audio analysis library with MusicExtractor
- **Provides**: BPM, key/scale, loudness, beat positions, MFCCs, spectral features
- **Also**: TensorFlow models for genre (400+ labels), mood, and instrument classification
- **Install**: `pip install essentia`
- **Docs**: https://essentia.upf.edu/

### librosa
- **What**: Python library for audio and music analysis
- **Provides**: BPM via `beat_track()`, chroma features for key detection, onset detection
- **Use case**: supplementary analysis when Essentia results need a second opinion
- **Install**: `pip install librosa`
- **Docs**: https://librosa.org/

## Neural Audio Models

### CLAP (Contrastive Language-Audio Pretraining)
- **Model**: `laion/clap-htsat-unfused`
- **What**: maps audio and text into the same 512-dimensional embedding space
- **Use case**: semantic search ("punchy 808" finds matching samples), similarity,
  and the foundation for auto-tagging
- **Checkpoint**: `630k-audioset-best.pt` (recommended for music)
- **Docs**: https://github.com/LAION-AI/CLAP

### PANNs (Pretrained Audio Neural Networks)
- **Model**: CNN14
- **What**: produces 2048-dimensional audio embeddings
- **Use case**: similarity search, downstream classification (genre, instrument, mood)
- **Install**: `pip install panns-inference`
- **Docs**: https://github.com/qiuqiangkong/panns_inference

## Splice Integration

### sounds.db
- **What**: SQLite database maintained by the Splice desktop app
- **Location (macOS)**: `~/Library/Application Support/com.splice.Splice/users/default/<username>/sounds.db`
- **Location (Windows)**: `C:\Users\<user>\AppData\Local\SpliceSettings\users\default\<username>\sounds.db`
- **Alternative**: export via Splice Settings > Download logs (zip containing sounds.db)

### sounds.db Schema (as discovered on this machine)

**`samples` table**:
| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER PK | Auto-increment ID |
| local_path | TEXT | Absolute path to the audio file on disk |
| audio_key | TEXT | Musical key (e.g., "f#", "c", "g") |
| bpm | INTEGER | Tempo in beats per minute |
| chord_type | INTEGER | Major/minor encoding |
| duration | INTEGER | Duration in milliseconds |
| file_hash | TEXT UNIQUE | Content hash for deduplication |
| filename | TEXT | Original filename |
| genre | INTEGER | Per-sample genre (sparse -- mostly null) |
| pack_uuid | TEXT FK | Foreign key to packs table |
| sample_type | INTEGER | "oneshot" or "loop" |
| tags | TEXT | Comma-separated multi-label tags |
| popularity | INTEGER | Popularity score |
| purchased_at | TIMESTAMP | When the sample was added to library |
| waveform_url | TEXT | URL for waveform image |
| provider_name | TEXT | Content provider |

**`packs` table**:
| Column | Type | Description |
|--------|------|-------------|
| uuid | TEXT UNIQUE | Pack identifier |
| name | TEXT | Pack display name (e.g., "Rage Trap Beats") |
| description | TEXT | Pack description text |
| cover_url | TEXT | Pack cover art URL |
| genre | TEXT | Pack-level genre (well-populated: trap, house, dancehall, etc.) |
| permalink | TEXT | URL back to Splice |
| provider_name | TEXT | Producer / label |

**Key insight**: the per-sample `genre` column is mostly empty. Use `packs.genre`
(joined via `pack_uuid`) for reliable genre information. The `tags` field is the
richest per-sample metadata source.

### Sample files on disk
- **Location**: `~/Splice/sounds/packs/<Pack Name>/...`
- **Formats**: `.wav`, `.aif`, `.mp3`, `.flac`
- **Important**: never move or rename files in the Splice folder -- this breaks
  Splice sync.

## Vector Database

### Qdrant
- **What**: vector similarity search engine
- **Mode**: local path mode (embedded, no server process needed)
- **Use case**: stores CLAP (512-dim) and PANNs (2048-dim) embeddings per sample.
  Powers semantic search and "find similar" features.
- **Install**: `pip install qdrant-client`
- **Docs**: https://qdrant.tech/documentation/

## Graph Visualization

### react-force-graph
- **What**: React component for 2D/3D force-directed graphs built on d3-force
- **Use case**: primary graph visualization for the sample graph
- **Install**: `npm install react-force-graph-2d` (or `-3d` for 3D mode)
- **Docs**: https://github.com/vasturiano/react-force-graph

### Sigma.js + Graphology
- **What**: WebGL-accelerated graph rendering (Sigma.js) with graph theory
  algorithms (Graphology)
- **Use case**: upgrade path for large libraries (10k+ samples) where d3 struggles
- **Install**: `npm install sigma graphology`
- **Docs**: https://www.sigmajs.org/, https://graphology.github.io/

### UMAP (Uniform Manifold Approximation and Projection)
- **What**: dimensionality reduction for projecting high-dim embeddings to 2D/3D
- **Use case**: alternative visualization mode showing CLAP embedding space as a
  scatter plot. Also used to warm-start force-directed layout positions.
- **Install**: `pip install umap-learn`

## Desktop Application

### Electron
- **What**: desktop application framework (Chromium + Node.js)
- **Key API**: `webContents.startDrag({ file, icon })` for native drag-to-DAW
- **Confirmed working**: audio file drag into Ableton Live, Logic Pro, FL Studio
- **Docs**: https://www.electronjs.org/docs/latest/tutorial/native-file-drag-drop

### Web Audio API
- **What**: browser-native audio playback and processing
- **Use case**: sample preview, hover-to-audition, BPM-synced loop playback,
  waveform rendering
- **Docs**: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API

## MCP Servers (Development Tooling)

See `.cursor/mcp.json` for the configured MCP servers. These accelerate
development by giving the AI assistant direct access to relevant tools.

### audiojs/audio
- **Purpose**: audio analysis during development (BPM, key, loudness, denoise, EQ)
- **Transport**: stdio
- **Install**: `npx -y audio --mcp`
- **Registry**: https://registry.modelcontextprotocol.io/v0/servers/io.github.audiojs%2Faudio

### SQLite MCP (splice-db)
- **Purpose**: query your Splice `sounds.db` during development without writing
  custom scripts. Inspect schema, run SELECT queries, explore metadata.
- **Transport**: stdio
- **Install**: `npx -y @anthropic-ai/mcp-server-sqlite`

### Qdrant MCP
- **Purpose**: semantic memory layer for storing and retrieving sample embeddings
  during development
- **Transport**: stdio
- **Install**: `uvx mcp-server-qdrant`
- **Registry**: https://github.com/qdrant/mcp-server-qdrant

### Figma MCP (optional)
- **Purpose**: design-to-code workflow. Design UI in Figma, extract as
  React+Tailwind via `get_design_context`, take screenshots for verification.
- **Transport**: remote (https://mcp.figma.com/mcp)
- **Docs**: https://developers.figma.com/docs/figma-mcp-server/

### mcp-app-desktop (optional)
- **Purpose**: launch, screenshot, and debug the Electron app from an MCP agent.
  Auto-detects framework, provides DOM interaction and IPC tools.
- **Transport**: stdio
- **Install**: `npx -y mcp-app-desktop`
- **Docs**: https://github.com/dev-toolings/mcp-electron

## Open-Source References

Projects with relevant code and approaches:

- **[sample-tagger](https://github.com/CliveBanner/sample-tagger)**: PANNs embeddings,
  CLAP semantic search, UMAP visualization, logistic regression classifier.
  Most architecturally similar to SampleGraph's backend.
- **[splorganizer](https://github.com/ebai101/splorganizer)**: reads Splice sounds.db
  and creates symlink-based organization.
- **[splice-alt](https://github.com/erelsop/splice-alt)**: Rust daemon + browser
  extension for Splice metadata capture and organization.
- **[apple-loops-scripts](https://github.com/geoffmyers/apple-loops-scripts)**:
  Splice DB reader with metadata extraction and format conversion.
- **[splice-sample-explorer](https://github.com/brianshano/splice-sample-explorer)**:
  single-HTML sample browser that reads Splice folder structure.
- **[music-CLAP](https://github.com/GabinVr/music-CLAP)**: contrastive training
  with MERT + BGE on 5K custom samples. Good reference for dataset pipeline.
- **[dj-tagger](https://github.com/Dinpo/dj-tagger)**: Essentia-based ML tagger
  that writes genre/energy/mood into file metadata.

## Competitive Landscape

Existing tools and what they lack compared to SampleGraph:

| Tool | Has Map | Has Graph (edges) | Semantic Search | Auto-Tags | DAW Drag |
|------|---------|-------------------|-----------------|-----------|----------|
| Curate ($69) | Galaxy scatter | No | Yes (NL) | Yes (ML) | Yes |
| Vibseek Studio | Similarity map | No | No | Partial | Yes |
| SoundView (EUR 35) | Similarity map | No | No (text filter) | Yes | Yes (VST) |
| AudioMap Mini | 2D scatter | No | No | Partial | Yes |
| Sononym | Similarity browse | No | Similarity | Yes (AI) | No |
| SampleSorter AI | Similarity map | No | No | No | Yes (VST) |
| **SampleGraph** | **Force graph** | **Yes** | **Yes (CLAP)** | **Yes** | **Yes** |

SampleGraph's differentiator is the true graph with explicit relational edges,
dynamic reconfiguration, and the semantic search + auto-tagging pipeline.
