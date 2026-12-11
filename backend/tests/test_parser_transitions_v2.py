"""`transition t first A accept T if g do e then B;` (control-nodes plan, steps 20 and 23)."""

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind


def _parse(body: str):
    return SubsetSysmlParser().parse("package P { state def S { " + body + " } }", "f1")


def _transitions(result):
    return {
        e.id: e for e in result.elements.values() if e.kind == ArtifactKind.TRANSITION
    }


def _one(body: str):
    result = _parse(body)
    (t,) = _transitions(result).values()
    return result, t


def test_full_form():
    result, t = _one(
        "state Off; state On; "
        "transition t1 first Off accept Switch if powerOk do action beep then On;"
    )
    assert result.warnings == []
    assert t.id == "P::S::t1"
    assert (t.source_id, t.target_id) == ("P::S::Off", "P::S::On")
    assert (t.trigger, t.guard, t.effect) == ("Switch", "powerOk", "beep")
    assert t.to_dict()["trigger"] == "Switch"


def test_minimal_form_is_the_same_element_as_from_to():
    new, t_new = _one("state Off; state On; transition t first Off then On;")
    old, t_old = _one("state Off; state On; transition t from Off to On;")
    assert new.warnings == []
    assert t_new.id == t_old.id == "P::S::t"
    assert t_new.to_dict() == t_old.to_dict()
    assert "trigger" not in t_new.to_dict() and "effect" not in t_new.to_dict()


def test_anonymous_numbering():
    result = _parse(
        "state Off; state On; transition first Off then On; transition first On then Off;"
    )
    assert result.warnings == []
    assert sorted(_transitions(result)) == ["P::S::t1", "P::S::t2"]


def test_trigger_forms():
    for written in [
        "s : Sig",
        "Sig via port",
        "after 5 [s]",
        "at t0",
        "when ready",
        "VehicleStartSignal",
    ]:
        _, t = _one(f"state A; state B; transition first A accept {written} then B;")
        assert t.trigger == written, written


def test_effect_forms():
    for written, expected in [
        ("do beep", "beep"),
        ("do action beep", "beep"),
        ("do send x to p", "send x to p"),
    ]:
        result, t = _one(f"state A; state B; transition first A {written} then B;")
        assert t.effect == expected, written
        assert result.warnings == []
    result, t = _one("state A; state B; transition first A do action a { } then B;")
    assert t.effect == "a"
    assert t.target_id == "P::S::B"
    assert any("body" in w and "ignored" in w for w in result.warnings), result.warnings


def test_forward_state_reference():
    result, t = _one("transition first Off then On; state Off; state On;")
    assert result.warnings == []
    assert (t.source_id, t.target_id) == ("P::S::Off", "P::S::On")
    assert result.elements["P::S::On"].kind == ArtifactKind.STATE
    assert not [
        e for e in result.elements.values() if e.kind == ArtifactKind.ACTION
    ]


def test_from_to_still_parsed_with_warning():
    result, t = _one("state Off; state On; transition go from Off to On;")
    assert (t.id, t.source_id, t.target_id) == ("P::S::go", "P::S::Off", "P::S::On")
    assert result.warnings == [
        "line 1: 'transition … from … to …' is not SysML v2; "
        "write 'transition … first … then …'"
    ]


def test_first_then_has_no_warning_and_same_ids_as_from_to():
    for form in ("first Off then On", "from Off to On"):
        result = _parse(f"state Off; state On; transition {form}; transition {form};")
        assert sorted(_transitions(result)) == ["P::S::t1", "P::S::t2"]
