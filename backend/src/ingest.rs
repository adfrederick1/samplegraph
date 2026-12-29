use crate::db::Database;
use crate::error::AppResult;

const FINGERPRINT_KEY: &str = "splice_db_fingerprint";

/// True when the SampleGraph DB should be re-synced from the Splice catalog.
pub fn needs_sync(db: &Database, splice_fingerprint: &str) -> AppResult<bool> {
    let stored = db.get_app_metadata(FINGERPRINT_KEY)?;
    Ok(stored.as_deref() != Some(splice_fingerprint))
}

/// Record a successful sync fingerprint (full Splice ingest is run offline via Python ML tooling).
#[allow(dead_code)]
pub fn mark_synced(db: &Database, splice_fingerprint: &str) -> AppResult<()> {
    db.set_app_metadata(FINGERPRINT_KEY, splice_fingerprint)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn needs_sync_false_after_mark() {
        let dir = tempdir().unwrap();
        let db = Database::open(&dir.path().join("t.db")).unwrap();
        assert!(needs_sync(&db, "fp1").unwrap());
        mark_synced(&db, "fp1").unwrap();
        assert!(!needs_sync(&db, "fp1").unwrap());
        assert!(needs_sync(&db, "fp2").unwrap());
    }
}
