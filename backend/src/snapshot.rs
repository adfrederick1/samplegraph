use crate::clusters::compute_cluster_labels;
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::filter::{children_map_from_hierarchy, filter_graph};
use crate::graph_build::{build_graph, compute_edge_radius};
use crate::models::{
    GraphFilters, GraphSnapshot, HierarchyNodeRecord, SampleRow, SimilarNeighbor, SnapshotLink,
    SnapshotNode, ViewConfig,
};
use crate::palette::{apply_node_colors, build_legend};
use crate::state::AppState;
use std::collections::HashMap;

pub(crate) fn similar_neighbor_from_node(node: &SnapshotNode, score: f64) -> SimilarNeighbor {
    SimilarNeighbor {
        id: node.id,
        score,
        name: node.name.clone(),
        genre: node.genre.clone(),
        key: node.key.clone(),
        sample_type: node.r#type.clone(),
        bpm: node.bpm,
        pack: node.pack.clone(),
    }
}

/// Cached result of the expensive graph-build pipeline (DB, edges, filter).
/// Colors are NOT baked in -- they're applied on each snapshot so color
/// changes don't require a full rebuild.
pub struct GraphCache {
    pub nodes: Vec<SnapshotNode>,
    pub links: Vec<SnapshotLink>,
    pub hierarchy: Vec<HierarchyNodeRecord>,
    pub samples_by_id: HashMap<i64, SampleRow>,
    /// Monotonic counter so the frontend knows when graph structure changed.
    pub generation: u64,
}

impl AppState {
    /// Invalidate the graph cache so the next snapshot rebuilds from scratch.
    pub fn invalidate_graph(&mut self) {
        self.graph_cache = None;
    }

    /// Full rebuild of graph structure (DB -> build -> filter).
    /// Result is cached until `invalidate_graph()`.
    pub(crate) fn ensure_graph_cache(&mut self) -> AppResult<()> {
        if self.graph_cache.is_some() {
            return Ok(());
        }

        let t0 = std::time::Instant::now();
        let samples = self.db.get_all_samples()?;
        let canonical = self.db.get_canonical_tags_by_sample()?;
        let hierarchy = self.db.list_hierarchy_nodes()?;
        let children_map = children_map_from_hierarchy(&hierarchy);

        let edge_types: Vec<String> = self
            .view
            .active_edges
            .iter()
            .filter(|(_, on)| **on)
            .map(|(k, _)| k.clone())
            .collect();

        let (mut nodes, mut links) = build_graph(&samples, &edge_types, &canonical, &hierarchy);

        let samples_by_id: HashMap<i64, SampleRow> =
            samples.iter().map(|s| (s.id, s.clone())).collect();
        for node in &mut nodes {
            node.canonical_tags = canonical.get(&node.id).cloned();
        }

        (nodes, links) = filter_graph(
            nodes,
            links,
            &samples,
            &canonical,
            &self.view.filters,
            &children_map,
            &hierarchy,
        );

        self.graph_generation += 1;
        let node_count = nodes.len();
        let link_count = links.len();
        self.graph_cache = Some(GraphCache {
            nodes,
            links,
            hierarchy,
            samples_by_id,
            generation: self.graph_generation,
        });

        log::info!(
            "ensure_graph_cache: built {} nodes, {} links, {}ms",
            node_count,
            link_count,
            t0.elapsed().as_millis()
        );

        Ok(())
    }

