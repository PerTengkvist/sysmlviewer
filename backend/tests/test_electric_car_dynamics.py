"""Dynamics rules for the electric car: one sequence (an occurrence def) per use
case, lifelines are typed instances of the logical parts, every driver action is
acknowledged, modes come from a state machine."""

import re
from pathlib import Path

from adapters.api.static_paths import resolve_repo_root
from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind, SysmlFile
from domain.occurrence import sequence_lifelines
from helpers import open_example_copy

ROOT = resolve_repo_root() / "examples" / "electric_car"
CAR = "LogicalArchitecture::Car"
ACTORS = {"Driver", "Passenger", "Charger"}
MODES = "Dynamics::VehicleModes"
EXTRA_SEQUENCES = {"UnlockDeniedSequence", "EndChargeSequence"}


def _load():
    files = []
    for path in sorted(ROOT.rglob("*.sysml")):
        rel = path.relative_to(ROOT).as_posix()
        files.append(
            SysmlFile(id=rel, name=path.name, content=path.read_text(encoding="utf-8"), path=rel)
        )
    return SubsetSysmlParser().parse_project(files).elements


def _interactions(elements):
    """The sequences: one occurrence def per use case."""
    return {
        e.name: e
        for e in elements.values()
        if e.kind == ArtifactKind.OCCURRENCE and e.parent_id == "Dynamics"
    }


def _messages(elements, interaction):
    """Messages in declaration order (ids are names, so no sort by number)."""
    return [
        elements[c] for c in interaction.children if elements[c].kind == ArtifactKind.MESSAGE
    ]


def _lifelines(elements, interaction):
    """The lifelines: the parts the messages use as ends, in first-appearance order."""
    return {pid: elements[pid] for pid in sequence_lifelines(elements, interaction.id)}


def test_every_use_case_has_sequence_and_view():
    elements = _load()
    interactions = _interactions(elements)
    use_cases = [e for e in elements.values() if e.kind == ArtifactKind.USE_CASE]
    assert use_cases
    for uc in use_cases:
        assert f"{uc.name}Sequence" in interactions, uc.name
        assert f"Dynamics::{uc.name}SequenceView" in elements, uc.name
    expected = {f"{uc.name}Sequence" for uc in use_cases} | EXTRA_SEQUENCES
    assert set(interactions) == expected


def test_sequences_are_chains():
    elements = _load()
    short = {
        name: len(_messages(elements, it))
        for name, it in _interactions(elements).items()
        if len(_messages(elements, it)) < 5
    }
    assert short == {}


def test_lifelines_are_logical_parts_or_actors():
    elements = _load()
    car_parts = {
        e.name: e
        for e in elements.values()
        if e.kind == ArtifactKind.PART and e.parent_id == CAR
    }
    bad = []
    for it in _interactions(elements).values():
        for ll in _lifelines(elements, it).values():
            if ll.name in ACTORS:
                if ll.type_target_id != f"Dynamics::{ll.name}":
                    bad.append((it.name, ll.name))
            elif ll.name not in car_parts:
                bad.append((it.name, ll.name))
            elif ll.type_target_id != car_parts[ll.name].type_target_id:
                # keyFob in a sequence has the same type as Car::keyFob
                bad.append((it.name, ll.name))
    assert bad == []


def test_messages_resolve_within_interaction():
    elements = _load()
    for it in _interactions(elements).values():
        lifelines = _lifelines(elements, it)
        for msg in _messages(elements, it):
            assert msg.source_id in lifelines, (it.name, msg.name, msg.source_id)
            assert msg.target_id in lifelines, (it.name, msg.name, msg.target_id)
            assert msg.source_id != msg.target_id, (it.name, msg.name)


def test_driver_actions_are_acknowledged():
    elements = _load()
    for it in _interactions(elements).values():
        lifelines = _lifelines(elements, it)
        msgs = _messages(elements, it)
        first, last = msgs[0], msgs[-1]
        initiator = lifelines[first.source_id].name
        if initiator not in ACTORS:
            continue
        assert lifelines[last.target_id].name == initiator, (it.name, last.name)
        assert "reply" in [k.lower() for k in last.metadata_keywords or []], (it.name, last.name)


def test_interaction_docs_state_pre_and_post_conditions():
    elements = _load()
    states = {
        e.name
        for e in elements.values()
        if e.kind == ArtifactKind.STATE and e.parent_id == MODES and e.type_ref != "initial"
    }
    assert states == {"Locked", "Unlocked", "Ready", "Driving", "Parked", "Charging"}
    pattern = re.compile(r"Precondition (\w+)\. Postcondition (\w+)\.")
    for it in _interactions(elements).values():
        m = pattern.search(it.documentation or "")
        assert m, (it.name, it.documentation)
        assert m.group(1) in states, (it.name, m.group(1))
        assert m.group(2) in states, (it.name, m.group(2))


