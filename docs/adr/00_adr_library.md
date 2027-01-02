# Architecture Decision Records

| ADR | File | Summary |
|-----|------|---------|
| 01 | [01_electron_over_tauri.md](01_electron_over_tauri.md) | Chose Electron over Tauri for the prototyping phase |
| 02 | [02_python_sidecar_architecture.md](02_python_sidecar_architecture.md) | Python as a sidecar process rather than Node native modules |
| 03 | [03_splice_db_direct_read.md](03_splice_db_direct_read.md) | Read Splice sounds.db directly rather than re-extracting metadata |
| 04 | [04_pca_default_projection.md](04_pca_default_projection.md) | PCA as default dimensionality reduction, UMAP optional |
| 05 | [05_tauri_rust_migration_path.md](05_tauri_rust_migration_path.md) | Planned migration from Electron/Python to Tauri/Rust/ONNX |
| 06 | [06_3d_graph_visualization.md](06_3d_graph_visualization.md) | 3D graph as the primary visualization via react-force-graph-3d |
| 07 | [07_audio_file_preservation.md](07_audio_file_preservation.md) | Optional local audio cache to preserve files after subscription lapse |
| 08 | [08_tag_hierarchy_design.md](08_tag_hierarchy_design.md) | Five-dimension tag hierarchy, unmapped staging, presets, and sessions |
| 09 | [09_pre_ml_tech_debt.md](09_pre_ml_tech_debt.md) | Modularize backend, split CSS, centralize config before ML phase |
| 10 | [10_clap_classifier_heads.md](10_clap_classifier_heads.md) | Frozen CLAP embeddings plus pack-stratified MLP classifier heads |
| 11 | [11_post_electron_restructure.md](11_post_electron_restructure.md) | Rename backend/ml layout; shared defaults; remove FastAPI dead code |
| 12 | [12_lightweight_click_path.md](12_lightweight_click_path.md) | No snapshot rebuild on selection/playback; lightweight ClickNodeResult |
| 13 | [13_lufs_volume_normalization.md](13_lufs_volume_normalization.md) | EBU R128 LUFS normalization with median-calibrated target |
| 14 | [14_hover_prefetch_progressive_panel.md](14_hover_prefetch_progressive_panel.md) | Hover prefetch + LRU cache + flushSync skeleton for progressive panel |
| 15 | [15_onnx_inference_pipeline.md](15_onnx_inference_pipeline.md) | ONNX Runtime ingest pipeline, export tooling, Rust inference, incremental PCA |
| 16 | [16_staged_progress_ux.md](16_staged_progress_ux.md) | Staged import progress bar with benchmark-calibrated stage weights |
| 17 | [17_onnx_bundle_in_app_resources.md](17_onnx_bundle_in_app_resources.md) | Ship ONNX weights inside Tauri app Resources for release inference |
| 18 | [18_first_run_onboarding_flow.md](18_first_run_onboarding_flow.md) | First-run WelcomeFlow, Rust Splice discovery, and empty-library UX |
| 19 | [19_key_quality_and_pitch_filter_hierarchy.md](19_key_quality_and_pitch_filter_hierarchy.md) | Unspecified pitch stays pitch-only; Major/Minor nest under pitch for filters |
| 20 | [20_genre_best_guess_fallback.md](20_genre_best_guess_fallback.md) | Genre classifier best-guess (below threshold) as last-resort color/edge fallback |
| 21 | [21_dual_platform_release_bundling.md](21_dual_platform_release_bundling.md) | Dual-platform ONNX bundling, Windows NSIS setup.exe, root release/ artifacts |
| 22 | [22_azure_artifact_signing.md](22_azure_artifact_signing.md) | Windows Authenticode via Azure Artifact Signing (accepted, not implemented) |
