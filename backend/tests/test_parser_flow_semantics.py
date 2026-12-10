"""Previous node and branches in an action flow (control-nodes plan, step 9, B7)."""

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind


def _parse(text: str):
    return SubsetSysmlParser().parse(text, file_id="f1")


def _succs(r):
    return {(e.source_id, e.target_id) for e in r.elements.values()
            if e.kind == ArtifactKind.SUCCESSION}


def test_fork_branches():
    r = _parse("action def A { first start; then fork; then spray; then sweep; }")
    assert r.warnings == []
    assert _succs(r) == {
        ("A::start", "A::fork1"), ("A::fork1", "A::spray"), ("A::fork1", "A::sweep"),
    }


def test_brake_example():
    r = _parse(
        "action def A { action TurnOn; then fork; then monitorBrakePedal; then monitorTraction;"
        " then braking; action monitorBrakePedal; then joinNode; action monitorTraction;"
        " then joinNode; action braking; then joinNode; join joinNode; then done; }"
    )
    assert r.warnings == []
    assert _succs(r) == {
        ("A::TurnOn", "A::fork1"),
        ("A::fork1", "A::monitorBrakePedal"),
        ("A::fork1", "A::monitorTraction"),
        ("A::fork1", "A::braking"),
        ("A::monitorBrakePedal", "A::joinNode"),
        ("A::monitorTraction", "A::joinNode"),
        ("A::braking", "A::joinNode"),
        ("A::joinNode", "A::done"),
    }
    assert r.elements["A::joinNode"].type_ref == "join"


def test_action_declaration_is_previous():
    r = _parse("action def A { first start; then a; action b; then c; }")
    assert _succs(r) == {("A::start", "A::a"), ("A::b", "A::c")}


def test_chain_rule_unchanged():
    r = _parse("action def A { first start; then a; then b; then done; }")
    assert _succs(r) == {("A::start", "A::a"), ("A::a", "A::b"), ("A::b", "A::done")}
    assert {"A::succ1", "A::succ2", "A::succ3"} <= set(r.elements)
    assert (r.elements["A::succ3"].source_id, r.elements["A::succ3"].target_id) == (
        "A::b", "A::done")


def test_merge_then_chain():
    r = _parse("action def A { first start; then merge m; then a; then b; }")
    assert _succs(r) == {("A::start", "A::m"), ("A::m", "A::a"), ("A::a", "A::b")}


def test_decide_branches_like_fork():
    r = _parse("action def A { first start; then decide d; then x; then y; }")
    assert _succs(r) == {("A::start", "A::d"), ("A::d", "A::x"), ("A::d", "A::y")}


def test_first_ends_the_branches():
    r = _parse("action def A { first start; then fork f; then a; first a then b; then c; }")
    assert _succs(r) == {("A::start", "A::f"), ("A::f", "A::a"), ("A::a", "A::b"),
                         ("A::b", "A::c")}


def test_control_node_declaration_is_previous():
    r = _parse("action def A { first start; then a; join j; then b; }")
    assert _succs(r) == {("A::start", "A::a"), ("A::j", "A::b")}
