"""guard, is_else, trigger and effect on SemanticElement (control-nodes plan, step 7)."""

from domain.models import ArtifactKind, SemanticElement

NEW_KEYS = {"guard", "isElse", "trigger", "effect"}


def _succ(**kw) -> SemanticElement:
    return SemanticElement(id="A::s", kind=ArtifactKind.SUCCESSION, name="s", **kw)


def test_new_fields_omitted_when_unset():
    assert not NEW_KEYS & set(_succ().to_dict())


def test_new_fields_roundtrip():
    el = SemanticElement(
        id="A::t", kind=ArtifactKind.TRANSITION, name="t", guard="a >= 1",
        is_else=True, trigger="Switch", effect="beep",
    )
    d = el.to_dict()
    assert d["guard"] == "a >= 1" and d["isElse"] is True
    assert d["trigger"] == "Switch" and d["effect"] == "beep"
    back = SemanticElement.from_dict(d)
    assert (back.guard, back.is_else, back.trigger, back.effect) == ("a >= 1", True, "Switch", "beep")


def test_legacy_state_json_loads():
    legacy = {"id": "A::s", "kind": "succession", "name": "s", "sourceId": "A::a", "targetId": "A::b"}
    el = SemanticElement.from_dict(legacy)
    assert el.guard is None and el.is_else is False
    assert el.trigger is None and el.effect is None
