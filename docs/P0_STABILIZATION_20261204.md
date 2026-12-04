# P0 stabilization checkpoint — 2026-12-04

Base: exact security repair head 1dbd79f9412cebcc0065c7d1ceb724c91e297f58 (PR #25). This is source development, not a released or accepted installer. Existing release hold, version identifiers and trust policy are unchanged.

- Schema migration backups include committed WAL frames through SQLite's online backup API; verify the standalone database before publishing it under a unique name. This is not an atomic multi-file restore implementation.
- Staged point intake rejects non-finite horizontal and supplied vertical values, distinguishes blank elevation from malformed elevation, and refuses files exceeding 50,000 parsed rows instead of silently truncating. Invalid rows remain in original source evidence and are reported/skipped.
- Coordinate transformation rejects non-finite inputs/outputs and PROJ failures. Explicit zero local scale is invalid. No original observations are changed.
- PNEZD output uses CSV serialization; confirm quoting support with each target field controller. Export directories and deliverable names are unique; duplicate archive basenames receive distinct archive names.
- Synthetic regression cases exercise these paths. Hosted CI and real Windows/survey acceptance are separate gates.

Remaining P0: regenerate dependency locks from verified upstream metadata and test compatibility (including Pillow major-version constraint); transactional snapshot restore and project-wide exclusion; local API authorization; publisher authentication; geographic export CRS/unit provenance; revision-aware deliverable selection; source-copy consistency. No stable promotion or security hold removal is authorized by this checkpoint.
