"""Successions keep their text order: the frontend picks loop edges from it."""

from pathlib import Path

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind

from helpers import open_example_copy

DIAGRAMS = Path(__file__).resolve().parents[2] / "examples" / "diagrams"


def test_flow_children_keep_succession_order():
    r = SubsetSysmlParser().parse(
        "action def F { action a; action b; first start; then a; then b;"
        " then if g then a else c; first c then done; }",
        file_id="f1",
    )
    flow = r.elements["F"]
    succs = [
        (r.elements[c].source_id, r.elements[c].target_id)
        for c in flow.children
        if r.elements[c].kind == ArtifactKind.SUCCESSION
    ]
    assert succs == [
        ("F::start", "F::a"),
        ("F::a", "F::b"),
        ("F::b", "F::g"),
        ("F::g", "F::a"),
        ("F::g", "F::c"),
        ("F::c", "F::done"),
    ]


def test_action_flow_payload_keeps_children_order(tmp_path: Path):
    _repo, project, service = open_example_copy(DIAGRAMS, tmp_path)
    view = service.get_view(project.id, "ActionExample::BootFlowView")
    semantic = view["semantic"] if isinstance(view, dict) else view.semantic
    children = semantic["ActionExample::BootFlow"]["children"]
    succ = [c.rsplit("::", 1)[-1] for c in children if semantic[c]["kind"] == "succession"]
    assert succ == ["s1", "s2", "s3", "yes", "no", "s4", "s5"]
