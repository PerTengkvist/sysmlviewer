"""Review fixes for control nodes: branch groups, reserved names, redeclaration, expressions."""

from adapters.parser.subset_parser import SubsetSysmlParser
from adapters.parser.subset_serializer import serialize_file
from domain.models import ArtifactKind


def _parse(text: str):
    return SubsetSysmlParser().parse(text, file_id="f1")


def _succs(r):
    return {(e.source_id, e.target_id) for e in r.elements.values()
            if e.kind == ArtifactKind.SUCCESSION}


def _edges(r):
    return {(e.source_id, e.target_id, e.guard, e.is_else) for e in r.elements.values()
            if e.kind == ArtifactKind.SUCCESSION}


# 1. then action / standalone perform end a branch group
def test_then_action_ends_the_branch_group():
    r = _parse("action def A { first start; then fork; then action a; then action b;"
               " then join j; then done; }")
    assert r.warnings == []
    assert _succs(r) == {("A::start", "A::fork1"), ("A::fork1", "A::a"), ("A::a", "A::b"),
                         ("A::b", "A::j"), ("A::j", "A::done")}


def test_standalone_perform_after_branches_is_not_linked_from_the_decide():
    r = _parse("case def C; case def D;\nuse case def U {\n first start;\n then decide d;\n"
               "  if useC then scenarioC;\n  else scenarioD;\n"
               " perform scenarioC { in system = x; } then rejoin;\n"
               " perform scenarioD { in system = x; } then rejoin;\n merge rejoin;\n then done;\n}")
    assert [w for w in r.warnings if "ignored" in w and "'in'" not in w] == []
    assert _edges(r) == {
        ("U::start", "U::d", None, False),
        ("U::d", "U::scenarioC", "useC", False),
        ("U::d", "U::scenarioD", None, True),
        ("U::scenarioC", "U::rejoin", None, False),
        ("U::scenarioD", "U::rejoin", None, False),
        ("U::rejoin", "U::done", None, False),
    }
    assert r.elements["U::scenarioC"].metadata_keywords == ["perform"]


def test_standalone_perform_chain_unchanged():
    r = _parse("action def A { first start; perform x; perform y; then done; }")
    assert _succs(r) == {("A::start", "A::x"), ("A::x", "A::y"), ("A::y", "A::done")}


# 2. control-node names are not keywords
def test_control_node_names_are_not_keywords():
    for text, via in (("merge after;", "merge"), ("fork join;", "fork"), ("then decide then;", "decide")):
        r = _parse(f"action def A {{ first start; {text} }}")
        assert any(f"'{via} " in w and "ignored in alpha subset" in w for w in r.warnings), (text, r.warnings)
        assert not [e for e in r.elements.values() if e.name in {"after", "join", "then"}]
        assert "A::decide1" not in r.elements


def test_quoted_control_node_name_is_a_name():
    r = _parse("action def A { merge 'after'; }")
    assert r.warnings == [] and r.elements["A::after"].type_ref == "merge"


# 4. join j1; action j1;
def test_action_redeclaring_a_control_node_warns():
    r = _parse("package P {\n action def A {\n join j1;\n action j1;\n }\n}")
    assert r.warnings == ["line 4: 'j1' is already declared in 'P::A'"]
    assert r.elements["P::A::j1"].type_ref == "join"


# 6. expressions
def test_guard_skips_block_comments():
    r = _parse("action def A { first start; then decide d; if g /* c */ then x; }")
    assert r.warnings == []
    assert {e.guard for e in r.elements.values() if e.guard} == {"g"}


def test_guard_keeps_then_inside_parentheses():
    r = _parse("action def A { first start; then decide d; if f(then) then x; }")
    assert {e.guard for e in r.elements.values() if e.guard} == {"f(then)"}


# 7. short form with an else body
def test_short_form_else_body_warns_once_and_is_skipped():
    r = _parse("action def A {\n first start;\n then if g then a else { perform y; }\n then b;\n}")
    assert r.warnings == ["line 3: 'then if' without a name after 'then' ignored in alpha subset"]
    assert "A::y" not in r.elements and "A::g" not in r.elements
    assert ("A::start", "A::b") in _succs(r)


