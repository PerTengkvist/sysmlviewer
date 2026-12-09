"""`metadata def` declares a keyword; `enum def` is an attribute definition."""

from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind


def _parse(text: str):
    return SubsetSysmlParser().parse(text, file_id="f1")


def test_metadata_def_without_body_silent():
    r = _parse("package P { metadata def Reply; part after; }")
    assert r.warnings == []
    assert set(r.elements) == {"P", "P::after"}


def test_metadata_def_body_warns():
    r = _parse("package P {\n  metadata def M { attribute a; }\n  part after;\n}")
    assert r.warnings == ["line 2: body of metadata def 'M' ignored"]
    assert set(r.elements) == {"P", "P::after"}


def test_metadata_usage_still_warns():
    r = _parse("package P { metadata Reply about X; }")
    assert r.warnings == ["line 1: 'metadata' ignored in alpha subset"]


def test_enum_def_is_attribute_def():
    r = _parse("package P { enum def FailureKind { loss; degraded; erroneous; } }")
    el = r.elements["P::FailureKind"]
    assert el.kind == ArtifactKind.ATTRIBUTE
    assert el.is_definition is True
    assert el.metadata_keywords == ["enum"]
    assert r.warnings == []
    assert set(r.elements) == {"P", "P::FailureKind"}
    assert el.children == []


def test_enum_literal_forms():
    r = _parse(
        "package P { enum def K { enum loss; degraded; doc /* kinds */ enum erroneous; } "
        "part after; }"
    )
    assert r.warnings == []
    assert "P::after" in r.elements
    assert r.elements["P::K"].documentation == "kinds"
    r = _parse("package P {\n enum def K {\n attribute x;\n loss;\n }\n part after;\n}")
    assert r.warnings == ["line 3: 'attribute' ignored in enum def 'K'"]
    assert "P::after" in r.elements
    assert "P::K::x" not in r.elements


def test_enum_usage_without_def_warns():
    r = _parse("package P { part def X { enum e; } }")
    assert r.warnings == ["line 1: 'enum' ignored in alpha subset"]


def test_enum_def_without_body():
    r = _parse("package P { enum def K; part after; }")
    assert r.warnings == []
    assert "P::K" in r.elements and "P::after" in r.elements


def test_enum_def_with_short_name():
    r = _parse("package P { enum def <'K1'> K { a; } part after; }")
    assert r.warnings == []
    assert r.elements["P::K"].short_id == "K1"
    assert "P::after" in r.elements
