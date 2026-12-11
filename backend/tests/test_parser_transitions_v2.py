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
    for form, warned in (("first Off then On", False), ("from Off to On", True)):
        result = _parse(f"state Off; state On; transition {form}; transition {form};")
        assert sorted(_transitions(result)) == ["P::S::t1", "P::S::t2"]
        assert bool(result.warnings) == warned, result.warnings


def test_first_from_to_is_read_like_from_to():
    result = _parse(
        "state A; state B; transition t first from A to B; transition first from B to A;"
    )
    ts = _transitions(result)
    assert (ts["P::S::t"].source_id, ts["P::S::t"].target_id) == ("P::S::A", "P::S::B")
    assert (ts["P::S::t1"].source_id, ts["P::S::t1"].target_id) == ("P::S::B", "P::S::A")
    assert len(result.warnings) == 2 and all("not SysML v2" in w for w in result.warnings)


def test_clauses_out_of_order_warn_and_do_not_leak_into_other_clauses():
    for text in (
        "transition t first A if g accept T then B;",
        "transition t first A do e if g then B;",
        "transition t first A do e accept T then B;",
    ):
        result = _parse("state A; state B; " + text)
        assert result.warnings == ["line 1: transition expected 'then'"], text
        assert _transitions(result) == {}, text


def test_guard_with_a_unit_bracket_after_a_number():
    # `5 [km]`: a literal is not an indexable name, so the bracket stays apart, as in a trigger
    for lit in ("5", "1.5e3"):
        _, t = _one(f"state A; state B; transition first A if v > {lit}[km] then B;")
        assert t.guard == f"v > {lit} [km]", lit
    _, t = _one("state A; state B; transition first A if v[0] > 1 then B;")
    assert t.guard == "v[0] > 1"