# 10. anonymous numbering skips explicit ids
def test_anonymous_succession_does_not_overwrite_an_explicit_one():
    r = _parse("action def A { succession succ1 first d if g then a; first x then y; }")
    ids = {e.id: (e.source_id, e.target_id) for e in r.elements.values()
           if e.kind == ArtifactKind.SUCCESSION}
    assert ids["A::succ1"] == ("A::d", "A::a")
    assert ("A::x", "A::y") in ids.values() and len(ids) == 2


# 3 and 5. serializer
def _roundtrip(text):
    first = _parse(text)
    out = serialize_file(first.elements, "f1")
    return first, _parse(out), out


def test_named_guarded_succession_from_a_decide_keeps_its_name():
    first, second, out = _roundtrip(
        "package P { action def A { decide d; action a; action b;"
        " succession toA first d if ok then a; succession toB first d else then b; } }")
    assert second.warnings == [], out
    assert _edges(second) == _edges(first) == {("P::A::d", "P::A::a", "ok", False),
                                               ("P::A::d", "P::A::b", None, True)}
    assert {"P::A::toA", "P::A::toB"} <= set(second.elements), out


def test_decide_with_children_is_not_grouped():
    first = _parse("package P { action def A { first start; then decide d; if g then a; else b;"
                   " } }")
    first.elements["P::A::d"].children.append("P::A::inner")
    from domain.models import SemanticElement
    first.elements["P::A::inner"] = SemanticElement(
        id="P::A::inner", kind=ArtifactKind.ACTION, name="inner", parent_id="P::A::d",
        file_id="f1")
    out = serialize_file(first.elements, "f1")
    second = _parse(out)
    assert {(s, t, g, e) for s, t, g, e in _edges(second) if g or e} == {
        ("P::A::d", "P::A::a", "g", False), ("P::A::d", "P::A::b", None, True)}, out


# re-review notes
def test_standalone_perform_of_an_existing_step_links_as_on_main():
    r = _parse("action def A { first start; perform a; perform b; perform a; then done; }")
    assert _succs(r) >= {("A::start", "A::a"), ("A::a", "A::b"), ("A::b", "A::a"),
                         ("A::a", "A::done")}
    r = _parse("action def A { action x; first start; then y; perform x; }")
    assert ("A::y", "A::x") in _succs(r)


def test_succession_else_needs_a_decide():
    r = _parse("action def A { action a; succession s first a else then b; }")
    assert r.warnings == ["line 1: 'else' without a preceding decide"]
    assert "A::s" not in r.elements


def test_guard_spacing_after_word_operators():
    r = _parse("action def A { first start; then decide d; if (a and (b or c)) then x; }")
    assert {e.guard for e in r.elements.values() if e.guard} == {"(a and (b or c))"}


def test_serializer_writes_else_last():
    first = _parse("package P { action def A { first start; then decide d; if g then a;"
                   " if h then b; else c; } }")
    d_succs = [e for e in first.elements.values() if e.kind == ArtifactKind.SUCCESSION
               and e.is_else]
    kids = first.elements["P::A"].children
    kids.remove(d_succs[0].id)
    kids.insert(0, d_succs[0].id)  # the else edge first in children
    out = serialize_file(first.elements, "f1")
    lines = [ln.strip() for ln in out.splitlines()]
    at = lines.index("decide d;")
    assert lines[at + 1:at + 4] == ["if g then a;", "if h then b;", "else c;"]


def test_explicit_succession_after_an_anonymous_one_keeps_both():
    r = _parse("action def A { first x then y; succession succ1 first a then b; }")
    ids = {e.id: (e.source_id, e.target_id) for e in r.elements.values()
           if e.kind == ArtifactKind.SUCCESSION}
    assert ids["A::succ1"] == ("A::a", "A::b")
    assert ("A::x", "A::y") in ids.values() and len(ids) == 2
