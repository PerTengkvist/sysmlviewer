"""A SysML keyword is never read as the name of an action in a flow."""

import pytest

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind
from domain.sysml_keywords import RESERVED

KEYWORDS = ["fork", "join", "merge", "decide", "accept", "send", "assign", "for", "while",
            "loop", "terminate"]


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
    # `then fork;` `join rinsed;` `then merge again;` `then decide clean;` `if ..;` `else ..;`
    # on lines 4, 9, 10, 11, 12, 13 and `then fork f1;` on line 16
    assert {4, 9, 10, 11, 12, 13, 16} <= lines
