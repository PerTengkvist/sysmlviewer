"""Initial state and entry/do/exit actions in state bodies (control-nodes plan, step 22)."""

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind


def _parse(body: str, wrap: str = "state def S {{ {} }}"):
    return SubsetSysmlParser().parse("package P { " + wrap.format(body) + " }", "f1")


def _kind(result, kind):
    return [e for e in result.elements.values() if e.kind == kind]


def test_initial():
    result = _parse("entry; then Off; state Off; state On;")
    assert result.warnings == []
    entry = result.elements["P::S::entry"]
    assert (entry.kind, entry.type_ref) == (ArtifactKind.STATE, "initial")
    assert entry.parent_id == "P::S"
    t = result.elements["P::S::entry_Off"]
    assert (t.kind, t.source_id, t.target_id) == (
        ArtifactKind.TRANSITION, "P::S::entry", "P::S::Off"
    )
    assert "P::S::entry_Off" in result.elements["P::S"].children
    assert "P::S::entry" in result.elements["P::S"].children
    assert not _kind(result, ArtifactKind.ACTION)


def test_initial_with_entry_action():
    result = _parse("entry action init; then Off; state Off;")
    assert result.warnings == []
    init = result.elements["P::S::init"]
    assert (init.kind, init.metadata_keywords, init.parent_id) == (
        ArtifactKind.ACTION, ["entry"], "P::S"
    )
    assert result.elements["P::S::entry"].type_ref == "initial"
    assert result.elements["P::S::entry_Off"].target_id == "P::S::Off"


def test_state_actions():
    result = _parse("state On { entry action lightUp; do action glow; exit action cool; }")
    assert result.warnings == []
    on = result.elements["P::S::On"]
    assert on.children == ["P::S::On::lightUp", "P::S::On::glow", "P::S::On::cool"]
    got = [
        (result.elements[c].kind, result.elements[c].metadata_keywords) for c in on.children
    ]
    assert got == [(ArtifactKind.ACTION, kw) for kw in (["entry"], ["do"], ["exit"])]
    # no initial state is made by an entry action in a nested state
    assert "P::S::On::entry" not in result.elements


def test_state_action_reference():
    result = _parse("state On { entry lightUp; exit action cool : Cooling; } action def Cooling;")
    assert result.warnings == []
    ref = result.elements["P::S::On::lightUp"]
    assert (ref.type_ref, ref.metadata_keywords) == ("lightUp", ["entry"])
    assert result.elements["P::S::On::cool"].type_ref == "Cooling"


def test_entry_outside_state_warns():
    result = _parse("entry; action a;", wrap="action def A {{ {} }}")
    assert result.warnings == ["line 1: 'entry' ignored in alpha subset"]
    assert "P::A::a" in result.elements


def test_the_vehicle_states_shape():
    # the SysML v2 training example, trimmed
    result = _parse(
        """
        entry; then off;
        state off;
        accept VehicleStartSignal then starting;
        state starting;
        state on { entry performSelfTest; do providePower; exit applyParkingBrake; }
        transition off_to_starting first off accept VehicleStartSignal if ok do action beep
          then starting;
        """
    )
    assert result.warnings == []
    names = sorted(
        e.name for e in _kind(result, ArtifactKind.TRANSITION)
    )
    assert names == ["entry_off", "off_to_starting", "t1"]
    t1 = result.elements["P::S::t1"]
    assert (t1.source_id, t1.target_id, t1.trigger) == (
        "P::S::off", "P::S::starting", "VehicleStartSignal"
    )
    assert len(result.elements["P::S::on"].children) == 3


def test_exit_and_do_outside_a_state_warn():
    for word in ("exit", "do"):
        for wrap in ("action def A {{ {} }}", "part def A {{ {} }}"):
            result = _parse(f"{word} x; part p;", wrap=wrap)
            assert result.warnings == [f"line 1: '{word}' ignored in alpha subset"], (word, wrap)


def test_bare_entry_without_then_warns():
    result = _parse("entry; state Off;")
    assert result.warnings == ["line 1: 'entry' without 'then' ignored in alpha subset"]
    assert not [e for e in result.elements.values() if e.type_ref == "initial"]
