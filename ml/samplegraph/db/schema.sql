CREATE TABLE IF NOT EXISTS samples (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    splice_file_hash TEXT UNIQUE,
    local_path TEXT NOT NULL,
    filename TEXT,
    audio_key TEXT,
    key_quality TEXT,
    bpm INTEGER,
    duration_ms INTEGER,
    sample_type TEXT NOT NULL DEFAULT 'unknown',
    pack_name TEXT,
    pack_genre TEXT,
    genre_guess TEXT,
    provider_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sample_tags (
    sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (sample_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_samples_pack_genre ON samples(pack_genre);
CREATE INDEX IF NOT EXISTS idx_samples_audio_key ON samples(audio_key);
CREATE INDEX IF NOT EXISTS idx_sample_tags_tag ON sample_tags(tag);
CREATE TABLE IF NOT EXISTS tag_hierarchy (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    parent_id TEXT,
    dimension TEXT NOT NULL,
    FOREIGN KEY (parent_id) REFERENCES tag_hierarchy(id)
);
CREATE TABLE IF NOT EXISTS sample_canonical_tags (
    sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
    hierarchy_tag_id TEXT NOT NULL REFERENCES tag_hierarchy(id),
    source TEXT NOT NULL,
    PRIMARY KEY (sample_id, hierarchy_tag_id)
);
CREATE INDEX IF NOT EXISTS idx_canonical_tag ON sample_canonical_tags(hierarchy_tag_id);
CREATE TABLE IF NOT EXISTS unmapped_tags (
    tag TEXT PRIMARY KEY,
    sample_count INTEGER NOT NULL DEFAULT 0,
    suggested_parent TEXT,
    suggested_dimension TEXT,
    reviewed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS user_edits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
    field TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    edited_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    sample_count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS session_samples (
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
    added_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (session_id, sample_id)
);
CREATE TABLE IF NOT EXISTS graph_presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    config TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS embedding_models (
    id TEXT PRIMARY KEY,
    model_name TEXT NOT NULL,
    embedding_dim INTEGER NOT NULL,
    pca_explained_variance TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sample_embeddings (
    sample_id INTEGER NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
    model_id TEXT NOT NULL REFERENCES embedding_models(id),
    vector BLOB NOT NULL,
    pca_x REAL,
    pca_y REAL,
    pca_z REAL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (sample_id, model_id)
);
CREATE INDEX IF NOT EXISTS idx_sample_embeddings_model ON sample_embeddings(model_id);
CREATE TABLE IF NOT EXISTS app_metadata (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);