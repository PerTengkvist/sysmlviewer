"""View-scoped node geometry overlays (x/y/width/height and boundary anchors)."""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from typing import Any

from domain.models import VisualizationEdge, VisualizationNode, Waypoint

_ANCHOR_SIDES = frozenset({"left", "right", "top", "bottom"})


def _optional_float(raw: Any) -> float | None:
    return float(raw) if raw is not None else None


def parse_boundary_anchors(raw: Any) -> list[dict[str, Any]] | None:
    """Keep id/side/offset points. None means the patch did not set anchors."""
    if raw is None:
        return None
    if not isinstance(raw, list):
        return None
    out: list[dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        side = item.get("side")
        anchor_id = str(item.get("id") or "").strip()
        if side not in _ANCHOR_SIDES or not anchor_id:
            continue
        try:
            offset = float(item.get("offset", 0.5))
        except (TypeError, ValueError):
            continue
        out.append(
            {
                "id": anchor_id,
                "side": side,
                "offset": max(0.0, min(1.0, offset)),
            }
        )
    return out


def parse_port_label_offset(value: Any) -> dict[str, float] | None:
    """Keep an x/y offset. None and a zero offset both mean the default place."""
    if not isinstance(value, dict):
        return None
    x = float(value.get("x") or 0)
    y = float(value.get("y") or 0)
    return {"x": x, "y": y} if x or y else None


@dataclass
class ViewNodeLayout:
    """Per-view geometry for one artifact, plus optional boundary anchors."""

    x: float | None = None
    y: float | None = None
    width: float | None = None
    height: float | None = None
    side: str | None = None
    offset: float | None = None
    anchors: list[dict[str, Any]] | None = None
    edit_locked: bool | None = None
    # A port name's distance from its default place. None is the default place.
    label_offset: dict[str, float] | None = None

    def to_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {}
        if self.x is not None:
            out["x"] = self.x
        if self.y is not None:
            out["y"] = self.y
        if self.width is not None:
            out["width"] = self.width
        if self.height is not None:
            out["height"] = self.height
        if self.side is not None:
            out["side"] = self.side
        if self.offset is not None:
            out["offset"] = self.offset
        if self.anchors is not None:
            out["anchors"] = list(self.anchors)
        if self.edit_locked:
            out["editLocked"] = True
        if self.label_offset is not None:
            out["labelOffset"] = dict(self.label_offset)
        return out

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> ViewNodeLayout:
        if not data:
            return cls()
        return cls(
            x=float(data["x"]) if data.get("x") is not None else None,
            y=float(data["y"]) if data.get("y") is not None else None,
            width=float(data["width"]) if data.get("width") is not None else None,
            height=float(data["height"]) if data.get("height") is not None else None,
            side=str(data["side"]) if data.get("side") else None,
            offset=(
                float(data["offset"]) if data.get("offset") is not None else None
            ),
            anchors=parse_boundary_anchors(data.get("anchors"))
            if "anchors" in data
            else None,
            edit_locked=bool(data["editLocked"]) if "editLocked" in data else None,
            label_offset=parse_port_label_offset(data.get("labelOffset")),
        )

    def merge_patch(self, patch: dict[str, Any]) -> ViewNodeLayout:
        """Apply geometry fields from a patch; ignore style."""
        x = self.x
        y = self.y
        width = self.width
        height = self.height
        side = self.side
        offset = self.offset
        anchors = self.anchors
        edit_locked = self.edit_locked
        label_offset = self.label_offset
        if "x" in patch and patch["x"] is not None:
            x = float(patch["x"])
        if "y" in patch and patch["y"] is not None:
            y = float(patch["y"])
        if "width" in patch and patch["width"] is not None:
            width = float(patch["width"])
        if "height" in patch and patch["height"] is not None:
            height = float(patch["height"])
        if "side" in patch and patch["side"]:
            side = str(patch["side"])
        if "offset" in patch and patch["offset"] is not None:
            offset = float(patch["offset"])
        if "anchors" in patch:
            anchors = parse_boundary_anchors(patch.get("anchors"))
        if "editLocked" in patch:
            edit_locked = bool(patch["editLocked"])
        if "labelOffset" in patch:
            label_offset = parse_port_label_offset(patch["labelOffset"])
        return ViewNodeLayout(
            x=x,
            y=y,
            width=width,
            height=height,
            side=side,
            offset=offset,
            anchors=anchors,
            edit_locked=edit_locked,
            label_offset=label_offset,
        )


@dataclass
class ViewEdgeLayout:
    """Per-view connection geometry — routing, waypoints, label offset, attachment."""

    routing: str | None = None
    waypoints: list[Waypoint] | None = None
    label_offset_x: float | None = None
    label_offset_y: float | None = None
    source_side: str | None = None
    source_offset: float | None = None
    target_side: str | None = None
    target_offset: float | None = None
    source_anchor_id: str | None = None
    target_anchor_id: str | None = None
    edit_locked: bool | None = None

    def to_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {}
        if self.routing is not None:
            out["routing"] = self.routing
        if self.waypoints is not None:
            out["waypoints"] = [w.to_dict() for w in self.waypoints]
        if self.label_offset_x is not None or self.label_offset_y is not None:
            out["labelOffset"] = {
                "x": self.label_offset_x if self.label_offset_x is not None else 0.0,
                "y": self.label_offset_y if self.label_offset_y is not None else 0.0,
            }
        if self.source_side is not None:
            out["sourceSide"] = self.source_side
        if self.source_offset is not None:
            out["sourceOffset"] = self.source_offset
        if self.target_side is not None:
            out["targetSide"] = self.target_side
        if self.target_offset is not None:
            out["targetOffset"] = self.target_offset
        if self.source_anchor_id is not None:
            out["sourceAnchorId"] = self.source_anchor_id
        if self.target_anchor_id is not None:
            out["targetAnchorId"] = self.target_anchor_id
        if self.edit_locked:
            out["editLocked"] = True
        return out

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> ViewEdgeLayout:
        if not data:
            return cls()
        lo = data.get("labelOffset") or {}
        waypoints_raw = data.get("waypoints")
        return cls(
            routing=data.get("routing"),
            waypoints=(
                [Waypoint.from_dict(w) for w in waypoints_raw]
                if waypoints_raw is not None
                else None
            ),
            label_offset_x=float(lo["x"]) if lo.get("x") is not None else None,
            label_offset_y=float(lo["y"]) if lo.get("y") is not None else None,
            source_side=data.get("sourceSide"),
            source_offset=(
                float(data["sourceOffset"])
                if data.get("sourceOffset") is not None
                else None
            ),
            target_side=data.get("targetSide"),
            target_offset=(
                float(data["targetOffset"])
                if data.get("targetOffset") is not None
                else None
            ),
            source_anchor_id=data.get("sourceAnchorId") or None,
            target_anchor_id=data.get("targetAnchorId") or None,
            edit_locked=bool(data["editLocked"]) if "editLocked" in data else None,
        )

    def merge_patch(self, patch: dict[str, Any]) -> ViewEdgeLayout:
        routing = self.routing
        waypoints = self.waypoints
        label_offset_x = self.label_offset_x
        label_offset_y = self.label_offset_y
        source_side = self.source_side
        source_offset = self.source_offset
        target_side = self.target_side
        target_offset = self.target_offset
        source_anchor_id = self.source_anchor_id
        target_anchor_id = self.target_anchor_id
        edit_locked = self.edit_locked
        if "routing" in patch and patch["routing"]:
            routing = str(patch["routing"])
        if "waypoints" in patch:
            waypoints = [Waypoint.from_dict(w) for w in patch["waypoints"] or []]
        if "labelOffset" in patch and patch["labelOffset"] is not None:
            lo = patch["labelOffset"] or {}
            label_offset_x = float(lo.get("x", 0) or 0)
            label_offset_y = float(lo.get("y", 0) or 0)
        # An explicit null clears an attachment (undo of a first redraw).
        if "sourceSide" in patch:
            source_side = str(patch["sourceSide"]) if patch["sourceSide"] else None
        if "sourceOffset" in patch:
            source_offset = _optional_float(patch["sourceOffset"])
        if "targetSide" in patch:
            target_side = str(patch["targetSide"]) if patch["targetSide"] else None
        if "targetOffset" in patch:
            target_offset = _optional_float(patch["targetOffset"])
        if "sourceAnchorId" in patch:
            source_anchor_id = (
                str(patch["sourceAnchorId"]) if patch["sourceAnchorId"] else None
            )
        if "targetAnchorId" in patch:
            target_anchor_id = (
                str(patch["targetAnchorId"]) if patch["targetAnchorId"] else None
            )
        if "editLocked" in patch:
            edit_locked = bool(patch["editLocked"])
        return ViewEdgeLayout(
            routing=routing,
            waypoints=waypoints,
            label_offset_x=label_offset_x,
            label_offset_y=label_offset_y,
            source_side=source_side,
            source_offset=source_offset,
            target_side=target_side,
            target_offset=target_offset,
            source_anchor_id=source_anchor_id,
            target_anchor_id=target_anchor_id,
            edit_locked=edit_locked,
        )


@dataclass
class ViewLayout:
    nodes: dict[str, ViewNodeLayout] = field(default_factory=dict)
    edges: dict[str, ViewEdgeLayout] = field(default_factory=dict)
    # None → inherit global Settings hierarchical levels for this view
    hierarchical_levels_override: int | None = None
    view_filters: list[dict[str, Any]] = field(default_factory=list)
    # Layout Rules: one scope per tab, each with its own rules and layers
    # (see _normalize_layout_scopes).
    layout_scopes: list[dict[str, Any]] = field(default_factory=list)
    # AutoLayout dialog: which edges place nodes ({connections, bindings,
    # relations}); None when never chosen for this view.
    auto_layout_edge_kinds: dict[str, bool] | None = None
    # Sequence diagrams: user-chosen lifeline order and header widths
    # ({order?: [id], widths?: {id: px}}); None when never set.
    sequence_layout: dict[str, Any] | None = None
    # Realization matrix: what rows and columns list ({rows?: useCases | steps,
    # columns?: nodes | parts}); None when never set.
    realization_matrix: dict[str, str] | None = None
    # Use case realization (ActionFlowView on a use case): lane mode, lane order per mode and
    # lane widths ({lanes?, order?: {mode: [id]}, widths?: {id: px}}); None when never set.
    use_case_realization_layout: dict[str, Any] | None = None

    def to_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {"nodes": {k: v.to_dict() for k, v in self.nodes.items()}}
        if self.edges:
            out["edges"] = {k: v.to_dict() for k, v in self.edges.items()}
        if self.hierarchical_levels_override is not None:
            out["hierarchicalLevelsOverride"] = self.hierarchical_levels_override
        if self.view_filters:
            out["viewFilters"] = list(self.view_filters)
        if self.layout_scopes:
            out["layoutScopes"] = [dict(s) for s in self.layout_scopes]
        if self.auto_layout_edge_kinds is not None:
            out["autoLayoutEdgeKinds"] = dict(self.auto_layout_edge_kinds)
        if self.sequence_layout is not None:
            out["sequenceLayout"] = _copy_sequence_layout(self.sequence_layout)
        if self.realization_matrix is not None:
            out["realizationMatrix"] = dict(self.realization_matrix)
        if self.use_case_realization_layout is not None:
            out["useCaseRealizationLayout"] = _copy_use_case_realization_layout(
                self.use_case_realization_layout
            )
        return out

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> ViewLayout:
        if not data:
            return cls()
        nodes = {
            k: ViewNodeLayout.from_dict(v)
            for k, v in (data.get("nodes") or {}).items()
        }
        edges = {
            k: ViewEdgeLayout.from_dict(v)
            for k, v in (data.get("edges") or {}).items()
        }
        raw_override = data.get("hierarchicalLevelsOverride")
        override: int | None = None
        if raw_override is not None:
            try:
                override = max(1, int(raw_override))
            except (TypeError, ValueError):
                override = None
        filters = _normalize_view_filters(data.get("viewFilters"))
        if isinstance(data.get("layoutScopes"), list):
            scopes = _normalize_layout_scopes(data.get("layoutScopes"))
        else:
            scopes = migrate_legacy_layout(
                data.get("layoutRules"), data.get("layeredLayout")
            )
        return cls(
            nodes=nodes,
            edges=edges,
            hierarchical_levels_override=override,
            view_filters=filters,
            layout_scopes=scopes,
            auto_layout_edge_kinds=normalize_auto_layout_edge_kinds(
                data.get("autoLayoutEdgeKinds")
            ),
            sequence_layout=normalize_sequence_layout(data.get("sequenceLayout")),
            realization_matrix=normalize_realization_matrix(data.get("realizationMatrix")),
            use_case_realization_layout=normalize_use_case_realization_layout(
                data.get("useCaseRealizationLayout")
            ),
        )


AUTO_LAYOUT_EDGE_KINDS = ("connections", "bindings", "relations")


def normalize_auto_layout_edge_kinds(raw: Any) -> dict[str, bool] | None:
    """`{connections, bindings, relations}` as booleans; None when absent."""
    if not isinstance(raw, dict):
        return None
    return {key: bool(raw.get(key, False)) for key in AUTO_LAYOUT_EDGE_KINDS}


def normalize_sequence_layout(raw: Any) -> dict[str, Any] | None:
    """`{order?: [id], widths?: {id: px}}`; invalid entries dropped, None if not a dict."""
    if not isinstance(raw, dict):
        return None
    out: dict[str, Any] = {}
    order = raw.get("order")
    if isinstance(order, list):
        seen: list[str] = []
        for item in order:
            if isinstance(item, str) and item and item not in seen:
                seen.append(item)
        out["order"] = seen
    widths = raw.get("widths")
    if isinstance(widths, dict):
        clean: dict[str, float] = {}
        for key, value in widths.items():
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                continue
            if isinstance(key, str) and key and value > 0:
                clean[key] = float(value)
        out["widths"] = clean
    return out


MATRIX_ROWS = ("useCases", "steps")
MATRIX_COLUMNS = ("nodes", "parts")


def normalize_realization_matrix(raw: Any) -> dict[str, str] | None:
    """`{rows?, columns?}` with known values only; None when not a dict."""
    if not isinstance(raw, dict):
        return None
    out: dict[str, str] = {}
    if raw.get("rows") in MATRIX_ROWS:
        out["rows"] = raw["rows"]
    if raw.get("columns") in MATRIX_COLUMNS:
        out["columns"] = raw["columns"]
    return out


REALIZATION_LANE_MODES = ("blackbox", "whitebox", "logical")


def normalize_use_case_realization_layout(raw: Any) -> dict[str, Any] | None:
    """`{lanes?, order?: {mode: [id]}, widths?: {id: px}}`; invalid entries dropped.

    An unknown lane mode is `whitebox`; None when `raw` is not a dict.
    """
    if not isinstance(raw, dict):
        return None
    out: dict[str, Any] = {}
    if "lanes" in raw:
        lanes = raw["lanes"]
        out["lanes"] = lanes if lanes in REALIZATION_LANE_MODES else "whitebox"
    order = raw.get("order")
    if isinstance(order, dict):
        clean_order: dict[str, list[str]] = {}
        for mode in REALIZATION_LANE_MODES:
            ids = order.get(mode)
            if isinstance(ids, list):
                clean_order[mode] = list(
                    dict.fromkeys(i for i in ids if isinstance(i, str) and i)
                )
        out["order"] = clean_order
    widths = raw.get("widths")
    if isinstance(widths, dict):
        out["widths"] = {
            key: float(value)
            for key, value in widths.items()
            if isinstance(key, str)
            and key
            and not isinstance(value, bool)
            and isinstance(value, (int, float))
            and value > 0
        }
    return out


def prune_use_case_realization_layout(
    layout: dict[str, Any] | None, known_ids: set[str]
) -> dict[str, Any] | None:
    """The layout without lanes (ids) the model no longer has; `system` and `unallocated` stay."""
    if layout is None:
        return None
    keep = known_ids | {"system", "unallocated"}
    out = dict(layout)
    if "order" in out:
        out["order"] = {
            mode: [i for i in ids if i in keep] for mode, ids in out["order"].items()
        }
    if "widths" in out:
        out["widths"] = {i: w for i, w in out["widths"].items() if i in keep}
    return out


def _copy_use_case_realization_layout(layout: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    if "lanes" in layout:
        out["lanes"] = layout["lanes"]
    if "order" in layout:
        out["order"] = {mode: list(ids) for mode, ids in layout["order"].items()}
    if "widths" in layout:
        out["widths"] = dict(layout["widths"])
    return out


def _copy_sequence_layout(layout: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    if "order" in layout:
        out["order"] = list(layout["order"])
    if "widths" in layout:
        out["widths"] = dict(layout["widths"])
    return out


VIEW_FILTER_MATCH_FIELDS = ("name", "stereotype", "type", "any")


def _normalize_view_filters(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    out: list[dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        row_id = str(item.get("id") or "").strip()
        kind = str(item.get("kind") or "").strip()
        if not row_id or not kind:
            continue
        match_field = str(item.get("matchField") or "name").strip().lower()
        if match_field not in VIEW_FILTER_MATCH_FIELDS:
            match_field = "name"
        row: dict[str, Any] = {
            "id": row_id,
            "kind": kind,
            "matchField": match_field,
            "namePattern": str(
                item.get("namePattern") or item.get("pattern") or "*"
            ),
            "enabled": bool(item.get("enabled")),
        }
        # `exclude` is the default and is never written, so legacy files stay
        # byte-identical; an unknown mode is dropped.
        raw_mode = item.get("mode")
        if isinstance(raw_mode, str) and raw_mode.strip().lower() == "include":
            row["mode"] = "include"
        out.append(row)
    return out


def _normalize_layout_rules(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    out: list[dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        row_id = str(item.get("id") or "").strip()
        kind = str(item.get("kind") or "").strip()
        placement = str(item.get("placement") or "").strip()
        if not row_id or not kind or not placement:
            continue
        peer_kind = item.get("peerKind")
        peer_name = item.get("peerNamePattern")
        out.append(
            {
                "id": row_id,
                "kind": kind,
                "namePattern": str(item.get("namePattern") or "*"),
                "placement": placement,
                "peerKind": str(peer_kind) if peer_kind else None,
                "peerNamePattern": str(peer_name) if peer_name else None,
            }
        )
    return out


LAYER_DIRECTIONS = ("top-down", "bottom-up", "left-right", "right-left")


def _normalize_layers(raw_layers: Any) -> list[dict[str, str]]:
    layers: list[dict[str, str]] = []
    if isinstance(raw_layers, list):
        for index, item in enumerate(raw_layers):
            if not isinstance(item, dict):
                continue
            layer_id = str(item.get("id") or "").strip() or f"layer-{index + 1}"
            name = str(item.get("name") or "").strip() or str(len(layers) + 1)
            layers.append({"id": layer_id, "name": name})
    return layers


def _normalize_scope(raw: dict[str, Any], index: int, used_ids: set[str]) -> dict[str, Any]:
    direction = str(raw.get("direction") or "").strip().lower()
    if direction not in LAYER_DIRECTIONS:
        direction = "top-down"
    scope_id = str(raw.get("id") or "").strip() or f"scope-{index + 1}"
    while scope_id in used_ids:
        scope_id = f"{scope_id}-{index + 1}"
    used_ids.add(scope_id)
    pattern = str(raw.get("scopePattern") or "").strip() or "*"
    return {
        "id": scope_id,
        "scopePattern": pattern,
        "direction": direction,
        "layers": _normalize_layers(raw.get("layers")),
    }


def _normalize_layered_layout(raw: Any) -> dict[str, Any] | None:
    """Normalize `{enabled, scopes:[{id, scopePattern, direction, layers}]}`.

    The legacy single-scope shape `{enabled, direction, layers}` is migrated to
    one scope with pattern `*` (the view boundary). None when absent.
    """
    if not isinstance(raw, dict):
        return None
    used: set[str] = set()
    scopes: list[dict[str, Any]] = []
    raw_scopes = raw.get("scopes")
    if isinstance(raw_scopes, list):
        for index, item in enumerate(raw_scopes):
            if not isinstance(item, dict):
                continue
            scopes.append(_normalize_scope(item, len(scopes), used))
    else:
        scopes.append(
            _normalize_scope(
                {
                    "scopePattern": "*",
                    "direction": raw.get("direction"),
                    "layers": raw.get("layers"),
                },
                0,
                used,
            )
        )
    return {"enabled": bool(raw.get("enabled")), "scopes": scopes}


LAYOUT_SCOPE_TARGET_KINDS = ("diagram", "element", "pattern")


def _normalize_scope_target(raw: Any) -> dict[str, str] | None:
    """`{kind:'diagram'}` or `{kind:'element', id}`.

    `{kind:'pattern', pattern}` is only produced when migrating the old
    name-pattern scopes; get_view resolves it to an element id.
    """
    if not isinstance(raw, dict):
        return None
    kind = str(raw.get("kind") or "").strip()
    if kind == "diagram":
        return {"kind": "diagram"}
    if kind == "element":
        element_id = str(raw.get("id") or "").strip()
        return {"kind": "element", "id": element_id} if element_id else None
    if kind == "pattern":
        pattern = str(raw.get("pattern") or "").strip()
        return {"kind": "pattern", "pattern": pattern} if pattern else None
    return None


def _scope_target_key(target: dict[str, str]) -> str:
    return "|".join(f"{k}={target[k]}" for k in sorted(target))


def _normalize_layering(raw: Any) -> dict[str, Any]:
    raw = raw if isinstance(raw, dict) else {}
    direction = str(raw.get("direction") or "").strip().lower()
    if direction not in LAYER_DIRECTIONS:
        direction = "top-down"
    return {
        "enabled": bool(raw.get("enabled", False)),
        "direction": direction,
        "layers": _normalize_layers(raw.get("layers")),
    }


def _normalize_layout_scopes(raw: Any) -> list[dict[str, Any]]:
    """Normalize `[{id, target, enabled, layering, rules}]`.

    A scope without a valid target is dropped, and only the first scope per
    target is kept. `enabled` defaults to true, `layering.enabled` to false.
    """
    if not isinstance(raw, list):
        return []
    out: list[dict[str, Any]] = []
    used_ids: set[str] = set()
    used_targets: set[str] = set()
    for item in raw:
        if not isinstance(item, dict):
            continue
        target = _normalize_scope_target(item.get("target"))
        if target is None:
            continue
        key = _scope_target_key(target)
        if key in used_targets:
            continue
        used_targets.add(key)
        scope_id = str(item.get("id") or "").strip() or f"scope-{len(out) + 1}"
        while scope_id in used_ids:
            scope_id = f"{scope_id}-{len(out) + 1}"
        used_ids.add(scope_id)
        out.append(
            {
                "id": scope_id,
                "target": target,
                "enabled": bool(item.get("enabled", True)),
                "layering": _normalize_layering(item.get("layering")),
                "rules": _normalize_layout_rules(item.get("rules")),
            }
        )
    return out


def migrate_legacy_layout(rules_raw: Any, layered_raw: Any) -> list[dict[str, Any]]:
    """Old flat `layoutRules` + `layeredLayout` → scopes.

    The `*` scope becomes the diagram scope; a name-pattern scope gets a
    `pattern` target (resolved to an element by get_view). A `belong to`
    rule moves to the scope that owns its layer; other rules go to the
    diagram scope.
    """
    rules = _normalize_layout_rules(rules_raw)
    layered = _normalize_layered_layout(layered_raw)
    if not rules and layered is None:
        return []
    layering_on = bool(layered and layered.get("enabled"))
    legacy_scopes = list(layered["scopes"]) if layered else []
    if not any(s["scopePattern"] == "*" for s in legacy_scopes):
        legacy_scopes.insert(
            0, {"id": "scope-1", "scopePattern": "*", "direction": "top-down", "layers": []}
        )
    scopes: list[dict[str, Any]] = []
    for legacy in legacy_scopes:
        pattern = legacy["scopePattern"]
        scopes.append(
            {
                "id": legacy["id"],
                "target": {"kind": "diagram"}
                if pattern == "*"
                else {"kind": "pattern", "pattern": pattern},
                "enabled": True,
                "layering": {
                    "enabled": layering_on,
                    "direction": legacy["direction"],
                    "layers": list(legacy["layers"]),
                },
                "rules": [],
            }
        )
    diagram = next(s for s in scopes if s["target"]["kind"] == "diagram")
    for rule in rules:
        home = diagram
        if rule["placement"] == "belong to":
            layer = rule.get("peerNamePattern") or ""
            owners = [
                s
                for s in scopes
                if any(l["name"] == layer for l in s["layering"]["layers"])
            ]
            # Prefer a container scope: the root scope rarely names the
            # same layer, and the old dialog picked the subject's container.
            owners.sort(key=lambda s: s["target"]["kind"] == "diagram")
            if owners:
                home = owners[0]
        home["rules"].append(rule)
    return _normalize_layout_scopes(scopes)


@dataclass
class ViewLayouts:
    """Map viewId → per-view node geometry."""

    by_view: dict[str, ViewLayout] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {vid: layout.to_dict() for vid, layout in self.by_view.items()}

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> ViewLayouts:
        if not data:
            return cls()
        return cls(
            by_view={
                vid: ViewLayout.from_dict(layout)
                for vid, layout in data.items()
            }
        )

    def get_node(self, view_id: str, artifact_id: str) -> ViewNodeLayout | None:
        layout = self.by_view.get(view_id)
        if not layout:
            return None
        return layout.nodes.get(artifact_id)

    def get_edge(self, view_id: str, artifact_id: str) -> ViewEdgeLayout | None:
        layout = self.by_view.get(view_id)
        if not layout:
            return None
        return layout.edges.get(artifact_id)


def resolve_view_node(
    global_node: VisualizationNode,
    overlay: ViewNodeLayout | None = None,
) -> dict[str, Any]:
    """Merge global viz node with optional per-view geometry overlay."""
    out = global_node.to_dict()
    if overlay is None:
        return out
    if overlay.x is not None:
        out["x"] = overlay.x
    if overlay.y is not None:
        out["y"] = overlay.y
    if overlay.width is not None:
        out["width"] = overlay.width
    if overlay.height is not None:
        out["height"] = overlay.height
    if overlay.side is not None:
        out["side"] = overlay.side
    if overlay.offset is not None:
        out["offset"] = overlay.offset
    if overlay.anchors is not None:
        out["anchors"] = list(overlay.anchors)
    if overlay.label_offset is not None:
        out["labelOffset"] = dict(overlay.label_offset)
    stamp_edit_lock(out, overlay.edit_locked)
    return out


def layout_has_local_geometry(layout: ViewLayout | None) -> bool:
    """True when the view layout already places at least one node in view space."""
    if layout is None:
        return False
    return any(n.x is not None or n.y is not None for n in layout.nodes.values())


def default_view_local_xy(index: int) -> tuple[float, float]:
    """Grid position for a node newly appearing in a view that already has a layout."""
    col = index % 3
    row = index // 3
    return 80.0 + col * 280.0, 80.0 + row * 180.0


def overlay_has_xy(overlay: ViewNodeLayout | None) -> bool:
    return overlay is not None and (overlay.x is not None or overlay.y is not None)


def resolve_view_edge(
    global_edge: VisualizationEdge,
    overlay: ViewEdgeLayout | None = None,
) -> dict[str, Any]:
    """Merge global viz edge with optional per-view routing/waypoints overlay."""
    out = global_edge.to_dict()
    if overlay is None:
        return out
    if overlay.routing is not None:
        out["routing"] = overlay.routing
    if overlay.waypoints is not None:
        out["waypoints"] = [w.to_dict() for w in overlay.waypoints]
    if overlay.label_offset_x is not None or overlay.label_offset_y is not None:
        lo = dict(out.get("labelOffset") or {"x": 0, "y": 0})
        if overlay.label_offset_x is not None:
            lo["x"] = overlay.label_offset_x
        if overlay.label_offset_y is not None:
            lo["y"] = overlay.label_offset_y
        out["labelOffset"] = lo
    if overlay.source_side is not None:
        out["sourceSide"] = overlay.source_side
    if overlay.source_offset is not None:
        out["sourceOffset"] = overlay.source_offset
    if overlay.target_side is not None:
        out["targetSide"] = overlay.target_side
    if overlay.target_offset is not None:
        out["targetOffset"] = overlay.target_offset
    if overlay.source_anchor_id is not None:
        out["sourceAnchorId"] = overlay.source_anchor_id
    if overlay.target_anchor_id is not None:
        out["targetAnchorId"] = overlay.target_anchor_id
    stamp_edit_lock(out, overlay.edit_locked)
    return out


def stamp_edit_lock(out: dict[str, Any], locked: bool | None) -> None:
    """Overlay wins. True sets the flag; False clears a global lock; None leaves it."""
    if locked is True:
        out["editLocked"] = True
    elif locked is False:
        out.pop("editLocked", None)


def _copy_view_layout(
    view_layout: ViewLayout,
    *,
    nodes: dict[str, ViewNodeLayout] | None = None,
    edges: dict[str, ViewEdgeLayout] | None = None,
    hierarchical_levels_override: int | None | object = ...,
    view_filters: list[dict[str, Any]] | None = None,
    layout_scopes: list[dict[str, Any]] | None = None,
    auto_layout_edge_kinds: dict[str, bool] | None | object = ...,
    sequence_layout: dict[str, Any] | None | object = ...,
    realization_matrix: dict[str, str] | None | object = ...,
    use_case_realization_layout: dict[str, Any] | None | object = ...,
) -> ViewLayout:
    """Rebuild ViewLayout while preserving fields not explicitly overridden."""
    override = view_layout.hierarchical_levels_override
    if hierarchical_levels_override is not ...:
        override = hierarchical_levels_override  # type: ignore[assignment]
    edge_kinds = view_layout.auto_layout_edge_kinds
    if auto_layout_edge_kinds is not ...:
        edge_kinds = auto_layout_edge_kinds  # type: ignore[assignment]
    seq_layout = view_layout.sequence_layout
    if sequence_layout is not ...:
        seq_layout = sequence_layout  # type: ignore[assignment]
    matrix_layout = view_layout.realization_matrix
    if realization_matrix is not ...:
        matrix_layout = realization_matrix  # type: ignore[assignment]
    realization_layout = view_layout.use_case_realization_layout
    if use_case_realization_layout is not ...:
        realization_layout = use_case_realization_layout  # type: ignore[assignment]
    return ViewLayout(
        nodes=nodes if nodes is not None else dict(view_layout.nodes),
        edges=edges if edges is not None else dict(view_layout.edges),
        hierarchical_levels_override=override,
        view_filters=(
            list(view_filters)
            if view_filters is not None
            else list(view_layout.view_filters)
        ),
        layout_scopes=(
            [dict(s) for s in layout_scopes]
            if layout_scopes is not None
            else [dict(s) for s in view_layout.layout_scopes]
        ),
        auto_layout_edge_kinds=dict(edge_kinds) if edge_kinds is not None else None,
        sequence_layout=(
            _copy_sequence_layout(seq_layout) if seq_layout is not None else None
        ),
        realization_matrix=(
            dict(matrix_layout) if matrix_layout is not None else None
        ),
        use_case_realization_layout=(
            _copy_use_case_realization_layout(realization_layout)
            if realization_layout is not None
            else None
        ),
    )


def apply_view_layout_patch(
    layouts: ViewLayouts,
    view_id: str,
    nodes_patch: dict[str, dict[str, Any]],
) -> ViewLayouts:
    """Upsert geometry-only fields into viewLayouts[viewId]."""
    by_view = dict(layouts.by_view)
    view_layout = by_view.get(view_id) or ViewLayout()
    nodes = dict(view_layout.nodes)
    for artifact_id, patch in nodes_patch.items():
        existing = nodes.get(artifact_id) or ViewNodeLayout()
        nodes[artifact_id] = existing.merge_patch(patch)
    by_view[view_id] = _copy_view_layout(view_layout, nodes=nodes)
    return ViewLayouts(by_view=by_view)


def apply_view_layout_edge_patch(
    layouts: ViewLayouts,
    view_id: str,
    edges_patch: dict[str, dict[str, Any]],
) -> ViewLayouts:
    """Upsert routing/waypoints/labelOffset into viewLayouts[viewId]."""
    by_view = dict(layouts.by_view)
    view_layout = by_view.get(view_id) or ViewLayout()
    edges = dict(view_layout.edges)
    for artifact_id, patch in edges_patch.items():
        existing = edges.get(artifact_id) or ViewEdgeLayout()
        edges[artifact_id] = existing.merge_patch(patch)
    by_view[view_id] = _copy_view_layout(view_layout, edges=edges)
    return ViewLayouts(by_view=by_view)


def apply_view_snapshot(
    layout: ViewLayout,
    *,
    parts: dict[str, dict[str, Any]],
    ports: dict[str, dict[str, Any]],
    edges: dict[str, dict[str, Any]],
) -> ViewLayout:
    """Store what the diagram shows, one element at a time.

    Unlike a patch this replaces each listed element's geometry, so a value the
    diagram no longer has is cleared. Elements not listed are hidden by level or
    filter and keep their geometry. Locks, anchors and view settings are not
    diagram geometry and stay as they are.
    """
    nodes = dict(layout.nodes)
    for artifact_id, geometry in parts.items():
        if all(geometry.get(name) is None for name in ("x", "y", "width", "height")):
            continue  # nothing to store; an empty entry must not erase what is saved
        nodes[artifact_id] = replace(
            nodes.get(artifact_id) or ViewNodeLayout(),
            x=_optional_float(geometry.get("x")),
            y=_optional_float(geometry.get("y")),
            width=_optional_float(geometry.get("width")),
            height=_optional_float(geometry.get("height")),
        )
    for artifact_id, geometry in ports.items():
        nodes[artifact_id] = replace(
            nodes.get(artifact_id) or ViewNodeLayout(),
            side=str(geometry["side"]) if geometry.get("side") else None,
            offset=_optional_float(geometry.get("offset")),
            label_offset=parse_port_label_offset(geometry.get("labelOffset")),
        )
    new_edges = dict(layout.edges)
    for artifact_id, geometry in edges.items():
        existing = new_edges.get(artifact_id) or ViewEdgeLayout()
        new_edges[artifact_id] = replace(
            ViewEdgeLayout.from_dict(geometry),
            edit_locked=existing.edit_locked,
        )
    return _copy_view_layout(layout, nodes=nodes, edges=new_edges)


def _optional_float(value: Any) -> float | None:
    return float(value) if value is not None else None


def apply_view_hierarchy_override(
    layouts: ViewLayouts,
    view_id: str,
    override: int | None,
) -> ViewLayouts:
    """Set or clear per-view hierarchicalLevelsOverride (None clears)."""
    by_view = dict(layouts.by_view)
    view_layout = by_view.get(view_id) or ViewLayout()
    levels = max(1, int(override)) if override is not None else None
    by_view[view_id] = _copy_view_layout(
        view_layout, hierarchical_levels_override=levels
    )
    return ViewLayouts(by_view=by_view)


def apply_view_filters(
    layouts: ViewLayouts,
    view_id: str,
    filters: list[dict[str, Any]] | None,
) -> ViewLayouts:
    """Replace per-view viewFilters list (None or [] clears)."""
    by_view = dict(layouts.by_view)
    view_layout = by_view.get(view_id) or ViewLayout()
    by_view[view_id] = _copy_view_layout(
        view_layout,
        view_filters=_normalize_view_filters(filters or []),
    )
    return ViewLayouts(by_view=by_view)


def apply_layout_scopes(
    layouts: ViewLayouts,
    view_id: str,
    raw: list[dict[str, Any]] | None,
) -> ViewLayouts:
    """Replace the per-view Layout Rules scopes (None or [] clears)."""
    by_view = dict(layouts.by_view)
    view_layout = by_view.get(view_id) or ViewLayout()
    by_view[view_id] = _copy_view_layout(
        view_layout,
        layout_scopes=_normalize_layout_scopes(raw or []),
    )
    return ViewLayouts(by_view=by_view)


def apply_legacy_layout_rules(
    layouts: ViewLayouts,
    view_id: str,
    rules: list[dict[str, Any]] | None,
    layered: dict[str, Any] | None,
) -> ViewLayouts:
    """Old `layoutRules` / `layeredLayout` patch: replace the scopes with
    their migration (see migrate_legacy_layout)."""
    by_view = dict(layouts.by_view)
    view_layout = by_view.get(view_id) or ViewLayout()
    by_view[view_id] = _copy_view_layout(
        view_layout,
        layout_scopes=migrate_legacy_layout(rules, layered),
    )
    return ViewLayouts(by_view=by_view)


def apply_auto_layout_edge_kinds(
    layouts: ViewLayouts,
    view_id: str,
    raw: dict[str, Any] | None,
) -> ViewLayouts:
    """Replace per-view AutoLayout edge kinds (None clears)."""
    by_view = dict(layouts.by_view)
    view_layout = by_view.get(view_id) or ViewLayout()
    by_view[view_id] = _copy_view_layout(
        view_layout,
        auto_layout_edge_kinds=normalize_auto_layout_edge_kinds(raw),
    )
    return ViewLayouts(by_view=by_view)



def apply_sequence_layout(
    layouts: ViewLayouts,
    view_id: str,
    raw: dict[str, Any] | None,
) -> ViewLayouts:
    """Replace per-view sequence layout (None clears)."""
    by_view = dict(layouts.by_view)
    view_layout = by_view.get(view_id) or ViewLayout()
    by_view[view_id] = _copy_view_layout(
        view_layout,
        sequence_layout=normalize_sequence_layout(raw),
    )
    return ViewLayouts(by_view=by_view)


def apply_realization_matrix(
    layouts: ViewLayouts,
    view_id: str,
    raw: dict[str, Any] | None,
) -> ViewLayouts:
    """Replace per-view realization matrix choice (None clears)."""
    by_view = dict(layouts.by_view)
    view_layout = by_view.get(view_id) or ViewLayout()
    by_view[view_id] = _copy_view_layout(
        view_layout,
        realization_matrix=normalize_realization_matrix(raw),
    )
    return ViewLayouts(by_view=by_view)


def apply_use_case_realization_layout(
    layouts: ViewLayouts,
    view_id: str,
    raw: dict[str, Any] | None,
    known_ids: set[str] | None = None,
) -> ViewLayouts:
    """Replace per-view use case realization layout (None clears).

    With `known_ids`, lanes the model does not have are dropped.
    """
    by_view = dict(layouts.by_view)
    view_layout = by_view.get(view_id) or ViewLayout()
    layout = normalize_use_case_realization_layout(raw)
    if known_ids is not None:
        layout = prune_use_case_realization_layout(layout, known_ids)
    by_view[view_id] = _copy_view_layout(view_layout, use_case_realization_layout=layout)
    return ViewLayouts(by_view=by_view)
