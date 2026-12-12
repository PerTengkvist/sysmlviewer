"""The Activities and States excerpts in the cheatsheet parse clean and are verbatim from the examples."""

from __future__ import annotations

from adapters.api.static_paths import resolve_repo_root
from adapters.parser.subset_parser import SubsetSysmlParser
from test_sequence_tutorial_snippets import _in_order, _significant, fenced_blocks

REPO = resolve_repo_root()
CHEATSHEET = REPO / "docs" / "tutorials" / "cheatsheet.md"


def _excerpts() -> list[tuple[str, str]]:
    return [
        (tag, body)
        for tag, lang, body in fenced_blocks(CHEATSHEET.read_text(encoding="utf-8"))
        if lang == "sysml" and tag in {
            "source: examples/diagrams/control_nodes.sysml",
            "source: examples/diagrams/state_transitions.sysml",
        }
    ]


def test_both_excerpts_are_there():
    assert [t for t, _ in _excerpts()] == [
        "source: examples/diagrams/control_nodes.sysml",
        "source: examples/diagrams/state_transitions.sysml",
    ]


def test_excerpts_parse_without_warnings():
    for tag, body in _excerpts():
        result = SubsetSysmlParser().parse(body, "snippet.sysml")
        assert result.warnings == [], tag
        assert any(e.kind.value in ("action", "state") for e in result.elements.values()), tag


def test_excerpts_are_verbatim_from_the_example():
    for tag, body in _excerpts():
        source = (REPO / tag[len("source: "):]).read_text(encoding="utf-8")
        assert _in_order(_significant(body), _significant(source)) == [], tag
