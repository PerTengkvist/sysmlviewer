"""Control nodes and guarded successions through the serializer (control-nodes plan, step 11)."""

import pytest

from adapters.parser.subset_parser import SubsetSysmlParser
from adapters.parser.subset_serializer import serialize_file
from domain.models import ArtifactKind

WASH = """package P {
action def Wash {
  action spray; action sweep; action inspect; action dry;
  first start;
  then fork;
    then spray;
    then sweep;
  first spray then rinsed;
  first sweep then rinsed;
  join rinsed;
  then merge again;
  then inspect;
  then decide clean;
    if spotless then dry;
    else again;
  first dry then done;
}
}"""


def _parse(text):
    return SubsetSysmlParser().parse(text, "f1")


def _write(text):
    return serialize_file(_parse(text).elements, "f1")


def _graph(r):
    nodes = {(e.id, e.type_ref) for e in r.elements.values() if e.kind == ArtifactKind.ACTION}
    edges = {(e.source_id, e.target_id, e.guard, e.is_else) for e in r.elements.values()
             if e.kind == ArtifactKind.SUCCESSION}
    return nodes, edges


@pytest.mark.parametrize("kind", ["fork", "join", "merge", "decide"])
def test_control_nodes_written_as_keywords(kind):
    out = _write(f"package P {{ action def A {{ {kind} n1; }} }}")
    assert f"  {kind} n1;" in out
    assert f"n1 : {kind}" not in out


def test_decide_group():
    out = _write(WASH)
    lines = [ln.strip() for ln in out.splitlines()]
    at = lines.index("decide clean;")
    assert lines[at + 1:at + 3] == ["if spotless then dry;", "else again;"]
    assert not [ln for ln in lines if ln.startswith("succession") and "spotless" in ln]


def test_roundtrip_wash():
    first = _parse(WASH)
    out = serialize_file(first.elements, "f1")
    second = _parse(out)
    assert second.warnings == [], out
    # anonymous guarded successions may be numbered differently, so ids are not compared
    assert _graph(second) == _graph(first), out


def test_guarded_successions_do_not_clobber_plain_ones():
    first = _parse(WASH)
    second = _parse(serialize_file(first.elements, "f1"))
    succs = lambda r: [e for e in r.elements.values() if e.kind == ArtifactKind.SUCCESSION]
    assert len(succs(second)) == len(succs(first))
    plain = lambda r: {e.id: (e.source_id, e.target_id) for e in succs(r) if not e.guard
                       and not e.is_else}
    assert plain(second) == plain(first)


def test_roundtrip_short_form():
    text = "package P { action def A { first start; then if g then a else b; then c; } }"
    first = _parse(text)
    second = _parse(serialize_file(first.elements, "f1"))
    assert second.warnings == []
    assert set(second.elements) == set(first.elements)
    assert _graph(second) == _graph(first)


def test_anonymous_nodes_keep_ids():
    first = _parse("package P { action def A { first start; then fork; then a; then fork;"
                   " then b; then join; } }")
    out = serialize_file(first.elements, "f1")
    assert "fork fork1;" in out and "fork fork2;" in out and "join join1;" in out
    second = _parse(out)
    assert {"P::A::fork1", "P::A::fork2", "P::A::join1"} <= set(second.elements)
    assert second.elements["P::A::fork2"].type_ref == "fork"


def test_guarded_succession_from_a_plain_action_is_named():
    first = _parse("package P { action def A { action a; first a if g then b; } }")
    out = serialize_file(first.elements, "f1")
    second = _parse(out)
    assert second.warnings == [], out
    assert _graph(second) == _graph(first)
