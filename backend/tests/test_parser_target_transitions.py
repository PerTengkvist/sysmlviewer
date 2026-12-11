"""Target transitions and `first A then B;` in a state body (control-nodes plan, step 21)."""

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind


def _parse(body: str):
    return SubsetSysmlParser().parse("package P { state def S { " + body + " } }", "f1")


def _transitions(result):
    return [e for e in result.elements.values() if e.kind == ArtifactKind.TRANSITION]


def _only(result):
    (t,) = _transitions(result)
    return t


def test_accept_then_after_state():
    result = _parse("state On { } accept Timeout then Off; state Off;")
    t = _only(result)
    assert result.warnings == []
    assert (t.id, t.source_id, t.target_id, t.trigger) == (
        "P::S::t1", "P::S::On", "P::S::Off", "Timeout"
    )


def test_then_after_state():
    result = _parse("state A; then B; state B;")
    t = _only(result)
    assert result.warnings == []
    assert (t.source_id, t.target_id, t.trigger, t.guard) == ("P::S::A", "P::S::B", None, None)


def test_if_then_in_state():
    result = _parse("state A; if hot then B; state B;")
    t = _only(result)
    assert result.warnings == []
    assert (t.guard, t.trigger, t.source_id, t.target_id) == ("hot", None, "P::S::A", "P::S::B")


def test_first_then_in_state():
    result = _parse("state A; state B; first A then B;")
    t = _only(result)
    assert result.warnings == []
    assert (t.source_id, t.target_id) == ("P::S::A", "P::S::B")
    assert not [
        e for e in result.elements.values()
        if e.kind in (ArtifactKind.SUCCESSION, ArtifactKind.ACTION)
    ]


def test_no_previous_state_warns():
    result = _parse("accept X then B; state B;")
    assert result.warnings == ["line 1: transition without a source state"]
    assert _transitions(result) == []


def test_do_is_state_action_without_then():
    result = _parse("state A { do action idle; } state B; state C; do action beep then B;")
    assert result.warnings == []
    (t,) = _transitions(result)
    assert (t.source_id, t.target_id, t.effect) == ("P::S::C", "P::S::B", "beep")
    idle = result.elements["P::S::A::idle"]
    assert idle.kind == ArtifactKind.ACTION and idle.metadata_keywords == ["do"]
    assert "P::S::beep" not in result.elements


def test_trigger_guard_and_effect_together():
    result = _parse(
        "state A; state B; accept Go if ok do action beep then B;"
    )
    t = _only(result)
    assert (t.trigger, t.guard, t.effect) == ("Go", "ok", "beep")


def test_source_is_the_last_declared_state_of_its_own_body():
    result = _parse("state A { state X; accept Go then Y; state Y; } state B;")
    t = _only(result)
    assert t.id == "P::S::A::t1"
    assert t.source_id == "P::S::A::X"


def test_do_action_with_a_body_is_still_a_target_transition():
    result = _parse("state A; do action a { x; } then B; state B;")
    t = _only(result)
    assert (t.source_id, t.target_id, t.effect) == ("P::S::A", "P::S::B", "a")
    assert "P::S::a" not in result.elements
    assert any("body" in w and "ignored" in w for w in result.warnings), result.warnings
