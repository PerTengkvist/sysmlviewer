"""Guarded successions: decide with if/else, first ... if ... then (control-nodes plan, step 10)."""

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind


def _parse(text: str):
    return SubsetSysmlParser().parse(text, file_id="f1")


def _succs(r):
    return [e for e in r.elements.values() if e.kind == ArtifactKind.SUCCESSION]


def _edges(r):
    return {(e.source_id, e.target_id, e.guard, e.is_else) for e in _succs(r)}


def test_decide_if_else():
    r = _parse("action def A { first start; then decide d; if ok then a; else b; }")
    assert r.warnings == []
    assert _edges(r) == {
        ("A::start", "A::d", None, False),
        ("A::d", "A::a", "ok", False),
        ("A::d", "A::b", None, True),
    }
    assert r.elements["A::a"].kind == ArtifactKind.ACTION


def test_guard_expression_text():
    r = _parse("action def A { first start; then decide d;"
               " if monitor.charge >= 100 then x; if a::b != 3 and f(1, 2) <= c then y; }")
    assert r.warnings == []
    guards = {e.target_id: e.guard for e in _succs(r) if e.guard}
    assert guards == {"A::x": "monitor.charge >= 100", "A::y": "a::b != 3 and f(1, 2) <= c"}


def test_anonymous_decide():
    r = _parse("action def A { first start; then decide; if a then x; if b then y; }")
    assert r.warnings == []
    assert _edges(r) >= {("A::decide1", "A::x", "a", False), ("A::decide1", "A::y", "b", False)}
    assert r.elements["A::decide1"].type_ref == "decide"


def test_guarded_first():
    r = _parse("action def A { decide d; first d if g then a; }")
    assert r.warnings == []
    assert _edges(r) == {("A::d", "A::a", "g", False)}


def test_else_without_decide_warns():
    r = _parse("action def A {\n first start;\n then a;\n else b;\n}")
    assert r.warnings == ["line 4: 'else' without a preceding decide"]
    assert _edges(r) == {("A::start", "A::a", None, False)}
    assert "A::b" not in r.elements


def test_if_without_decide_warns():
    r = _parse("action def A { first start; then fork f; if g then a; }")
    assert r.warnings == ["line 1: 'if' without a preceding decide"]
    assert "A::a" not in r.elements


def test_if_with_body_warns():
    r = _parse("action def A {\n first start;\n then decide d;\n if g { action z; }\n"
               " else { action y; }\n then b;\n}")
    assert r.warnings == [
        "line 4: 'if' with an action body is not supported",
        "line 5: 'else' with an action body is not supported",
    ]
    assert not {"A::z", "A::y"} & set(r.elements)


def test_short_form_unchanged():
    r = _parse("action def A { first start; then if g then a else b; then c; }")
    assert r.warnings == []
    g = r.elements["A::g"]
    assert g.type_ref == "decide"
    yes, no = r.elements["A::if_g_yes"], r.elements["A::if_g_else"]
    assert (yes.guard, yes.is_else, no.guard, no.is_else) == (None, False, None, False)
    assert {(e.source_id, e.target_id) for e in _succs(r)} == {
        ("A::start", "A::g"), ("A::g", "A::a"), ("A::g", "A::b"),
        ("A::a", "A::c"), ("A::b", "A::c"),
    }


def test_short_form_with_bodies_skips_both_blocks():
    r = _parse("action def A {\n first start;\n"
               " then if g then { perform x; } else { perform y; }\n then b;\n}")
    assert r.warnings == [
        "line 3: 'then if' without a name after 'then' ignored in alpha subset"
    ]
    assert not {"A::x", "A::y"} & set(r.elements)
    assert ("A::start", "A::b") in {(e.source_id, e.target_id) for e in _succs(r)}


def test_then_action_with_type_and_body():
    r = _parse("action def Monitor; action def A { first start;"
               " then action monitor : Monitor { doc /* watches */ } then done; }")
    assert r.warnings == []
    m = r.elements["A::monitor"]
    assert m.type_ref == "Monitor" and m.documentation == "watches"
    assert r.elements["A::monitor"].parent_id == "A"
    assert ("A::monitor", "A::done") in {(e.source_id, e.target_id) for e in _succs(r)}


def test_then_action_with_body_has_own_scope():
    r = _parse("action def A { first start; then action x { action inner; } then done; }")
    assert "A::x::inner" in r.elements
    assert r.elements["A::x"].children == ["A::x::inner"]


def test_charge_battery_example():
    r = _parse("""action def ChargeBattery {
  first start;
  then merge continueCharging;
  then action addCharge { out charge; }
  then action monitor { in charge = addCharge.charge; }
  then decide;
    if monitor.charge < 100 then continueCharging;
    if monitor.charge >= 100 then done;
}""")
    assert r.warnings == [
        "line 4: 'out' ignored in alpha subset",
        "line 5: 'in' ignored in alpha subset",
    ]
    assert _edges(r) == {
        ("ChargeBattery::start", "ChargeBattery::continueCharging", None, False),
        ("ChargeBattery::continueCharging", "ChargeBattery::addCharge", None, False),
        ("ChargeBattery::addCharge", "ChargeBattery::monitor", None, False),
        ("ChargeBattery::monitor", "ChargeBattery::decide1", None, False),
        ("ChargeBattery::decide1", "ChargeBattery::continueCharging", "monitor.charge < 100",
         False),
        ("ChargeBattery::decide1", "ChargeBattery::done", "monitor.charge >= 100", False),
    }


def test_wash_flow_graph():
    r = _parse("""action def Wash {
  action spray; action sweep; action inspect; action dry;
  first start;
  then fork;
    then spray;
    then sweep;
  first spray then rinsed;
  first sweep then rinsed;
  join rinsed;
  then merge again;
  then inspect;
  then decide clean;
    if spotless then dry;
    else again;
  first dry then done;
}""")
    assert r.warnings == []
    assert _edges(r) == {
        ("Wash::start", "Wash::fork1", None, False),
        ("Wash::fork1", "Wash::spray", None, False),
        ("Wash::fork1", "Wash::sweep", None, False),
        ("Wash::spray", "Wash::rinsed", None, False),
        ("Wash::sweep", "Wash::rinsed", None, False),
        ("Wash::rinsed", "Wash::again", None, False),
        ("Wash::again", "Wash::inspect", None, False),
        ("Wash::inspect", "Wash::clean", None, False),
        ("Wash::clean", "Wash::dry", "spotless", False),
        ("Wash::clean", "Wash::again", None, True),
        ("Wash::dry", "Wash::done", None, False),
    }


def test_branch_may_perform_a_case():
    r = _parse("case def C; case def D;\nuse case def U {\n first start;\n then decide q;\n"
               "  if useC then perform C { in system = x; }\n  else perform D;\n"
               " merge rejoin;\n first C then rejoin;\n first D then rejoin;\n then done;\n}")
    assert [w for w in r.warnings if "ignored" in w] == []
    c = r.elements["U::C"]
    assert c.type_ref == "C" and c.metadata_keywords == ["perform"]
    assert _edges(r) >= {("U::q", "U::C", "useC", False), ("U::q", "U::D", None, True),
                         ("U::C", "U::rejoin", None, False), ("U::rejoin", "U::done", None, False)}
