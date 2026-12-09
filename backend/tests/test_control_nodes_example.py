"""examples/diagrams/control_nodes.sysml: fork, join, merge and decide end to end (plan step 13)."""

from __future__ import annotations

import subprocess
import sys

from adapters.api.static_paths import resolve_repo_root
from helpers import open_example_copy

ROOT = resolve_repo_root()
DIAGRAMS = ROOT / "examples" / "diagrams"
P = "ControlNodes"


def test_example_parses_clean():
    out = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "check_sysml.py"), str(DIAGRAMS)],
        capture_output=True, text=True, env={"PYTHONPATH": str(ROOT / "backend" / "src")},
    ).stdout
    assert "control_nodes" not in out
    # the two findings of use_case_realization.sysml are all the realization check reports
    assert "realization: 2 use cases in scope, 2 findings" in out


def test_actionflow_payload(tmp_path):
    _, project, service = open_example_copy(DIAGRAMS, tmp_path)
    view = service.get_view(project.id, f"{P}::WashFlowView")
    assert view["diagramMode"] == "actionFlow"
    sem = view["semantic"]
    kinds = {n: sem[f"{P}::Wash::{n}"]["typeRef"] for n in ("fork1", "rinsed", "again", "clean")}
    assert kinds == {"fork1": "fork", "rinsed": "join", "again": "merge", "clean": "decide"}
    out = {(e["targetId"].rsplit("::", 1)[1], e.get("guard"), e.get("isElse", False))
           for e in sem.values()
           if e["kind"] == "succession" and e["sourceId"] == f"{P}::Wash::clean"}
    assert out == {("dry", "spotless", False), ("again", None, True)}


def test_realization_payload_keeps_the_nodes(tmp_path):
    _, project, service = open_example_copy(DIAGRAMS, tmp_path)
    view = service.get_view(project.id, f"{P}::WashRealization")
    assert view["diagramMode"] == "useCaseRealization"
    sem = view["semantic"]
    for name in ("retry", "fork1", "rinsed", "clean"):
        assert f"{P}::WashCar::{name}" in sem
    # the function flow's fork comes with its flow but is no step to trace
    assert sem[f"{P}::Washer::rinseFlow::fork1"]["typeRef"] == "fork"
