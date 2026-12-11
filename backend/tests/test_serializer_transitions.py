"""State machines through the serializer (control-nodes plan, step 24)."""

from adapters.api.static_paths import resolve_repo_root
from adapters.parser.subset_parser import SubsetSysmlParser
from adapters.parser.subset_serializer import serialize_file
from domain.models import ArtifactKind

LAMP = resolve_repo_root() / "examples" / "diagrams" / "state_transitions.sysml"


def _parse(text):
    return SubsetSysmlParser().parse(text, "f1")


def _write(text):
    return serialize_file(_parse(text).elements, "f1")


def _lines(out):
    return [ln.strip() for ln in out.splitlines()]


def test_transition_written_v2():
    out = _write(
        "package P { state def S { state Off; state On; "
        "transition t1 first Off accept Switch if powerOk do action beep then On; "
        "transition t2 first On then Off; } }"
    )
    lines = _lines(out)
    assert "transition t1 first Off accept Switch if powerOk do beep then On;" in lines
    assert "transition t2 first On then Off;" in lines
    assert not [ln for ln in lines if " from " in ln]


def test_initial_written_first():
    out = _write(
        "package P { state def S { state Off; state On; transition go first Off then On; "
        "entry; then Off; } }"
    )
    lines = _lines(out)
    at = lines.index("entry;")
    assert lines[at + 1] == "then Off;"
    assert at < lines.index("state Off;")
    assert not [ln for ln in lines if "entry_Off" in ln or "initial" in ln]


def test_state_actions_written():
    out = _write(
        "package P { state def S { state On { entry action lightUp; do action glow; "
        "exit action cool; entry warmUp; } } }"
    )
    lines = _lines(out)
    at = lines.index("state On {")
    assert lines[at + 1 : at + 5] == [
        "entry action lightUp;",
        "entry warmUp;",
        "do action glow;",
        "exit action cool;",
    ]


def test_initial_with_entry_action():
    out = _write("package P { state def S { entry action init; then Off; state Off; } }")
    lines = _lines(out)
    at = lines.index("entry action init;")
    assert lines[at + 1] == "then Off;"
    assert "entry;" not in lines


def _shape(result):
    return {
        eid: (e.kind, e.parent_id, e.source_id, e.target_id, e.type_ref, e.trigger, e.guard,
              e.effect, e.metadata_keywords, sorted(e.children))
        for eid, e in result.elements.items()
    }


def test_roundtrip_lamp():
    first = _parse(LAMP.read_text(encoding="utf-8"))
    assert first.warnings == []
    out = serialize_file(first.elements, "f1")
    second = _parse(out)
    assert second.warnings == [], out
    states = {e.id for e in first.elements.values() if e.kind == ArtifactKind.STATE}
    assert "StateTransitions::LampModes::entry" in states
    got, want = _shape(second), _shape(first)
    # the documentation is written back as text, so compare the machine only
    for eid in want:
        if "LampModes" in eid:
            assert got[eid] == want[eid], (eid, out)
    assert set(got) == set(want)
