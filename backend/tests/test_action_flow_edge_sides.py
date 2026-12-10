"""Sides of a succession (Redraw: Connections) are saved per view, and nothing else moves."""

import json
import shutil
from pathlib import Path

import pytest
from adapters.api.app import create_app
from fastapi.testclient import TestClient

from helpers import api_url

DIAGRAMS = Path(__file__).resolve().parents[2] / "examples" / "diagrams"
VIEW_ID = "ActionExample::BootFlowView"
SUCCESSION = "ActionExample::BootFlow::s3"


@pytest.fixture()
def opened(tmp_path: Path):
    copy = tmp_path / "diagrams"
    shutil.copytree(DIAGRAMS, copy)
    client = TestClient(create_app(data_dir=copy))
    res = client.post(api_url("/session/open"), json={"projectFile": str(copy / "project.json")})
    assert res.status_code == 200, res.text
    return client, res.json()["project"]["id"], copy


def patch_sides(client, pid, sides):
    return client.patch(
        api_url(f"/projects/{pid}/visualization"),
        json={"viewId": VIEW_ID, "edges": {SUCCESSION: {"artifactId": SUCCESSION, **sides}}},
    )


def view_file(copy: Path) -> dict:
    return json.loads((copy / "views" / "BootFlowView.json").read_text(encoding="utf-8"))


def test_succession_sides_round_trip_in_view(opened):
    client, pid, copy = opened
    res = patch_sides(client, pid, {"sourceSide": "right", "targetSide": "left"})
    assert res.status_code == 200, res.text
    edge = client.get(api_url(f"/projects/{pid}/views/{VIEW_ID}")).json()["visualization"]["edges"][SUCCESSION]
    assert (edge["sourceSide"], edge["targetSide"]) == ("right", "left")
    saved = view_file(copy)["edges"][SUCCESSION]
    assert (saved["sourceSide"], saved["targetSide"]) == ("right", "left")


def test_null_clears_succession_sides(opened):
    client, pid, copy = opened
    assert patch_sides(client, pid, {"sourceSide": "right", "targetSide": "left"}).status_code == 200
    assert patch_sides(client, pid, {"sourceSide": None, "targetSide": None}).status_code == 200
    edge = client.get(api_url(f"/projects/{pid}/views/{VIEW_ID}")).json()["visualization"]["edges"].get(SUCCESSION, {})
    assert edge.get("sourceSide") is None and edge.get("targetSide") is None
    saved = (view_file(copy).get("edges") or {}).get(SUCCESSION, {})
    assert "sourceSide" not in saved and "targetSide" not in saved


def test_edge_patch_leaves_nodes_and_project_alone(opened):
    client, pid, copy = opened
    nodes_before = view_file(copy)["nodes"]
    state_before = (copy / "state.json").read_bytes()
    project_before = (copy / "project.json").read_bytes()
    assert patch_sides(client, pid, {"sourceSide": "right", "targetSide": "left"}).status_code == 200
    assert view_file(copy)["nodes"] == nodes_before
    assert (copy / "state.json").read_bytes() == state_before
    assert (copy / "project.json").read_bytes() == project_before
    view = client.get(api_url(f"/projects/{pid}/views/{VIEW_ID}")).json()
    assert view["visualization"]["nodes"]  # still the saved layout
    project = client.get(api_url(f"/projects/{pid}")).json()
    assert "sourceSide" not in (project.get("visualization", {}).get("edges", {}).get(SUCCESSION) or {})
