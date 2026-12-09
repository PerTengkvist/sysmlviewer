"""A SysML keyword is never read as the name of an action in a flow."""

import pytest

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind
from domain.sysml_keywords import RESERVED

KEYWORDS = ["accept", "send", "assign", "for", "while", "loop", "terminate"]


def _parse(text: str):
    return SubsetSysmlParser().parse(text, file_id="f1")


def _succs(r):
    return {(e.source_id, e.target_id) for e in r.elements.values()
            if e.kind == ArtifactKind.SUCCESSION}


@pytest.mark.parametrize("word", KEYWORDS)
def test_then_keyword_target_warns(word):
    r = _parse(f"action def A {{\n first start;\n then {word} x;\n then b;\n}}")
    assert r.warnings == [f"line 3: 'then {word}' ignored in alpha subset"]
    assert word not in {e.name for e in r.elements.values()}
    assert "x" not in {e.name for e in r.elements.values()}
    assert _succs(r) == {("A::start", "A::b")}


@pytest.mark.parametrize("word", ["fork", "join", "merge", "decide"])
def test_control_node_keyword_is_a_declaration(word):
    r = _parse(f"action def A {{\n first start;\n then {word} x;\n then b;\n}}")
    assert r.warnings == []
    assert r.elements["A::x"].type_ref == word
    assert word not in {e.name for e in r.elements.values()}
    assert _succs(r) == {("A::start", "A::x"), ("A::x", "A::b")}


def test_first_keyword_warns():
    r = _parse("action def A { first fork then a; }")
    assert r.warnings == ["line 1: 'first fork' ignored in alpha subset"]
    assert {e.name for e in r.elements.values()} == {"A"}


def test_first_then_keyword_target_warns():
    r = _parse("action def A { first a then merge; }")
    assert r.warnings == ["line 1: 'then merge' ignored in alpha subset"]
    assert _succs(r) == set()


def test_succession_keyword_end_warns():
    r = _parse("action def A { succession s first a then merge; }")
    assert r.warnings == ["line 1: 'then merge' ignored in alpha subset"]
    assert _succs(r) == set()


def test_short_if_keyword_names_warn():
    r = _parse("action def A { first start; then if fork then a else b; }")
    assert r.warnings == ["line 1: 'then if fork' ignored in alpha subset"]
    assert not any(e.name in RESERVED for e in r.elements.values())


def test_no_element_is_named_as_a_reserved_word():
    r = _parse(
        "action def A { first start; then fork f1; then join; then merge m; then decide d;"
        " then accept s; first send then x; succession first a then loop; then done; }"
    )
    assert not [e.id for e in r.elements.values() if e.name in RESERVED]
    assert r.warnings  # every lost statement says so


def test_probe_wash_has_no_keyword_actions():
    text = """action def Wash {
  action spray; action sweep;
  first start;
  then fork;
    then spray;
    then sweep;
  first spray then rinsed;
  first sweep then rinsed;
  join rinsed;
  then merge again;
  then decide clean;
    if spotless then dry;
    else again;
  first dry then done;
}
action def Loop { first start; then fork f1; then a; then done; }
"""
    r = _parse(text)
    assert not [e.id for e in r.elements.values() if e.name in RESERVED]
    lines = {int(w.split(":")[0].split()[1]) for w in r.warnings}
    # the control nodes are declarations now (control-nodes plan, step 8); `if ..;` and
    # `else ..;` on lines 12 and 13 are read in step 10
    assert lines == {12, 13}


def test_quoted_keyword_names_are_names():
    r = _parse("action def A { action 'merge'; first start; then 'merge'; then done; }")
    assert r.warnings == []
    assert _succs(r) == {("A::start", "A::merge"), ("A::merge", "A::done")}


def test_quoted_keyword_names_in_first_and_succession():
    r = _parse("action def A { first 'join' then 'fork'; succession s first 'fork' then done; }")
    assert r.warnings == []
    assert _succs(r) == {("A::join", "A::fork"), ("A::fork", "A::done")}


def test_quoted_keyword_names_in_if_else():
    r = _parse("action def A { first start; then if 'decide' then 'merge' else 'loop'; }")
    assert r.warnings == []
    assert {e.name for e in r.elements.values()} >= {"decide", "merge", "loop"}
    assert ("A::decide", "A::merge") in _succs(r) and ("A::decide", "A::loop") in _succs(r)


def test_quoted_keyword_names_in_perform():
    r = _parse("action def A { first start; perform 'merge'; then perform 'end'; then done; }")
    assert not [w for w in r.warnings if "ignored" in w]
    assert {"A::merge", "A::end"} <= set(r.elements)


def test_standalone_perform_keyword_warns():
    r = _parse("action def A {\n first start;\n perform merge;\n then done;\n}")
    assert r.warnings == ["line 3: 'perform merge' ignored in alpha subset"]
    assert "A::merge" not in r.elements
    assert ("A::start", "A::done") in _succs(r)


def test_standalone_perform_in_part_is_not_a_flow_step():
    r = _parse("package P { part def X { perform merge; } }")
    assert not [w for w in r.warnings if "ignored" in w]


def test_then_if_with_body_warns_at_the_if():
    r = _parse("action def A {\n first start;\n then if g then { perform x; }\n}")
    assert r.warnings[0] == (
        "line 3: 'then if' without a name after 'then' ignored in alpha subset"
    )
