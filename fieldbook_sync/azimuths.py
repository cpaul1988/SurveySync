"""Field-book directions derived from the active survey, never from a cloud model."""

from __future__ import annotations

import math
import re

from .intelligence import azimuth_between
from .survey import normalize_point_id

_LABEL = re.compile(r"^\s*az(?:imuth)?\b\.?\s*[:=]?\s*", re.I)
_DEST = re.compile(
    r"(?:to\s+(?:(?:pt|point)\.?\s*)?|(?:pt|point)\.?\s+|#\s*)#?\s*([A-Za-z0-9][\w.-]*)", re.I
)
_ID = re.compile(r"[A-Za-z0-9][\w.-]*")
_DEGREES = re.compile(r"(\d{1,3}(?:\.\d+)?)\s*(?:°|deg(?:rees?)?\.?)?", re.I)
_CONFLICT = re.compile(r"duplicate PointID (.+?)(?: conflicts with |; duplicate review)", re.I)


def _key(value):
    return normalize_point_id(value or "").casefold()


def _grid_status(crs):
    if not crs:
        return "local_grid"
    try:
        from pyproj import CRS
        from pyproj.exceptions import CRSError
    except ImportError:
        return "unknown_crs"
    try:
        grid = CRS.from_user_input(crs)
    except (CRSError, ValueError, TypeError):
        return "unknown_crs"
    if not grid.is_projected:
        return "non_projected_crs"
    return "projected_grid"


class SurveyGrid:
    """Resolve unambiguous PointIDs once per operation, including import conflicts."""

    def __init__(self, state):
        self.basis = _grid_status(getattr(state, "map_project_crs", ""))
        self.points = {}
        self.conflicts = set()
        for point in getattr(state, "survey_points", ()):
            key = _key(point.point_id)
            if key in self.points:
                self.conflicts.add(key)
            self.points[key] = point
        for issue in getattr(state, "survey_issues", ()):
            match = _CONFLICT.search(issue.message)
            if match:
                self.conflicts.add(_key(match[1]))

    def direction(self, source, target):
        """Return degrees clockwise from increasing northing, or a specific reason."""
        src, dst = _key(source), _key(target)
        if not src or not dst:
            return None, "missing_id"
        if src == dst:
            return None, "self_reference"
        if self.basis not in {"local_grid", "projected_grid"}:
            return None, self.basis
        if not self.points:
            return None, "no_survey_points"
        for key, role in ((src, "source"), (dst, "target")):
            if key in self.conflicts:
                return None, "duplicate_" + role
            if key not in self.points:
                return None, "missing_" + role
            p = self.points[key]
            if not all(v is not None and math.isfinite(v) for v in (p.easting, p.northing)):
                return None, "invalid_" + role + "_coordinates"
        a, b = self.points[src], self.points[dst]
        span = math.hypot(b.easting - a.easting, b.northing - a.northing)
        if not math.isfinite(span) or not span:
            return None, "invalid_baseline" if span else "coincident_points"
        angle = azimuth_between(a.easting, a.northing, b.easting, b.northing)
        return round(angle, 6) % 360.0, "calculated"

    def explicit(self, source, raw, *, destination_field=False):
        value = _LABEL.sub("", raw, count=1).strip()
        ref = _DEST.fullmatch(value)
        if ref:
            target = ref[1]
        elif destination_field and _ID.fullmatch(value):
            target = value
        else:
            return "", None, "unclear_reference"
        deg, status = self.direction(source, target)
        return target, deg, status


def _observations(entry):
    # One value per occurrence. A duplicate in the transcription and measurement
    # list represents the same observation. Do not infer a pipe from line order.
    measures = [v.strip() for v in entry.get("measurements", []) if _LABEL.match(v)]
    if measures:
        return measures
    return [v.strip() for v in entry.get("text", "").splitlines() if _LABEL.match(v)]


def review_directions(entries, grid):
    rows = []
    for index, entry in enumerate(entries):
        source = entry.get("point_id", "").strip()
        for raw in _observations(entry):
            value = _LABEL.sub("", raw, count=1).strip()
            written = _DEGREES.fullmatch(value)
            if written and float(written[1]) <= 360:
                observed, target, calculated, status = float(written[1]), "", None, "written"
            else:
                observed = None
                target, calculated, status = grid.explicit(source, raw)
            rows.append(
                dict(
                    entry_index=index,
                    from_point=source,
                    to_point=target or None,
                    raw=raw,
                    written_deg=observed,
                    calculated_deg=calculated,
                    status=status,
                    review_required=True,
                )
            )
    pairs = {
        (_key(row["from_point"]), _key(row["to_point"]))
        for row in rows
        if row["to_point"] and row["status"] != "self_reference"
    }
    for row in rows:
        if row["to_point"]:
            row["reverse_reference_present"] = (
                _key(row["to_point"]),
                _key(row["from_point"]),
            ) in pairs
    return {"basis": grid.basis, "rows": rows}
