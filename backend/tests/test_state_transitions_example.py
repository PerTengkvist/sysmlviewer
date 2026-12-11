"""examples/diagrams/state_transitions.sysml end to end (control-nodes plan, steps 22 and 25)."""

from adapters.api.static_paths import resolve_repo_root
from helpers import open_example_copy

ROOT = resolve_repo_root()
DIAGRAMS = ROOT / "examples" / "diagrams"
P = "StateTransitions::LampModes"


def test_lamp_view_payload_has_the_machine(tmp_path):
    _, project, service = open_example_copy(DIAGRAMS, tmp_path)
    file = next(f for f in project.files if f.name == "state_transitions.sysml")
    assert file.warnings == []
    view = service.get_view(project.id, "StateTransitions::LampStateView")
    assert view["diagramMode"] == "state"
    sem = view["semantic"]
    # the initial state and its transition, the full transition and the target transition
    assert sem[f"{P}::entry"]["typeRef"] == "initial"
    assert (sem[f"{P}::entry_Off"]["sourceId"], sem[f"{P}::entry_Off"]["targetId"]) == (
        f"{P}::entry", f"{P}::Off"
    )
    turn_on = sem[f"{P}::turnOn"]
    assert (turn_on["trigger"], turn_on["guard"], turn_on["effect"]) == (
        "SwitchPressed", "powerOk", "beep"
    )
    assert (turn_on["sourceId"], turn_on["targetId"]) == (f"{P}::Off", f"{P}::On")
    timeout = sem[f"{P}::t1"]
    assert (timeout["trigger"], timeout["sourceId"], timeout["targetId"]) == (
        "Timeout", f"{P}::On", f"{P}::Off"
    )
    # the state actions are grandchildren of the exposed state def, and are sent
    actions = {
        sem[f"{P}::On::{n}"]["metadataKeywords"][0]: n for n in ("lightUp", "glow", "cool")
    }
    assert actions == {"entry": "lightUp", "do": "glow", "exit": "cool"}


def test_mbse_tutorial_state_block_parses_without_warnings():
    import re

    from adapters.parser.subset_parser import SubsetSysmlParser

    text = (ROOT / "docs" / "tutorials" / "mbse.md").read_text(encoding="utf-8")
    (block,) = [b for b in re.findall(r"```sysml\n(.*?)```", text, re.S) if "VehicleModes" in b]
    assert "first Locked then Unlocked" in block and " from " not in block
    result = SubsetSysmlParser().parse("package Dynamics {\n" + block + "\n}", "mbse")
    assert result.warnings == []
    assert result.elements["Dynamics::VehicleModes::entry_Locked"].target_id == (
        "Dynamics::VehicleModes::Locked"
    )
