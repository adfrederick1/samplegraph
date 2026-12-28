# ADR 09: Pre-ML Tech Debt Restructuring

## Status

Accepted

## Context

Phases 1 through 4 of the SampleGraph roadmap were built quickly: a monolithic SQLite layer, a single routes module, one large CSS file, and scattered `fetch` calls in the React app. Phase 5 adds embeddings, semantic search, auto-tagging, and new UI surfaces. Those features need clear boundaries (persistence, HTTP, graph edges, API client, design tokens) without carrying forward prototype debt.

## Decision

Before starting the ML pipeline we restructured the codebase as follows:

- **Backend persistence:** Split the former `database.py` into a `db/` package (samples, tags, sessions, presets, schema SQL) with shared SQL helpers and `tag_normalize` for raw tag strings.
- **Tag taxonomy:** Move static hierarchy seed data to `tag_seed.py`; keep `TagHierarchy` as runtime logic only.
- **HTTP layer:** Split `routes.py` into domain sub-routers with FastAPI `Depends(get_db)`; session default naming lives in the DB layer.
- **Graph builder:** Per-edge-type functions registered in a map so future embedding-similarity edges can be added without growing a single method.
- **Frontend design system:** Replace monolithic `panels.css` with `styles/` modules and CSS custom properties in `tokens.css`.
- **Frontend integration:** Central `lib/api.ts`, `lib/constants.ts`, reusable `CollapsibleSection`, thinner `App.tsx` via session/preset hooks.
- **Configuration:** Repo-root `shared/defaults.json` for sidecar and Vite dev ports; `.env.example` documents environment variables.

## Consequences

- More files, but most modules stay under roughly 150 lines and map to one domain.
- ML-phase UI can reuse tokens, collapsible sections, and the API client; OpenAPI codegen can target `api.ts` later.
- Graph edge types extend via `_EDGE_BUILDERS` without rewriting layout core logic.
- Tests share `conftest.py` fixtures (`db`, `client`, `sample_factory`, `splice_db_path`).

## Alternatives considered

- **Leave structure until after ML:** Rejected; embedding pipelines and new endpoints would have amplified the god-object database and duplicated fetch patterns.
- **Full OpenAPI codegen now:** Deferred; thin `api.ts` is enough for Phase 5; codegen can follow when the API stabilizes.