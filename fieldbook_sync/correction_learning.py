"""Private opt-in receipts for accepted corrections. No training data in the project."""
from __future__ import annotations

from collections import Counter, defaultdict
from contextlib import closing
import hashlib
import json
import logging
import re
import sqlite3
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from surveysync.config import user_config_root

log = logging.getLogger(__name__)
MATERIALS = frozenset("PVC RCP CMP HDPE DIP VCP CIP PE PP ABS AC FRP STEEL CONCRETE CLAY".split())


def _digest(*parts):
    return hashlib.sha256(json.dumps(parts, ensure_ascii=True).encode()).hexdigest()


def _scope(storage):
    context = storage.survey_sync_context or {}
    state = storage.state
    if not (context.get("token") and context.get("project_id") and state.selected_profile
            and context["project_id"] == state.surveysync_project_id):
        return None
    return _digest("v1", context["token"], state.selected_profile)


def _path():
    return user_config_root() / "review_learning.sqlite3"


def _connect():
    path = _path()
    path.parent.mkdir(parents=True, exist_ok=True)
    return sqlite3.connect(path, timeout=0.5)


def _key(value):
    return (value or "").strip().upper()


def _pair(row):
    if (row.review_state != "ACCEPTED" or not row.manually_overridden or not _key(row.code)
            or row.point_id_reassigned_from or row.point_id_reassigned_to
            or len(row.pipes) != 1 or len(row.evidence_records) != 1):
        return None
    ev = row.evidence_records[0]
    if ev.matched_point_id != row.point_id or not ev.page_id or len(ev.pipes) != 1:
        return None
    return ev, ev.pipes[0], row.pipes[0]


def _receipt(scope, row, pair):
    ev, old, new = pair
    return _digest(scope, row.point_id, row.code, ev.page_id, ev.field_note_profile,
                   ev.field_note_template, old.material, old.connected_point_raw,
                   new.material, new.connected_point_raw, row.review_action_count)


def record_acceptance(storage, row):
    """Called only after the accepted result has been saved, under the storage lock."""
    try:
        scope = _scope(storage)
        pair = _pair(row)
        if not scope or not pair or not _path().is_file():
            return
        with closing(_connect()) as db, db:
            db.execute(
                "INSERT OR IGNORE INTO receipts(scope, fingerprint) "
                "SELECT scope, ? FROM preferences WHERE scope=? AND enabled=1",
                (_receipt(scope, row, pair), scope),
            )
    except (sqlite3.Error, OSError) as exc:
        # A local preference failure must never roll back or duplicate a saved review.
        log.warning("Could not record local correction receipt (%s)", type(exc).__name__)


def _destination(text):
    match = re.fullmatch(r"(?:(?:TO\b|POINT\b|PT\b|#)\s*[:=#-]?\s*)?([A-Z0-9]{4,16})", _key(text))
    return match[1] if match else ""


def _votes(old, new, counts, source):
    material, corrected = _key(old.material), _key(new.material)
    if material not in MATERIALS and re.fullmatch(r"[A-Z][A-Z0-9 -]{1,15}", material):
        yield "material", material, corrected if corrected in MATERIALS else None
    raw, target = _destination(old.connected_point_raw), _destination(new.connected_point_raw)
    letter = re.fullmatch(r"[0-9]*([A-Z])[0-9]*", raw)
    if letter and not counts[raw]:
        valid = (target.isdecimal() and counts[target] == 1 and target != source
                 and len(target) == len(raw) and sum(a != b for a, b in zip(raw, target)) == 1)
        yield "destination", letter[1], target[letter.start(1)] if valid else None


def _rules(rows, scope, receipts):
    """Rebuild against active accepted rows. Undo, rejection and reimport remove support."""
    if not receipts:
        return []
    counts = Counter(_key(row.point_id) for row in rows)
    groups = defaultdict(dict)
    for row in rows:
        source = _key(row.point_id)
        if counts[source] != 1 or not (pair := _pair(row)) or _receipt(scope, row, pair) not in receipts:
            continue
        ev, old, new = pair
        for field, original, replacement in _votes(old, new, counts, source):
            group = (_key(row.code), _key(ev.field_note_profile), _key(ev.field_note_template), field, original)
            groups[group][row.point_id] = replacement
    rules = []
    for (code, profile, template, field, original), votes in sorted(groups.items()):
        choices = set(votes.values())
        if choices == {None}:
            continue
        target = next(iter(choices)) if len(choices) == 1 else None
        status = "conflict" if target is None else "ready" if len(votes) >= 2 else "pending"
        rules.append(dict(code=code, profile=profile, template=template, field=field, original=original,
                          replacement=target, count=len(votes), examples=sorted(votes)[:3], status=status))
    return rules


class Preference(BaseModel):
    scope: str
    action: Literal["enable", "pause", "forget"]


def _snapshot(storage, change=None):
    scope = _scope(storage)
    output = dict(scope=scope, enabled=False, stored=False, rules=[])
    if change and (not scope or change.scope != scope):
        raise HTTPException(409, "Project or client profile changed. Refresh before changing learning.")
    if not scope or (not change and not _path().is_file()):
        return output
    with closing(_connect()) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS preferences(scope TEXT PRIMARY KEY, enabled INTEGER NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS receipts(scope TEXT, fingerprint TEXT, PRIMARY KEY(scope,fingerprint))")
        if change:
            if change.action == "forget":
                db.execute("DELETE FROM receipts WHERE scope=?", (scope,))
                db.execute("DELETE FROM preferences WHERE scope=?", (scope,))
            else:
                db.execute("INSERT OR REPLACE INTO preferences VALUES(?,?)", (scope, change.action == "enable"))
        row = db.execute("SELECT enabled FROM preferences WHERE scope=?", (scope,)).fetchone()
        output["enabled"] = bool(row and row[0])
        output["stored"] = row is not None
        if output["enabled"]:
            receipts = {r[0] for r in db.execute("SELECT fingerprint FROM receipts WHERE scope=?", (scope,))}
            output["rules"] = _rules(storage.state.results, scope, receipts)
    return output


def build_router(get_runtime):
    router = APIRouter()

    def snapshot(change=None):
        runtime = get_runtime()
        with runtime.lock, runtime.storage.lock:
            if runtime.job.running or runtime.import_job.running:
                raise HTTPException(409, "Wait for the current job to finish.")
            try:
                return _snapshot(runtime.storage, change)
            except (sqlite3.Error, OSError) as exc:
                raise HTTPException(503, "Local learning storage is unavailable. You can still review manually.") from exc

    @router.get("/api/correction-learning")
    def read():
        return snapshot()

    @router.post("/api/correction-learning")
    def update(change: Preference):
        return snapshot(change)

    return router
