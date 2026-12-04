"""P0 regression cases; synthetic fixtures only, never customer survey data."""
import csv
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from surveysync.crs import normalize_local_site, project_xy_to_target, transform_xy
from surveysync.database_backup import verified_database_backup
from surveysync.delivery import export_points, save_profile
from surveysync.project import SurveyProject
from surveysync.staging import commit_stage, stage_import


def test_migration_backup_includes_committed_wal(tmp_path):
    project = SurveyProject.create(tmp_path, "Legacy WAL")
    with closing(sqlite3.connect(project.paths.db)) as writer:
        writer.execute("PRAGMA wal_autocheckpoint=0")
        writer.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        writer.execute("PRAGMA user_version=1")
        writer.execute("INSERT INTO project_metadata(key,value) VALUES('wal_regression','retained')")
        writer.commit()
        backup = tmp_path / "checked.db"
        verified_database_backup(project.paths.db, backup)
        with closing(sqlite3.connect(backup)) as copy:
            assert copy.execute("PRAGMA user_version").fetchone()[0] == 1
            assert copy.execute("SELECT value FROM project_metadata WHERE key='wal_regression'").fetchone() == ("retained",)
        reopened = SurveyProject(project.paths.root)
        backups = list(reopened.paths.migration_backups.glob("pre_schema_v1_*.db"))
        assert len(backups) == 1
        with closing(sqlite3.connect(backups[0])) as copy:
            assert copy.execute("SELECT value FROM project_metadata WHERE key='wal_regression'").fetchone() == ("retained",)


def test_invalid_backup_not_published(tmp_path):
    source = tmp_path / "broken.db"
    source.write_bytes(b"not a sqlite database")
    destination = tmp_path / "backup.db"
    with pytest.raises(sqlite3.DatabaseError):
        verified_database_backup(source, destination)
    assert not destination.exists()


def test_staged_import_rejects_nonfinite_and_invalid_elevations(tmp_path):
    project = SurveyProject.create(tmp_path, "Finite")
    source = tmp_path / "points.csv"
    source.write_text("Point,North,East,Elev,Desc\n1,10,20,,OK\n2,nan,30,1,BAD\n3,10,inf,1,BAD\n4,10,20,-inf,BAD\n5,10,20,invalid,BAD\n6,10,20,0,OK\n", encoding="utf-8")
    stage = stage_import(project, source)
    assert stage["analysis"]["valid_rows"] == 2
    assert stage["analysis"]["invalid_rows"] == 4
    result = commit_stage(project, stage["stage_id"])
    assert result["inserted"] == 2
    assert result["skipped"] == 4
    with project.db.connect() as conn:
        rows = conn.execute("SELECT point_id,elevation FROM canonical_points ORDER BY point_id").fetchall()
        assert [tuple(row) for row in rows] == [("1", None), ("6", 0.0)]


def test_staging_limit_is_explicit(tmp_path):
    project = SurveyProject.create(tmp_path, "Large")
    source = tmp_path / "large.csv"
    source.write_text("Point,North,East,Elev\n" + "".join(f"{i},1,2,3\n" for i in range(50001)), encoding="utf-8")
    with pytest.raises(ValueError, match="50,000"):
        stage_import(project, source)


@pytest.mark.parametrize("value", [0, 0.0, -1, float("inf"), float("nan")])
def test_invalid_local_scale_rejected(value):
    with pytest.raises(ValueError):
        normalize_local_site({"enabled": True, "grid_to_ground_factor": value})


def test_transform_errors_and_axis_order():
    with pytest.raises(ValueError):
        transform_xy(0, 95, "EPSG:4326", "EPSG:3857")
    with pytest.raises(ValueError):
        project_xy_to_target(float("inf"), 0, project_crs="EPSG:2278", local_site=None, target_crs="EPSG:2278")
    result = transform_xy(1, 0, "EPSG:4326", "EPSG:3857")
    assert result["x"] == pytest.approx(6378137 * 3.141592653589793 / 180)
    assert result["y"] == pytest.approx(0)


def test_pnezd_quoting_and_unique_outputs(tmp_path):
    project = SurveyProject.create(tmp_path, "Export")
    source = tmp_path / "points.csv"
    source.write_text('Point,North,East,Elev,Desc\n1,100,200,3,"EDGE, ASPHALT"\n', encoding="utf-8")
    commit_stage(project, stage_import(project, source)["stage_id"])
    save_profile(project, {"id": "pnezd", "name": "PNEZD", "formats": ["pnezd"]})
    first = export_points(project, "pnezd")
    second = export_points(project, "pnezd")
    assert first["folder"] != second["folder"]
    with Path(first["files"][0]).open(newline="", encoding="utf-8") as handle:
        assert list(csv.reader(handle)) == [["1", "100.0000", "200.0000", "3.0000", "EDGE, ASPHALT"]]
