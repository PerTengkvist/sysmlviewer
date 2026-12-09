import itertools

from domain import sysml_keywords as kw
from domain.control_nodes import (
    CONTROL_NODE_TYPES,
    DECISION_SYNONYMS,
    MARKERS,
    is_control_node,
    is_marker,
)
from domain.models import ArtifactKind, SemanticElement

CLASSES = {
    "supported": kw.SUPPORTED,
    "planned": kw.PLANNED,
    "unsupported": kw.UNSUPPORTED,
    "expression": kw.EXPRESSION_WORDS,
    "contextual": kw.CONTEXTUAL,
}


def test_classes_are_disjoint():
    for (a, first), (b, second) in itertools.combinations(CLASSES.items(), 2):
        assert not first & second, f"{a} and {b} share {sorted(first & second)}"


def test_every_reserved_word_is_classified():
    assert kw.RESERVED == set().union(*CLASSES.values())
    for word in kw.RESERVED:
        assert kw.classify(word) in {"supported", "unsupported", "expression"}, word


def test_known_reserved_words_are_present():
    # a sample from every part of the specification's list
    for word in ("package", "part", "fork", "join", "merge", "decide", "accept", "send",
                 "metadata", "enum", "constraint", "in", "out", "inout", "from", "to"):
        assert word in kw.RESERVED, word


def test_classify():
    assert kw.classify("part") == "supported"
    assert kw.classify("item") == "unsupported"
    assert kw.classify("accept") == "unsupported"  # no reading of it reaches the classifier
    assert kw.classify("to") == "expression"
    assert kw.classify("foo") == "name"


def test_control_node_types():
    assert CONTROL_NODE_TYPES == {"fork", "join", "merge", "decide"}
    assert DECISION_SYNONYMS == {"decide", "decision", "condition"}


def test_markers_not_keywords():
    assert MARKERS == {"start", "done"}
    assert not MARKERS & kw.RESERVED
    assert kw.classify("start") == "name"


def test_is_control_node_and_marker():
    def action(type_ref):
        return SemanticElement(id="A::x", kind=ArtifactKind.ACTION, name="x", type_ref=type_ref)

    assert is_control_node(action("fork"))
    assert is_control_node(action("decision"))
    assert not is_control_node(action("start"))
    assert not is_control_node(action(None))
    assert is_marker(action("done"))
    assert not is_marker(action("merge"))
