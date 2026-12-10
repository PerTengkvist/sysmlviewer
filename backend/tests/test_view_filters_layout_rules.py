"""Persist and round-trip viewFilters on view layout files.

Layout Rules scopes are covered in test_layout_scopes.py.
"""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from adapters.api.app import create_app
from helpers import add_content_file, api_url

SIMPLE = """
package Pkg {
  part def Root {
    part engine;
    part wheel;
  }
  view def SimpleView : GeneralView {
    expose Root;
  }
}
"""


def _client(tmp_path: Path) -> tuple[TestClient, str, str]:
    app = create_app(data_dir=tmp_path)
    client = TestClient(app)
    project_id = client.post(api_url("/projects"), json={"name": "F"}).json()["id"]
    add_content_file(client, project_id, tmp_path, "simple.sysml", SIMPLE)
    return client, project_id, "Pkg::SimpleView"


def test_view_filters_roundtrip(tmp_path: Path):
    client, project_id, view_id = _client(tmp_path)
    filters = [
        {
            "id": "f1",
            "kind": "part",
            "matchField": "name",
            "namePattern": "Eng*",
            "enabled": True,
        }
    ]
    patched = client.patch(
        api_url(f"/projects/{project_id}/visualization"),
        json={
            "viewId": view_id,
            "viewFilters": filters,
            "structureNotation": "sysmlv2",
        },
    )
    assert patched.status_code == 200

    payload = client.get(
        api_url(f"/projects/{project_id}/views/{view_id}"),
        params={"levels": 5},
    ).json()
    assert payload["viewFilters"] == filters


def test_geometry_patch_preserves_view_filters(tmp_path: Path):
    client, project_id, view_id = _client(tmp_path)
    filters = [
        {
            "id": "f1",
            "kind": "part",
            "matchField": "name",
            "namePattern": "*",
            "enabled": False,
        }
    ]
    client.patch(
        api_url(f"/projects/{project_id}/visualization"),
        json={
            "viewId": view_id,
            "viewFilters": filters,
            "structureNotation": "sysmlv2",
        },
    )
    engine_id = "Pkg::Root::engine"
    client.patch(
        api_url(f"/projects/{project_id}/visualization"),
        json={
            "viewId": view_id,
            "structureNotation": "sysmlv2",
            "nodes": {engine_id: {"x": 120, "y": 80}},
        },
    )
    payload = client.get(
        api_url(f"/projects/{project_id}/views/{view_id}"),
        params={"levels": 5},
    ).json()
    assert payload["viewFilters"] == filters
    assert payload["visualization"]["nodes"][engine_id]["x"] == 120


def test_patch_dependency_metadata_keywords(tmp_path: Path):
    app = create_app(data_dir=tmp_path)
    client = TestClient(app)
    project_id = client.post(api_url("/projects"), json={"name": "D"}).json()["id"]
    sample = """
package P {
  part def Root {
    part a;
    part b;
    #Energy dependency from a to b;
  }
}
"""
    add_content_file(client, project_id, tmp_path, "d.sysml", sample)
    deps = [
        (eid, el)
        for eid, el in client.get(api_url(f"/projects/{project_id}")).json()["semantic"].items()
        if el["kind"] == "dependency"
    ]
    assert len(deps) == 1
    dep_id, dep = deps[0]
    assert dep["metadataKeywords"] == ["Energy"]

    patched = client.patch(
        api_url(f"/projects/{project_id}/semantic/{dep_id}"),
        json={"metadataKeywords": ["Mount"]},
    )
    assert patched.status_code == 200
    assert patched.json()["semantic"][dep_id]["metadataKeywords"] == ["Mount"]


def test_view_filters_type_field_roundtrip(tmp_path: Path):
    client, project_id, view_id = _client(tmp_path)
    filters = [
        {
            "id": "f1",
            "kind": "part",
            "matchField": "type",
            "namePattern": "Function*",
            "enabled": True,
        }
    ]
    patched = client.patch(
        api_url(f"/projects/{project_id}/visualization"),
        json={
            "viewId": view_id,
            "viewFilters": filters,
            "structureNotation": "sysmlv2",
        },
    )
    assert patched.status_code == 200
    payload = client.get(
        api_url(f"/projects/{project_id}/views/{view_id}"),
        params={"levels": 5},
    ).json()
    assert payload["viewFilters"] == filters
    assert payload["viewFilters"][0]["matchField"] == "type"


def _patch_and_get_filters(tmp_path: Path, filters: list[dict]) -> list[dict]:
    client, project_id, view_id = _client(tmp_path)
    patched = client.patch(
        api_url(f"/projects/{project_id}/visualization"),
        json={
            "viewId": view_id,
            "viewFilters": filters,
            "structureNotation": "sysmlv2",
        },
    )
    assert patched.status_code == 200
    payload = client.get(
        api_url(f"/projects/{project_id}/views/{view_id}"),
        params={"levels": 5},
    ).json()
    return payload["viewFilters"]


def _row(**extra) -> dict:
    return {
        "id": "f1",
        "kind": "part",
        "matchField": "type",
        "namePattern": "Function",
        "enabled": True,
        **extra,
    }


def test_view_filters_include_mode_roundtrip(tmp_path: Path):
    filters = [_row(mode="include")]
    assert _patch_and_get_filters(tmp_path, filters) == filters


def test_view_filters_exclude_mode_is_omitted(tmp_path: Path):
    got = _patch_and_get_filters(tmp_path, [_row(mode="exclude")])
    assert got == [_row()]
    assert "mode" not in got[0]


def test_unknown_mode_is_dropped(tmp_path: Path):
    got = _patch_and_get_filters(tmp_path, [_row(mode="only")])
    assert got == [_row()]