def test_vehicle_modes_transitions_map_to_sequences():
    elements = _load()
    interactions = _interactions(elements)
    transitions = [
        e
        for e in elements.values()
        if e.kind == ArtifactKind.TRANSITION
        and e.parent_id == MODES
        and elements[e.source_id].type_ref != "initial"  # the one from the initial state
    ]
    assert len(transitions) >= 8
    for t in transitions:
        seq = t.name[0].upper() + t.name[1:] + "Sequence"
        assert seq in interactions, t.name
        assert t.source_id in elements and t.target_id in elements, t.name
        doc = interactions[seq].documentation or ""
        pre, post = elements[t.source_id].name, elements[t.target_id].name
        assert f"Precondition {pre}. Postcondition {post}." in doc, (t.name, doc)


def test_vehicle_modes_initial_is_locked():
    elements = _load()
    entry = elements[f"{MODES}::entry"]
    assert (entry.kind, entry.type_ref) == (ArtifactKind.STATE, "initial")
    start = elements[f"{MODES}::entry_Locked"]
    assert (start.kind, start.source_id, start.target_id) == (
        ArtifactKind.TRANSITION, entry.id, f"{MODES}::Locked"
    )
    assert (start.trigger, start.guard, start.effect) == (None, None, None)


# The ids and ends of VehicleModes on main, before the transitions were written
# `first A then B;` and the initial state was added: saved geometry keys on them.
MODES_ON_MAIN = {
    "Locked": None, "Unlocked": None, "Ready": None, "Driving": None, "Parked": None,
    "Charging": None,
    "unlock": ("Locked", "Unlocked"),
    "lock": ("Unlocked", "Locked"),
    "startVehicle": ("Unlocked", "Ready"),
    "changeGear": ("Ready", "Driving"),
    "park": ("Driving", "Parked"),
    "stopVehicle": ("Parked", "Unlocked"),
    "charge": ("Unlocked", "Charging"),
    "endCharge": ("Charging", "Unlocked"),
}


def test_ids_unchanged():
    elements = _load()
    for name, ends in MODES_ON_MAIN.items():
        el = elements[f"{MODES}::{name}"]
        if ends:
            assert el.kind == ArtifactKind.TRANSITION, name
            assert (el.source_id, el.target_id) == tuple(f"{MODES}::{n}" for n in ends), name
        else:
            assert el.kind == ArtifactKind.STATE, name
    added = {
        e.id for e in elements.values() if e.parent_id == MODES
    } - {f"{MODES}::{n}" for n in MODES_ON_MAIN}
    assert added == {f"{MODES}::entry", f"{MODES}::entry_Locked"}


def test_state_view_renders(tmp_path):
    repo, project, service = open_example_copy(ROOT, tmp_path)
    view = service.get_view(project.id, "Dynamics::VehicleModesView")
    assert view["diagramMode"] == "state"
    # The state def itself is also kind "state"; count only the modes inside it.
    assert (
        sum(
            1
            for e in view["semantic"].values()
            if e["kind"] == "state" and e["parentId"] == MODES and e.get("typeRef") != "initial"
        )
        == 6
    )
    assert sum(1 for e in view["semantic"].values() if e["kind"] == "transition") >= 8

    brake = service.get_view(project.id, "Dynamics::BrakeSequenceView")
    assert brake["diagramMode"] == "sequence"
    replies = [
        e
        for e in brake["semantic"].values()
        if e["kind"] == "message"
        and "reply" in [k.lower() for k in e.get("metadataKeywords") or []]
    ]
    assert replies


def _names_by_role(elements, it):
    lifelines = _lifelines(elements, it)
    return [
        (m.name, lifelines[m.source_id].name, lifelines[m.target_id].name)
        for m in _messages(elements, it)
    ]


def test_physics_guards():
    elements = _load()
    interactions = _interactions(elements)
    accelerate = _names_by_role(elements, interactions["AccelerateSequence"])
    assert not any(src == "battery" and tgt == "engine" for _, src, tgt in accelerate)
    assert any(tgt == "engine" and src == "driveController" for _, src, tgt in accelerate)

    brake = _names_by_role(elements, interactions["BrakeSequence"])
    assert any(tgt == "frictionBrakes" for _, _, tgt in brake)
    assert any(tgt == "lamps" for _, _, tgt in brake)
    assert any(tgt == "engine" for _, _, tgt in brake)

    brake_names = {n for n, _, _ in brake}
    emergency_names = {n for n, _, _ in _names_by_role(elements, interactions["EmergencyStopSequence"])}
    assert brake_names <= emergency_names
    assert emergency_names - brake_names


def test_documentation_files_for_dynamics():
    elements = _load()
    missing = []
    for el in elements.values():
        if el.kind not in {ArtifactKind.INTERACTION, ArtifactKind.VIEW} or el.parent_id != "Dynamics":
            continue
        path = ROOT / "dynamics" / "docs" / f"Dynamics.{el.name}.md"
        if not path.is_file():
            missing.append(path.name)
    assert missing == []
