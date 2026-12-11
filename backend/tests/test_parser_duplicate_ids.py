"""A named and an anonymous element never share a generated id, and none overwrites another."""

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind


def _parse(body: str, wrap: str = "state def S {{ {} }}"):
    return SubsetSysmlParser().parse("package P { " + wrap.format(body) + " }", "f1")


def _ends(result, kind=ArtifactKind.TRANSITION):
    return {
        e.id: (e.source_id.split("::")[-1], e.target_id.split("::")[-1])
        for e in result.elements.values()
        if e.kind == kind
    }


def test_anonymous_transition_skips_a_named_id():
    result = _parse("state A; state B; transition t1 first A then B; accept X then A;")
    assert result.warnings == []
    assert _ends(result) == {"P::S::t1": ("A", "B"), "P::S::t2": ("B", "A")}
    assert result.elements["P::S::t2"].trigger == "X"


def test_anonymous_first_then_skips_a_named_id():
    result = _parse("state A; state B; transition t1 first A then B; transition first B then A;")
    assert result.warnings == []
    assert _ends(result) == {"P::S::t1": ("A", "B"), "P::S::t2": ("B", "A")}


def test_named_after_anonymous_keeps_the_first_and_warns():
    result = _parse("state A; accept X then B; state B; transition t1 first B then A;")
    assert result.warnings == ["line 1: 't1' is already declared in 'P::S'"]
    assert _ends(result) == {"P::S::t1": ("A", "B")}
    assert result.elements["P::S::t1"].trigger == "X"


def test_from_to_names_do_not_collide_either():
    result = _parse("state A; state B; transition t1 from A to B; transition from B to A;")
    assert sorted(_ends(result)) == ["P::S::t1", "P::S::t2"]


def test_action_flow_anonymous_succession_skips_a_named_id():
    result = _parse(
        "first start; succession succ1 first a then b; then c; then done;",
        wrap="action def S {{ {} }}",
    )
    assert result.warnings == []
    ends = _ends(result, ArtifactKind.SUCCESSION)
    assert ends["P::S::succ1"] == ("a", "b")
    assert len(ends) == 3 and all(k != "P::S::succ1" or v == ("a", "b") for k, v in ends.items())


def test_action_flow_named_after_anonymous_keeps_both():
    result = _parse(
        "first a then b; succession succ1 first b then c;",
        wrap="action def S {{ {} }}",
    )
    ends = _ends(result, ArtifactKind.SUCCESSION)
    assert sorted(ends.values()) == [("a", "b"), ("b", "c")]


def test_placeholders_and_forward_references_are_not_duplicates():
    result = _parse(
        "entry; then Off; transition first Off then On; state Off; state On;"
    )
    assert result.warnings == []
    flow = _parse(
        "first start; then j; first a then j; join j; action a; then done;",
        wrap="action def S {{ {} }}",
    )
    assert flow.warnings == []
