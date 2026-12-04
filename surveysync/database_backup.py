"""Verified standalone SQLite backups for schema migration."""
from contextlib import closing
from pathlib import Path
import sqlite3
from uuid import uuid4


def verified_database_backup(source: Path, destination: Path) -> None:
    """Include committed WAL frames; publish only a checked, closed database."""
    if destination.exists():
        raise FileExistsError(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(f".{destination.name}.{uuid4().hex}.tmp")
    try:
        with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as src:
            with closing(sqlite3.connect(str(temporary))) as dst:
                src.backup(dst)
                dst.commit()
                # Standalone backup must not depend on a WAL sidecar.
                if dst.execute("PRAGMA journal_mode=DELETE").fetchone()[0].lower() != "delete":
                    raise sqlite3.DatabaseError("Could not finalize standalone migration backup.")
                if dst.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                    raise sqlite3.DatabaseError("Migration backup failed SQLite quick_check.")
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)
