"""The Activities and States excerpts in the cheatsheet parse clean and are verbatim from the examples."""

from __future__ import annotations

from adapters.api.static_paths import resolve_repo_root
from adapters.parser.subset_parser import SubsetSysmlParser
from test_sequence_tutorial_snippets import fenced_blocks

REPO = resolve_repo_root()
CHEATSHEET = REPO / "docs" / "tutorials" / "cheatsheet.md"


def _significant(text: str) -> list[str]:
    lines = [ln.strip() for ln in text.split("\n")]
    # comments and the one-line `doc` are left out of the cheatsheet excerpts
    return [ln for ln in lines if ln and not ln.startswith(("//", "doc "))]


def _contiguous(wanted: list[str], source: list[str]) -> bool:
    n = len(wanted)
    return any(source[i : i + n] == wanted for i in range(len(source) - n + 1))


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
        assert _contiguous(_significant(body), _significant(source)), tag


def test_the_check_notices_a_dropped_line():
    body = _excerpts()[0][1]
    source = (REPO / "examples" / "diagrams" / "control_nodes.sysml").read_text(encoding="utf-8")
    assert "  join rinsed;" in body
    dropped = body.replace("  join rinsed;\n", "")
    assert _contiguous(_significant(body), _significant(source))
    assert not _contiguous(_significant(dropped), _significant(source))