    /// Build a snapshot from the cached graph + current selection/playback
    /// state.  Colors are applied fresh each time (cheap).  Graph structure
    /// is only rebuilt when the cache is invalidated.
    pub fn rebuild_snapshot(&mut self) -> AppResult<GraphSnapshot> {
        let t0 = std::time::Instant::now();
        self.ensure_graph_cache()?;
        let cache = self.graph_cache.as_ref().unwrap();

        let mut nodes = cache.nodes.clone();
        let mut links = cache.links.clone();

        // Apply colors based on current color_by (not cached)
        let selected_genre_ids: Vec<String> = self.view.filters.hierarchy_tag_ids.clone();
        apply_node_colors(
            &mut nodes,
            &cache.samples_by_id,
            &self.view.color_by,
            &cache.hierarchy,
            &selected_genre_ids,
        );

        if let Some(primary) = self.selection.selected_id {
            if self.similar_neighbors.is_empty() {
                let similar = self.db.find_similar(primary, 5)?;
                self.similar_neighbors = similar
                    .into_iter()
                    .filter_map(|(id, score)| {
                        nodes
                            .iter()
                            .find(|n| n.id == id)
                            .map(|n| similar_neighbor_from_node(n, score))
                    })
                    .collect();
            } else {
                self.similar_neighbors = self
                    .similar_neighbors
                    .iter()
                    .map(|s| {
                        nodes
                            .iter()
                            .find(|n| n.id == s.id)
                            .map(|n| similar_neighbor_from_node(n, s.score))
                            .unwrap_or_else(|| s.clone())
                    })
                    .collect();
            }
        } else {
            self.similar_neighbors.clear();
        }

        let cluster_labels = compute_cluster_labels(&nodes, &links, 8);
        let legend = build_legend(
            &nodes,
            &self.view.color_by,
            &cache.samples_by_id,
            &cache.hierarchy,
            &selected_genre_ids,
        );

        let radius = compute_edge_radius(links.len(), nodes.len());
        let max_possible = (nodes.len() * nodes.len().saturating_sub(1)) / 2;
        let pct = if max_possible == 0 {
            0.0
        } else {
            (links.len() as f64 / max_possible as f64) * 100.0
        };
        let density_note = format!("Density: {:.2}% -- edge radius {:.2}", pct, radius);

        // For projection mode, pin positions from PCA (no tag edges in embedding space).
        if self.view.layout_mode == "projection" {
            let pca = self.db.get_pca_positions()?;
            // DB PCA coords are already scaled to scene space in Python (PCA_SCENE_SCALE).
            crate::layout::apply_projection_positions(&mut nodes, &pca, 1.0);
            links.clear();
        }
        // Force mode: D3 in the browser handles layout.

        log::info!(
            "rebuild_snapshot: {} nodes, {} links, layout={}, {}ms",
            nodes.len(),
            links.len(),
            self.view.layout_mode,
            t0.elapsed().as_millis()
        );

        let info_node = self
            .selection
            .hovered_id
            .or(self.selection.selected_id)
            .and_then(|id| nodes.iter().find(|n| n.id == id).cloned());

        // Compute available filter options from the full (unfiltered) sample set
        let mut key_set = std::collections::HashSet::new();
        let mut type_set = std::collections::HashSet::new();
        for s in cache.samples_by_id.values() {
            let group = crate::key_parser::key_group_id(s);
            if !group.is_empty() {
                key_set.insert(group);
            }
            if !s.sample_type.is_empty() {
                type_set.insert(s.sample_type.clone());
            }
        }
        let mut available_keys: Vec<String> = key_set.into_iter().collect();
        available_keys.sort();
        let mut available_types: Vec<String> = type_set.into_iter().collect();
        available_types.sort();

        Ok(GraphSnapshot {
            nodes,
            links,
            cluster_labels,
            legend,
            selection: self.selection.clone(),
            playing_id: crate::audio::playing_id(),
            layout_mode: self.view.layout_mode.clone(),
            color_by: self.view.color_by.clone(),
            active_edges: self.view.active_edges.clone(),
            filters: self.view.filters.clone(),
            density_note,
            similar_neighbors: self.similar_neighbors.clone(),
            info_node,
            hierarchy_nodes: cache.hierarchy.clone(),
            play_error: self.play_error.clone(),
            graph_generation: cache.generation,
            available_keys,
            available_types,
        })
    }

    pub fn apply_view_patch(
        &mut self,
        color_by: Option<String>,
        filters: Option<GraphFilters>,
        layout_mode: Option<String>,
        active_edges: Option<HashMap<String, bool>>,
    ) {
        // Color changes do NOT invalidate the graph cache -- colors are
        // applied fresh in rebuild_snapshot.
        if let Some(c) = color_by {
            self.view.color_by = c;
        }

        // These change graph structure -> invalidate.
        let mut structure_changed = false;
        if let Some(f) = filters {
            self.view.filters = f;
            structure_changed = true;
        }
        if let Some(l) = layout_mode {
            if l != self.view.layout_mode {
                self.view.layout_mode = l;
                structure_changed = true;
            }
            self.similar_neighbors.clear();
        }
        if let Some(e) = active_edges {
            self.view.active_edges = e;
            structure_changed = true;
            self.similar_neighbors.clear();
        }

        if structure_changed {
            self.invalidate_graph();
        }
    }
}

pub fn load_default_view(db: &Database) -> AppResult<ViewConfig> {
    let mut view = ViewConfig {
        color_by: "genre".into(),
        active_edges: ViewConfig::default_edges(),
        layout_mode: "force".into(),
        filters: GraphFilters::default(),
    };
    if let Some(config_str) = db.get_default_preset_config()? {
        let v: serde_json::Value =
            serde_json::from_str(&config_str).map_err(|e| AppError(e.to_string()))?;
        if let Some(cb) = v.get("colorBy").and_then(|x| x.as_str()) {
            view.color_by = cb.to_string();
        }
        if let Some(edges) = v.get("activeEdges").and_then(|x| x.as_object()) {
            for (k, val) in edges {
                view.active_edges
                    .insert(k.clone(), val.as_bool().unwrap_or(false));
            }
        }
        if let Some(f) = v.get("filters") {
            if let Ok(partial) = serde_json::from_value::<GraphFilters>(f.clone()) {
                view.filters = partial;
            }
        }
    }
    Ok(view)
}
