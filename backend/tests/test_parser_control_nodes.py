"""fork, join, merge and decide as declared nodes of an action flow (control-nodes plan, step 8)."""

import pytest

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind

KINDS = ["fork", "join", "merge", "decide"]


def _parse(text: str):
    return SubsetSysmlParser().parse(text, file_id="f1")


def _succs(r):
    return {(e.source_id, e.target_id) for e in r.elements.values()
            if e.kind == ArtifactKind.SUCCESSION}


def test_named_declarations():
    r = _parse("action def A { fork f1; join j1; merge m1; decide d; }")
    assert r.warnings == []
    got = {r.elements[f"A::{n}"].type_ref for n in ("f1", "j1", "m1", "d")}
    assert got == set(KINDS)
    assert r.elements["A::f1"].kind == ArtifactKind.ACTION
    assert r.elements["A::f1"].parent_id == "A"
    assert {"A::f1", "A::j1", "A::m1", "A::d"} <= set(r.elements["A"].children)


@pytest.mark.parametrize("kind", KINDS)
def test_then_declarations(kind):
    r = _parse(f"action def A {{ first start; then {kind} n1; then b; }}")
    assert r.warnings == []
    assert r.elements["A::n1"].type_ref == kind
    assert ("A::start", "A::n1") in _succs(r)
    assert ("A::n1", "A::b") in _succs(r)


def test_anonymous_ids():
    r = _parse("action def A { first start; then fork; then a; then fork; then b; then merge;"
               " then join; }")
    assert r.warnings == []
    assert {"A::fork1", "A::fork2", "A::merge1", "A::join1"} <= set(r.elements)
    assert r.elements["A::fork2"].name == "fork2"
    assert r.elements["A::fork2"].type_ref == "fork"


def test_succession_numbering_ignores_control_nodes():
    plain = _parse("action def A { first start; then a; then b; then done; }")
    nodes = _parse("action def A { first start; then fork; then a; then merge; then b;"
                   " then done; }")
    assert {i for i in plain.elements if "::succ" in i} == {"A::succ1", "A::succ2", "A::succ3"}
    assert {"A::succ1", "A::succ2", "A::succ3", "A::succ4", "A::succ5"} <= set(nodes.elements)


def test_forward_reference_upgraded():
    r = _parse("action def A { action spray; first spray then j1; join j1; }")
    assert r.warnings == []
    assert [e.id for e in r.elements.values() if e.name == "j1"] == ["A::j1"]
    assert r.elements["A::j1"].type_ref == "join"
    assert ("A::spray", "A::j1") in _succs(r)


def test_redeclaration_warns():
    r = _parse("package P {\n action def A {\n action j1;\n join j1;\n }\n}")
    assert r.warnings == ["line 4: 'j1' is already declared in 'P::A'"]
    assert r.elements["P::A::j1"].type_ref is None


def test_control_node_declared_twice_warns():
    r = _parse("action def A { fork f; join f; }")
    assert r.warnings == ["line 1: 'f' is already declared in 'A'"]
    assert r.elements["A::f"].type_ref == "fork"


def test_control_node_in_use_case_and_case():
    r = _parse("use case def U { first start; then fork f; then a; join j; }\n"
               "case def C { first start; then merge m; then a; decide d; }")
    assert r.warnings == []
    assert r.elements["U::f"].type_ref == "fork" and r.elements["U::j"].type_ref == "join"
    assert r.elements["C::m"].type_ref == "merge" and r.elements["C::d"].type_ref == "decide"


@pytest.mark.parametrize("body", ["package P { fork f; }", "part def X { fork f; }"])
def test_outside_flow_warns(body):
    r = _parse(body)
    assert r.warnings == ["line 1: 'fork' ignored in alpha subset"]
    assert not [e for e in r.elements.values() if e.type_ref == "fork"]


def test_no_type_warning():
    r = _parse("action def A { fork f; join j; merge m; decide d; then done; }")
    assert not [w for w in r.warnings if "could not be resolved" in w]


def test_quoted_name_is_not_a_node():
    r = _parse("action def A { first start; then 'fork'; then done; }")
    assert r.warnings == []
    assert r.elements["A::fork"].type_ref is None
