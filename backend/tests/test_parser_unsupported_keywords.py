"""Statements the parser knows by name but does not read are skipped with a warning."""

import pytest

from adapters.parser.subset_parser import SubsetSysmlParser
from domain import sysml_keywords as kw

BODIES = ["package", "part def", "action def", "state def", "requirement def", "use case def"]
WORDS = sorted(kw.UNSUPPORTED - {"item"} | {"accept", "event", "ref"})


def _parse(text: str):
    return SubsetSysmlParser().parse(text, file_id="f1")


@pytest.mark.parametrize("body", BODIES)
@pytest.mark.parametrize("word", ["constraint", "verify", "in", "send", "enum", "terminate"])
def test_unsupported_keyword_warns_in_every_body(body, word):
    inner = f"{word} x; part after;"
    outer = f"{body} B {{ {inner} }}"
    r = _parse(outer)
    assert r.warnings == [f"line 1: '{word}' ignored in alpha subset"]
    assert any(e.name == "after" for e in r.elements.values())


@pytest.mark.parametrize("word", WORDS)
def test_every_unsupported_word_warns(word):
    r = _parse(f"part def X {{ {word} x; part after; }}")
    assert r.warnings == [f"line 1: '{word}' ignored in alpha subset"]
    assert "X::after" in r.elements


def test_warning_has_line_of_statement():
    r = _parse("package P {\n  part def X;\n  constraint def C;\n}")
    assert r.warnings == ["line 3: 'constraint' ignored in alpha subset"]


def test_block_statement_skipped_once():
    r = _parse("package P { constraint def C { attribute x; } part after; }")
    assert r.warnings == ["line 1: 'constraint' ignored in alpha subset"]
    assert "P::C::x" not in r.elements
    assert "P::after" in r.elements


def test_directed_feature_warns():
    r = _parse("package P { port def Q { in item a : E; out attribute b : Real; } }")
    assert r.warnings == [
        "line 1: 'in' ignored in alpha subset",
        "line 1: 'out' ignored in alpha subset",
    ]
    assert r.elements["P::Q"].children == []


def test_metadata_usage_warns():
    r = _parse("package P { part def X { @Pool { required = 1; } } }")
    assert r.warnings == ["line 1: '@Pool' ignored in alpha subset"]
    assert "P::X::required" not in r.elements


def test_redefinition_shorthand_warns():
    r = _parse("package P { part def X { :>> mass = 5; part after; } }")
    assert r.warnings == ["line 1: ':>>' ignored in alpha subset"]
    assert "P::X::after" in r.elements


def test_analysis_case_warns():
    r = _parse("package A { analysis motorLoss { subject = X; } }")
    assert r.warnings == ["line 1: 'analysis' ignored in alpha subset"]
    assert set(r.elements) == {"A"}


def test_plain_event_statement_warns():
    r = _parse("package P { part def X { event e; port p; } }")
    assert r.warnings == ["line 1: 'event' ignored in alpha subset"]
    assert "P::X::e" not in r.elements
    assert "P::X::p" in r.elements


def test_existing_alpha_wording_kept():
    assert _parse("package P { item def E; }").warnings == [
        "line 1: 'item' ignored in alpha subset"
    ]


def test_stray_semicolon_stays_silent():
    assert _parse("package P { part def X { }; }").warnings == []
