"""The electric-car example replaces the data-center model and stays consistent."""

from pathlib import Path

from adapters.api.static_paths import resolve_repo_root
from adapters.parser.subset_parser import SubsetSysmlParser
from domain.models import ArtifactKind, SysmlFile
from domain.occurrence import in_occurrence
from domain.realization import derive_realization
from helpers import open_example_copy

ROOT = resolve_repo_root() / "examples" / "electric_car"



def _load():
    files = []
    for path in sorted(ROOT.rglob("*.sysml")):
        rel = path.relative_to(ROOT).as_posix()
        files.append(
            SysmlFile(
                id=rel,
                name=path.name,
                content=path.read_text(encoding="utf-8"),
                path=rel,
            )
        )
    return SubsetSysmlParser().parse_project(files)


def test_electric_car_parses_without_warnings():
    result = _load()
    assert result.warnings == []
    names = {
        e.name
        for e in result.elements.values()
        if e.kind == ArtifactKind.PACKAGE and e.parent_id is None
    }
    assert names == {
        "Requirements",
        "Functions",
        "FunctionTraceability",
        "UseCases",
        "LogicalArchitecture",
        "Dynamics",
        "PhysicalArchitecture",
        "FailureModel",
    }
    # «implements» points straight at the logical parts; no copies of them.
    assert "PhysicalArchitecture::LogicalCounterparts" not in result.elements


def test_physical_parts_implement_logical_parts():
    elements = _load().elements
    root_id = "PhysicalArchitecture::VehiclePhysical"
    sources = {
        e.source_id
        for e in elements.values()
        if e.kind == ArtifactKind.DEPENDENCY
        and "implements" in (e.metadata_keywords or [])
        and e.source_id in elements
        and e.target_id in elements
    }

    def check(part_id: str) -> None:
        part = elements[part_id]
        assert part_id in sources, part_id
        for child_id in part.children:
            child = elements.get(child_id)
            if child and child.kind == ArtifactKind.PART:
                check(child_id)

    check(root_id)


def _assert_provider_and_consumer(package_id: str) -> None:
    elements = _load().elements
    interfaces = [
        e
        for e in elements.values()
        if e.kind == ArtifactKind.INTERFACE and e.parent_id == package_id
    ]
    assert interfaces
    ports = [
        e
        for e in elements.values()
        if e.kind == ArtifactKind.PORT and e.id.startswith(f"{package_id}::")
    ]
    for iface in interfaces:
        typed = [p for p in ports if p.type_ref == iface.name]
        assert any(p.name.endswith("Out") for p in typed), iface.name
        assert any(p.name.endswith("In") for p in typed), iface.name
        wired = [
            c
            for c in elements.values()
            if c.kind == ArtifactKind.CONNECTION
            and c.source_id
            and c.target_id
            and elements.get(c.source_id)
            and elements.get(c.target_id)
            and elements[c.source_id].type_ref == iface.name
            and elements[c.target_id].type_ref == iface.name
        ]
        assert wired, iface.name
        # Peer (non-nested) connections keep Out→In. Parent↔child proxy
        # ports use bind (not connection).
        def _owner(port_id: str) -> str | None:
            return elements[port_id].parent_id

        def _nested(a: str | None, b: str | None) -> bool:
            if not a or not b:
                return False
            return a.startswith(b + "::") or b.startswith(a + "::")

        peer = [
            c
            for c in wired
            if not _nested(_owner(c.source_id), _owner(c.target_id))
        ]
        assert peer, iface.name
        assert all(elements[c.source_id].name.endswith("Out") for c in peer)
        assert all(elements[c.target_id].name.endswith("In") for c in peer)


def test_logical_and_physical_interfaces_have_both_sides():
    _assert_provider_and_consumer("LogicalArchitecture")
    _assert_provider_and_consumer("PhysicalArchitecture")


def test_physical_ecu_proxy_ports_and_connection_owners():
    """Cross-boundary signals go via ECU proxy ports, not nested SW ports."""
    elements = _load().elements
    vp = "PhysicalArchitecture::VehiclePhysical"
    ecu_ports = {
        "vehicleEcu": {"credentialIn", "startIn", "driveEnableOut", "feedbackOut"},
        "driveEcu": {
            "driveEnableIn",
            "torqueIn",
            "brakeIn",
            "gearIn",
            "directionIn",
            "torqueCommandOut",
            "brakeCommandOut",
            "gearCommandOut",
            "directionCommandOut",
        },
        "bodyEcu": {"lockOut", "doorOut", "windowOut", "lampOut", "wipeOut"},
        "engineEcu": {"gearCommandIn", "torqueCommandIn"},
        "batteryEcu": {"energyOut", "chargeIn"},
    }
    for ecu, names in ecu_ports.items():
        parent = f"{vp}::{ecu}"
        found = {
            e.name
            for e in elements.values()
            if e.kind == ArtifactKind.PORT and e.parent_id == parent
        }
        assert names <= found, (ecu, found)

    direct_children = {
        e.id
        for e in elements.values()
        if e.kind == ArtifactKind.PART and e.parent_id == vp
    }
    conns = [
        e
        for e in elements.values()
        if e.kind == ArtifactKind.CONNECTION and e.id.startswith(f"{vp}::")
    ]
    binds = [
        e
        for e in elements.values()
        if e.kind == ArtifactKind.BINDING and e.id.startswith(f"{vp}::")
    ]
    # 24 external peer links + 22 internal ECU↔SW bindings
    assert len(conns) == 24
    assert len(binds) == 22

    for c in conns:
        sp = elements[c.source_id]
        tp = elements[c.target_id]
        src_owner = sp.parent_id
        tgt_owner = tp.parent_id
        assert src_owner and tgt_owner
        # External peers: both ends owned by VehiclePhysical direct children
        assert src_owner in direct_children, (c.name, src_owner)
        assert tgt_owner in direct_children, (c.name, tgt_owner)

    for b in binds:
        sp = elements[b.source_id]
        tp = elements[b.target_id]
        src_owner = sp.parent_id
        tgt_owner = tp.parent_id
        assert src_owner and tgt_owner
        # Internal: ECU proxy port ↔ nested SW port
        same_ecu = src_owner == tgt_owner or src_owner.startswith(
            tgt_owner + "::"
        ) or tgt_owner.startswith(src_owner + "::")
        assert same_ecu, (b.name, src_owner, tgt_owner)


def test_user_stories_are_typed():
    elements = _load().elements
    stories = [
        e
        for e in elements.values()
        if e.kind == ArtifactKind.REQUIREMENT and e.short_id and e.short_id.startswith("US-")
    ]
    assert len(stories) == 9
    for story in stories:
        type_attr = next(
            elements[cid]
            for cid in story.children
            if elements[cid].kind == ArtifactKind.ATTRIBUTE and elements[cid].name == "Type"
        )
        assert type_attr.default_value == '"UserStory"'



def _implements(elements, source, target):
    return any(
        e.kind == ArtifactKind.DEPENDENCY
        and "implements" in (e.metadata_keywords or [])
        and e.source_id == source
        and e.target_id == target
        for e in elements.values()
    )


def test_battery_pool_declared():
    elements = _load().elements
    pa = "PhysicalArchitecture::VehiclePhysical"
    modules = elements[f"{pa}::batteryPack::modules"]
    assert modules.metadata_keywords == ["Pool"]
    assert modules.multiplicity == "8"
    assert modules.type_target_id == "PhysicalArchitecture::BatteryModule"
    assert elements[f"{pa}::batteryPack::modules::capacityKWh"].default_value == "7.5"
    assert elements[f"{pa}::batteryPack::required"].default_value == "45"
    assert _implements(
        elements, f"{pa}::batteryPack::modules", "LogicalArchitecture::Car::battery"
    )


def test_brake_circuits_redundant_declared():
    elements = _load().elements
    pa = "PhysicalArchitecture::VehiclePhysical"
    circuits = elements[f"{pa}::brakeCircuits"]
    assert circuits.metadata_keywords == ["Redundant"]
    assert circuits.multiplicity == "2"
    assert elements[f"{pa}::brakeCircuitsRequired"].default_value == "1"
    assert _implements(
        elements, f"{pa}::brakeCircuits", "LogicalArchitecture::Car::frictionBrakes"
    )


def test_documentation_files_match_artifacts():
    elements = _load().elements
    documented = {
        ArtifactKind.PACKAGE,
        ArtifactKind.PART,
        ArtifactKind.VIEW,
        ArtifactKind.REQUIREMENT,
        ArtifactKind.USE_CASE,
        ArtifactKind.ACTOR,
        ArtifactKind.INTERACTION,
        ArtifactKind.OCCURRENCE,
    }
    missing = []
    for el in elements.values():
        if el.kind not in documented or not el.file_id or "/" not in el.file_id:
            continue
        if in_occurrence(elements, el.id):
            continue  # a lifeline of a sequence is an instance, not a documented element
        folder = el.file_id.rsplit("/", 1)[0]
        # Docs are named <Package>[.<SubPackage>…].<name>.md (package chain only).
        packages = []
        cur = elements.get(el.parent_id) if el.parent_id else None
        while cur is not None:
            if cur.kind == ArtifactKind.PACKAGE:
                packages.insert(0, cur.name)
            cur = elements.get(cur.parent_id) if cur.parent_id else None
        path = ROOT / folder / "docs" / (".".join([*packages, el.name]) + ".md")
        if not path.is_file():
            missing.append(str(path.relative_to(ROOT)))
    assert missing == []


def test_shipped_views_render_requested_diagrams(tmp_path):
    repo, project, service = open_example_copy(ROOT, tmp_path)
    assert project is not None
    assert project.name == "Electric Car"

    functions = service.get_view(project.id, "Functions::FunctionsView")
    assert functions["diagramMode"] == "structure"
    assert sum(1 for e in functions["semantic"].values() if e["kind"] == "dependency") == 12

    use_cases = service.get_view(project.id, "UseCases::VehicleUseCaseView")
    assert use_cases["diagramMode"] == "useCase"

    table = service.get_view(project.id, "Requirements::RequirementsTableView")
    assert table["diagramMode"] == "requirementTable"

    physical = service.get_view(project.id, "PhysicalArchitecture::PhysicalView")
    assert physical["diagramMode"] == "whitebox"
    assert physical["hierarchicalLevels"] == 3
    assert any(e["name"] == "entertainmentSw" for e in physical["semantic"].values())
    # implements is filtered out of the whitebox, and no logical part shows.
    assert not any(
        e["kind"] == "dependency" and "implements" in (e.get("metadataKeywords") or [])
        for e in physical["semantic"].values()
    )
    assert not any(
        e["id"].startswith("LogicalArchitecture::") for e in physical["semantic"].values()
    )

    physical_deps = service.get_view(
        project.id,
        "PhysicalArchitecture::PhysicalDependenciesView",
        hierarchical_levels=3,
    )
    assert physical_deps["diagramMode"] == "whitebox"
    assert (
        sum(
            1
            for e in physical_deps["semantic"].values()
            if e["kind"] == "dependency"
            and "implements" in (e.get("metadataKeywords") or [])
        )
        == 42
    )
    # The logical ends of «implements» show as plain nodes, not the logical
    # architecture with its ports and connections.
    logical_ends = {
        e["id"]
        for e in physical_deps["semantic"].values()
        if e["id"].startswith("LogicalArchitecture::")
    }
    assert "LogicalArchitecture::Car" in logical_ends
    assert len(logical_ends) == 28  # Car and its 27 parts
    assert all(
        physical_deps["semantic"][i]["kind"] == "part" for i in logical_ends
    )

    unlock = service.get_view(project.id, "Dynamics::UnlockSequenceView")
    assert unlock["diagramMode"] == "sequence"
    unlock_msgs = [
        e for e in unlock["semantic"].values() if e["kind"] == "message"
    ]
    assert len(unlock_msgs) == 8
    assert any(e["name"] == "credential" for e in unlock_msgs)

    logical = service.get_view(
        project.id, "LogicalArchitecture::CarLogicalView", hierarchical_levels=3
    )
    assert logical["diagramMode"] == "whitebox"
    assert sum(1 for e in logical["semantic"].values() if e["kind"] == "dependency") == 0
    assert sum(1 for e in logical["semantic"].values() if e["kind"] == "connection") == 24

    logical_deps = service.get_view(
        project.id,
        "LogicalArchitecture::CarLogicalDependenciesView",
        hierarchical_levels=3,
    )
    assert logical_deps["diagramMode"] == "whitebox"
    assert (
        sum(1 for e in logical_deps["semantic"].values() if e["kind"] == "connection")
        == 0
    )
    assert (
        sum(1 for e in logical_deps["semantic"].values() if e["kind"] == "dependency")
        == 39
    )


# --- Logical architecture: controllers, routing and traceability -------------

CAR = "LogicalArchitecture::Car"
CONTROLLERS = {"vehicleController", "driveController", "bodyController"}
NEW_LOGICAL_PARTS = CONTROLLERS | {
    "startButton",
    "keyFob",
    "doors",
    "windowLifts",
    "frictionBrakes",
    "instrumentCluster",
}


def _parts_under(elements, root_id):
    return {
        e.name: e
        for e in elements.values()
        if e.kind == ArtifactKind.PART and e.parent_id == root_id
    }


def test_logical_controllers_exist():
    parts = _parts_under(_load().elements, CAR)
    assert NEW_LOGICAL_PARTS <= set(parts), sorted(NEW_LOGICAL_PARTS - set(parts))


def test_driver_controls_route_through_drive_controller():
    elements = _load().elements
    driver_controls = {"acceleratorPedal", "brakePedal", "gearStick", "steeringWheel"}
    actuators = {"engine", "wheels", "frictionBrakes"}
    for c in elements.values():
        if c.kind != ArtifactKind.CONNECTION or not c.id.startswith(CAR + "::"):
            continue
        src_owner = elements[elements[c.source_id].parent_id].name
        tgt_owner = elements[elements[c.target_id].parent_id].name
        if src_owner in driver_controls:
            assert tgt_owner == "driveController", (c.name, src_owner, tgt_owner)
        if tgt_owner in actuators and src_owner != "battery":
            assert src_owner == "driveController", (c.name, src_owner, tgt_owner)


def test_every_satisfy_source_exists():
    elements = _load().elements
    satisfies = [e for e in elements.values() if e.kind == ArtifactKind.SATISFY]
    assert satisfies
    missing = [s.source_id for s in satisfies if s.source_id not in elements]
    assert missing == []
    assert all(s.target_id in elements for s in satisfies)


def test_every_logical_part_is_implemented():
    """Converse of test_physical_parts_implement_logical_parts."""
    elements = _load().elements
    implemented = {
        e.target_id
        for e in elements.values()
        if e.kind == ArtifactKind.DEPENDENCY
        and "implements" in (e.metadata_keywords or [])
    }
    not_implemented = sorted(
        name
        for name, part in _parts_under(elements, CAR).items()
        if part.id not in implemented
    )
    assert not_implemented == []


# --- Use cases: Driving / Managing split and user-story refinement ----------

DRIVING_USE_CASES = {
    "StartVehicle",
    "StopVehicle",
    "ChangeGear",
    "Accelerate",
    "Brake",
    "EmergencyStop",
    "TurnLeft",
    "TurnRight",
    "CleanWindshield",
    "ToggleHeadlights",
    "Park",
    "Drive",
}
MANAGING_USE_CASES = {
    "Unlock",
    "Lock",
    "OpenDoor",
    "CloseDoor",
    "OpenWindow",
    "CloseWindow",
    "AdjustClimate",
    "PlayMedia",
    "Charge",
}
COMPOSITE_USE_CASES = {"Drive", "Park"}


def _use_cases(elements):
    return [e for e in elements.values() if e.kind == ArtifactKind.USE_CASE]


def test_use_cases_split_into_driving_and_managing():
    elements = _load().elements
    assert "UseCases::Driving" in elements
    assert "UseCases::Managing" in elements
    by_parent: dict[str, set[str]] = {}
    for uc in _use_cases(elements):
        by_parent.setdefault(uc.parent_id, set()).add(uc.name)
    assert by_parent == {
        "UseCases::Driving": DRIVING_USE_CASES,
        "UseCases::Managing": MANAGING_USE_CASES,
    }


def test_composites_include_their_steps():
    elements = _load().elements
    includes = {
        (elements[e.source_id].name, elements[e.target_id].name)
        for e in elements.values()
        if e.kind == ArtifactKind.INCLUDE and e.source_id in elements and e.target_id in elements
    }
    assert ("Drive", "StartVehicle") in includes
    assert ("Park", "StopVehicle") in includes
    assert ("Park", "Lock") in includes


def test_every_use_case_has_an_objective():
    elements = _load().elements
    objectives = {
        e.source_id
        for e in elements.values()
        if e.kind == ArtifactKind.DEPENDENCY
        and "objective" in (e.metadata_keywords or [])
        and e.target_id in elements
        and elements[e.target_id].kind == ArtifactKind.REQUIREMENT
    }
    missing = sorted(uc.name for uc in _use_cases(elements) if uc.id not in objectives)
    assert missing == []


def _objectives(elements) -> dict[str, set[str]]:
    """Use case name → names of the requirements it pursues with `objective`."""
    out: dict[str, set[str]] = {}
    for e in elements.values():
        if (
            e.kind == ArtifactKind.DEPENDENCY
            and "objective" in (e.metadata_keywords or [])
            and e.source_id in elements
            and e.target_id in elements
        ):
            out.setdefault(elements[e.source_id].name, set()).add(elements[e.target_id].name)
    return out


def test_functional_requirements_are_use_case_objectives():
    """Immobilizer and TopSpeed are pursued by the use cases that exercise them."""
    objectives = _objectives(_load().elements)
    assert objectives["StartVehicle"] == {"PowerModes", "Immobilizer"}
    assert objectives["Accelerate"] == {"Acceleration", "TopSpeed"}


def test_every_use_case_refines_a_user_story():
    elements = _load().elements
    refines = [
        e
        for e in elements.values()
        if e.kind == ArtifactKind.DEPENDENCY
        and "refine" in (e.metadata_keywords or [])
        and e.source_id in elements
        and elements[e.source_id].kind == ArtifactKind.USE_CASE
    ]
    stories = {
        e.id
        for e in elements.values()
        if e.kind == ArtifactKind.REQUIREMENT and (e.short_id or "").startswith("US-")
    }
    for r in refines:
        assert r.target_id in stories, (elements[r.source_id].name, r.target_id)
    refining = {r.source_id for r in refines}
    unrefined = sorted(
        uc.name for uc in _use_cases(elements) if uc.id not in refining
    )
    assert unrefined == []
    refined_stories = {r.target_id for r in refines}
    assert sorted(stories - refined_stories) == []


def test_use_case_view_exposes_both_packages(tmp_path):
    repo, project, service = open_example_copy(ROOT, tmp_path)
    view = service.get_view(project.id, "UseCases::VehicleUseCaseView")
    assert view["diagramMode"] == "useCase"
    shown = {e["name"] for e in view["semantic"].values() if e["kind"] == "useCase"}
    assert shown == DRIVING_USE_CASES | MANAGING_USE_CASES


# --- Use cases: an activity flow on the system boundary ----------------------

# Use cases whose flow has an alternative path (`then if g then a else b;`).
USE_CASES_WITH_ALTERNATIVES = {
    "StartVehicle",
    "StopVehicle",
    "ChangeGear",
    "Accelerate",
    "CleanWindshield",
    "ToggleHeadlights",
    "Drive",
    "Unlock",
    "Lock",
    "OpenDoor",
    "CloseDoor",
    "CloseWindow",
    "PlayMedia",
    "Charge",
}


def _use_case_flow(elements, uc_id):
    """Actions and successions a use case owns: its activity flow."""
    kids = [elements[c] for c in elements[uc_id].children if c in elements]
    actions = [c for c in kids if c.kind == ArtifactKind.ACTION]
    successions = [c for c in kids if c.kind == ArtifactKind.SUCCESSION]
    return actions, successions


def _reachable(outs: dict[str, set[str]], start: str) -> set[str]:
    reached = {start}
    todo = [start]
    while todo:
        for nxt in outs.get(todo.pop(), ()):
            if nxt not in reached:
                reached.add(nxt)
                todo.append(nxt)
    return reached


def _outs(successions) -> dict[str, set[str]]:
    outs: dict[str, set[str]] = {}
    for s in successions:
        outs.setdefault(s.source_id, set()).add(s.target_id)
    return outs


def _is_decision(action) -> bool:
    return (action.type_ref or "").lower() in DECISION_TYPES


def test_every_use_case_has_a_flow_from_start_to_done():
    """One start, one done, every succession inside the flow, every step on the chain."""
    elements = _load().elements
    problems = []
    for uc in sorted(_use_cases(elements), key=lambda u: u.name):
        actions, successions = _use_case_flow(elements, uc.id)
        ids = {a.id for a in actions}
        starts = [a.id for a in actions if (a.type_ref or "").lower() == "start"]
        dones = [a.id for a in actions if (a.type_ref or "").lower() == "done"]
        if len(starts) != 1 or len(dones) != 1:
            problems.append((uc.name, "start/done", len(starts), len(dones)))
            continue
        loose = sorted(
            s.name for s in successions if s.source_id not in ids or s.target_id not in ids
        )
        if loose:
            problems.append((uc.name, "succession outside the flow", loose))
        reached = _reachable(_outs(successions), starts[0])
        if dones[0] not in reached:
            problems.append((uc.name, "done not reached"))
        unreached = sorted(a.name for a in actions if a.id not in reached)
        if unreached:
            problems.append((uc.name, "not on the chain", unreached))
        steps = [a for a in actions if not _is_pseudo(a)]
        if len(steps) < 2:
            problems.append((uc.name, "fewer than two steps", [a.name for a in steps]))
    assert problems == []


def test_every_use_case_step_has_a_doc():
    """A step says what the actor does or how the car answers; a performed
    use case is described by its own doc."""
    elements = _load().elements
    missing = []
    for uc in _use_cases(elements):
        actions, _ = _use_case_flow(elements, uc.id)
        for a in actions:
            if _is_pseudo(a):
                continue
            if "perform" in (a.metadata_keywords or []):
                target = elements.get(a.perform_target_id or "")
                if target is None or target.kind != ArtifactKind.USE_CASE:
                    missing.append((uc.name, a.name, "perform does not name a use case"))
                elif not target.documentation:
                    missing.append((uc.name, a.name, "performed use case has no doc"))
            elif not (a.documentation or "").strip():
                missing.append((uc.name, a.name))
    assert sorted(missing) == []


def test_every_alternative_path_of_a_use_case_reaches_done():
    """Each decision has a yes and an else branch, and from every step done is reachable."""
    elements = _load().elements
    problems = []
    branching = set()
    for uc in _use_cases(elements):
        actions, successions = _use_case_flow(elements, uc.id)
        outs = _outs(successions)
        done = next((a.id for a in actions if (a.type_ref or "").lower() == "done"), None)
        for a in actions:
            if a.id == done:
                continue
            if done is None or done not in _reachable(outs, a.id):
                problems.append((uc.name, a.name, "dead end"))
        for d in (a for a in actions if _is_decision(a)):
            branching.add(uc.name)
            names = {s.name for s in successions if s.source_id == d.id}
            if names != {f"if_{d.name}_yes", f"if_{d.name}_else"}:
                problems.append((uc.name, d.name, sorted(names)))
    assert sorted(problems) == []
    assert branching == USE_CASES_WITH_ALTERNATIVES


def test_composite_use_cases_perform_what_they_include():
    """Drive and Park call the use cases they include, in their flow."""
    elements = _load().elements
    for uc in _use_cases(elements):
        if uc.name not in COMPOSITE_USE_CASES:
            continue
        included = {
            e.target_id
            for e in elements.values()
            if e.kind == ArtifactKind.INCLUDE and e.source_id == uc.id
        }
        actions, _ = _use_case_flow(elements, uc.id)
        performed = {
            a.perform_target_id for a in actions if "perform" in (a.metadata_keywords or [])
        }
        assert performed == included, uc.name


def test_use_case_alternatives_are_the_intended_ones():
    elements = _load().elements
    assert _succession_pairs(elements, "UseCases::Driving::StartVehicle") == {
        ("start", "pressStart", False),
        ("pressStart", "brakeHeld", False),
        ("brakeHeld", "checkKey", True),
        ("brakeHeld", "askForBrake", True),
        ("checkKey", "keyApproved", False),
        ("keyApproved", "showReady", True),
        ("keyApproved", "rejectKey", True),
        ("showReady", "done", False),
        ("rejectKey", "done", False),
        ("askForBrake", "done", False),
    }
    assert _succession_pairs(elements, "UseCases::Managing::Unlock") == {
        ("start", "pressUnlock", False),
        ("pressUnlock", "credentialValid", False),
        ("credentialValid", "unlockDoors", True),
        ("credentialValid", "rejectKey", True),
        ("unlockDoors", "wakeCabin", False),
        ("wakeCabin", "done", False),
        ("rejectKey", "done", False),
    }
    # The inside handle always opens; the outside one only on an unlocked car.
    assert _succession_pairs(elements, "UseCases::Managing::OpenDoor") == {
        ("start", "pullHandle", False),
        ("pullHandle", "insideOrUnlocked", False),
        ("insideOrUnlocked", "releaseDoor", True),
        ("insideOrUnlocked", "stayLatched", True),
        ("releaseDoor", "done", False),
        ("stayLatched", "done", False),
    }


# --- Functions: functional entities allocated to logical parts ---------------


def _functions_and_entities(elements):
    # Abstract `Function` / `FunctionNode` are the bases, not functions.
    functions = {
        e.id: e
        for e in elements.values()
        if e.kind == ArtifactKind.PART
        and e.parent_id == "Functions"
        and not e.is_abstract
    }
    entities = [
        e
        for e in elements.values()
        if e.kind == ArtifactKind.PART and e.parent_id in functions
    ]
    return functions, entities


def test_every_function_decomposes_into_entities():
    functions, entities = _functions_and_entities(_load().elements)
    assert len(functions) == 9
    without = sorted(
        f.name for f in functions.values() if not any(e.parent_id == f.id for e in entities)
    )
    assert without == []


def test_functional_entities_are_allocated_exactly_once():
    elements = _load().elements
    _, entities = _functions_and_entities(elements)
    allocations = [e for e in elements.values() if e.kind == ArtifactKind.ALLOCATION]
    by_source: dict[str, list] = {}
    for a in allocations:
        by_source.setdefault(a.source_id, []).append(a)
    for ent in entities:
        allocs = by_source.get(ent.id, [])
        assert len(allocs) == 1, (ent.id, [a.target_id for a in allocs])
        target = elements.get(allocs[0].target_id)
        assert target is not None and target.parent_id == CAR, (ent.id, allocs[0].target_id)


def test_each_controller_comprises_entities():
    elements = _load().elements
    targets: dict[str, int] = {}
    for a in elements.values():
        if a.kind == ArtifactKind.ALLOCATION and a.target_id in elements:
            targets[elements[a.target_id].name] = targets.get(elements[a.target_id].name, 0) + 1
    for controller in CONTROLLERS:
        assert targets.get(controller, 0) >= 2, (controller, targets)


def test_function_views_render(tmp_path):
    repo, project, service = open_example_copy(ROOT, tmp_path)
    functions = service.get_view(project.id, "Functions::FunctionsView")
    assert functions["diagramMode"] == "structure"
    assert sum(1 for e in functions["semantic"].values() if e["kind"] == "dependency") == 12
    assert not any(e["kind"] == "allocation" for e in functions["semantic"].values())

    allocation = service.get_view(
        project.id, "Functions::FunctionAllocationView", hierarchical_levels=3
    )
    allocs = [e for e in allocation["semantic"].values() if e["kind"] == "allocation"]
    assert len(allocs) >= 20
    assert any(e["name"] == "driveController" for e in allocation["semantic"].values())


# --- Functions: FunctionNode, action flows and one view per flow ------------

DECISION_TYPES = {"decide", "decision", "condition"}


def _flow_id(function_id: str) -> str:
    """The function's main flow, `<function>Flow`."""
    name = function_id.split("::")[-1]
    return f"{function_id}::{name[0].lower()}{name[1:]}Flow"


def _flow_ids(elements, function_id: str) -> list[str]:
    """Every action flow a function owns: its main flow first, then the rest."""
    flows = [
        c
        for c in elements[function_id].children
        if c in elements and elements[c].kind == ArtifactKind.ACTION
    ]
    main = _flow_id(function_id)
    return sorted(flows, key=lambda f: (f != main, f))


def _flow_view_name(function_id: str, flow_id: str) -> str:
    """`SecurityFlowView` for the main flow, `SecurityCabinAccessFlowView` for another."""
    name = function_id.split("::")[-1]
    if flow_id == _flow_id(function_id):
        return f"{name}FlowView"
    local = flow_id.split("::")[-1].removesuffix("Flow")
    return f"{name}{local[0].upper()}{local[1:]}FlowView"


def _flow_steps(elements, flow_id):
    flow = elements[flow_id]
    actions = [
        elements[c]
        for c in flow.children
        if c in elements and elements[c].kind == ArtifactKind.ACTION
    ]
    successions = [
        elements[c]
        for c in flow.children
        if c in elements and elements[c].kind == ArtifactKind.SUCCESSION
    ]
    return actions, successions


def _is_pseudo(action) -> bool:
    return (action.type_ref or "").lower() in {"start", "done"} | DECISION_TYPES


def test_function_and_function_node_are_abstract_defs():
    elements = _load().elements
    for name in ("Function", "FunctionNode"):
        el = elements[f"Functions::{name}"]
        assert el.kind == ArtifactKind.PART
        assert el.parent_id == "Functions"
        assert el.is_abstract is True
        assert el.type_ref is None
        assert el.documentation


def test_functional_entities_are_function_nodes():
    _, entities = _functions_and_entities(_load().elements)
    assert len(entities) == 25
    assert sorted(e.name for e in entities if e.type_ref != "FunctionNode") == []


def test_every_function_has_a_connected_flow():
    """At least one flow per function, its main flow among them; each connected."""
    elements = _load().elements
    functions, _ = _functions_and_entities(elements)
    for fid in functions:
        flow_ids = _flow_ids(elements, fid)
        assert flow_ids and flow_ids[0] == _flow_id(fid), (fid, flow_ids)
        for flow_id in flow_ids:
            assert elements[flow_id].documentation, flow_id
            actions, successions = _flow_steps(elements, flow_id)
            by_type = {(a.type_ref or "").lower(): a.id for a in actions}
            assert "start" in by_type and "done" in by_type, flow_id
            outs: dict[str, set[str]] = {}
            for s in successions:
                assert s.source_id in elements and s.target_id in elements, s.id
                outs.setdefault(s.source_id, set()).add(s.target_id)
            reached = {by_type["start"]}
            todo = [by_type["start"]]
            while todo:
                for nxt in outs.get(todo.pop(), ()):
                    if nxt not in reached:
                        reached.add(nxt)
                        todo.append(nxt)
            assert by_type["done"] in reached, flow_id
            assert sorted(a.name for a in actions if a.id not in reached) == [], flow_id
            steps = [a for a in actions if not _is_pseudo(a)]
            assert len(steps) >= 2, flow_id
            assert all(a.documentation for a in steps), flow_id


def test_every_flow_step_is_performed_by_one_entity_of_its_function():
    """Every entity performs a step in at least one of its function's flows."""
    from domain.perform import resolve_performers

    elements = _load().elements
    functions, entities = _functions_and_entities(elements)
    performers = resolve_performers(elements)
    performing: set[str] = set()
    for fid in functions:
        for flow_id in _flow_ids(elements, fid):
            actions, _ = _flow_steps(elements, flow_id)
            for step in actions:
                if _is_pseudo(step):
                    assert step.id not in performers, step.id
                    continue
                parts = performers.get(step.id, [])
                assert len(parts) == 1, (step.id, parts)
                assert elements[parts[0]].parent_id == fid, (step.id, parts)
                performing.add(parts[0])
    assert sorted(e.name for e in entities if e.id not in performing) == []


def test_every_flow_has_a_flow_view(tmp_path):
    elements = _load().elements
    functions, _ = _functions_and_entities(elements)
    # One FlowView per flow: 19 flows in 9 functions, each with its saved top-down layout.
    assert sum(len(_flow_ids(elements, fid)) for fid in functions) == 19
    repo, project, service = open_example_copy(ROOT, tmp_path)
    for fid in functions:
        for flow_id in _flow_ids(elements, fid):
            name = _flow_view_name(fid, flow_id)
            view_id = f"Functions::{name}"
            view_el = elements.get(view_id)
            assert view_el is not None, view_id
            assert view_el.type_ref == "ActionFlowView"
            assert view_el.expose_refs == [flow_id]
            assert (ROOT / "views" / f"{name}.json").is_file(), view_id

            view = service.get_view(project.id, view_id)
            assert view["diagramMode"] == "actionFlow", view_id
            assert "modeError" not in view, view_id
            actions, _ = _flow_steps(elements, flow_id)
            assert {a.id for a in actions} <= set(view["visualization"]["nodes"]), view_id
            steps = {a.id for a in actions if not _is_pseudo(a)}
            assert set(view["performers"]) == steps, view_id
            assert view["hasViewLayout"] is True, view_id


def test_security_owns_doors_and_windows_on_the_body_controller():
    elements = _load().elements
    security = "Functions::Security"
    assert _flow_ids(elements, security) == [
        f"{security}::securityFlow",
        f"{security}::cabinAccessFlow",
        f"{security}::lockFlow",
        f"{security}::startFlow",
        f"{security}::stopFlow",
    ]
    allocated = {
        a.source_id: a.target_id
        for a in elements.values()
        if a.kind == ArtifactKind.ALLOCATION
    }
    for name in ("doorControl", "windowControl", "lockControl"):
        entity = elements[f"{security}::{name}"]
        assert entity.documentation, name
        assert allocated[entity.id] == f"{CAR}::bodyController", name


def test_the_inside_handle_always_opens_the_door():
    """Nobody can be shut in: only the outside handle is checked against the lock."""
    elements = _load().elements
    flow = "Functions::Security::cabinAccessFlow"
    _, successions = _flow_steps(elements, flow)
    by_name = {s.name: elements[s.target_id].name for s in successions}
    assert by_name["if_outsideHandle_yes"] == "checkUnlocked"
    assert by_name["if_outsideHandle_else"] == "releaseDoor"


def _succession_pairs(elements, flow_id):
    _, successions = _flow_steps(elements, flow_id)
    return {
        (elements[s.source_id].name, elements[s.target_id].name, s.name.startswith("if_"))
        for s in successions
    }


def test_branching_flows_have_the_intended_successions():
    elements = _load().elements
    assert _succession_pairs(elements, "Functions::Security::securityFlow") == {
        ("start", "checkCredential", False),
        ("checkCredential", "credentialValid", False),
        ("credentialValid", "unlockDoors", True),
        ("credentialValid", "rejectKey", True),
        ("unlockDoors", "wakeCabin", False),
        ("wakeCabin", "done", False),
        ("rejectKey", "done", False),
    }
    # The immobilizer is released only here, never on unlock (F1 of plan 2).
    assert _succession_pairs(elements, "Functions::Security::startFlow") == {
        ("start", "readStartRequest", False),
        ("readStartRequest", "brakeHeld", False),
        ("brakeHeld", "checkKeyInCabin", True),
        ("brakeHeld", "refuseStart", True),
        ("checkKeyInCabin", "keyApproved", False),
        ("keyApproved", "releaseImmobilizer", True),
        ("keyApproved", "refuseStart", True),
        ("releaseImmobilizer", "switchOnHighVoltage", False),
        ("switchOnHighVoltage", "enableDrive", False),
        ("enableDrive", "done", False),
        ("refuseStart", "done", False),
    }
    assert _succession_pairs(elements, "Functions::Security::stopFlow") == {
        ("start", "readStopRequest", False),
        ("readStopRequest", "parkSelected", False),
        ("parkSelected", "disableDrive", True),
        ("parkSelected", "keepReady", True),
        ("disableDrive", "switchOffHighVoltage", False),
        ("switchOffHighVoltage", "armImmobilizer", False),
        ("armImmobilizer", "done", False),
        ("keepReady", "done", False),
    }
    assert _succession_pairs(elements, "Functions::Security::lockFlow") == {
        ("start", "checkCredential", False),
        ("checkCredential", "checkDoorsClosed", False),
        ("checkDoorsClosed", "doorsClosed", False),
        ("doorsClosed", "engageLatches", True),
        ("doorsClosed", "keepUnlocked", True),
        ("engageLatches", "confirmLock", False),
        ("confirmLock", "done", False),
        ("keepUnlocked", "done", False),
    }
    # One flow per trigger in Maneuvrability and Lighting (F3, F7 of plan 2).
    assert _succession_pairs(elements, "Functions::Maneuvrability::gearSelectionFlow") == {
        ("start", "selectGear", False),
        ("selectGear", "changeSafe", False),
        ("changeSafe", "engageGear", True),
        ("changeSafe", "refuseGear", True),
        ("engageGear", "done", False),
        ("refuseGear", "done", False),
    }
    assert _succession_pairs(elements, "Functions::Lighting::lightingFlow") == {
        ("start", "selectLamps", False),
        ("selectLamps", "lampsOn", False),
        ("lampsOn", "lightLamps", True),
        ("lampsOn", "switchOffLamps", True),
        ("lightLamps", "done", False),
        ("switchOffLamps", "done", False),
    }
    assert _succession_pairs(elements, "Functions::Lighting::indicatorFlow") == {
        ("start", "readIndicatorRequest", False),
        ("readIndicatorRequest", "hazard", False),
        ("hazard", "flashHazards", True),
        ("hazard", "flashIndicator", True),
        ("flashHazards", "done", False),
        ("flashIndicator", "done", False),
    }
    assert _succession_pairs(elements, "Functions::DriverFeedback::powerModeFlow") == {
        ("start", "refused", False),
        ("refused", "showPrompt", True),
        ("refused", "showPowerMode", True),
        ("showPrompt", "done", False),
        ("showPowerMode", "done", False),
    }
    assert _succession_pairs(elements, "Functions::SpeedControl::speedControlFlow") == {
        ("start", "arbitrateTorque", False),
        ("arbitrateTorque", "braking", False),
        ("braking", "blendRegen", True),
        ("braking", "driveWheels", True),
        ("blendRegen", "applyFriction", False),
        ("applyFriction", "done", False),
        ("driveWheels", "done", False),
    }
    assert _succession_pairs(elements, "Functions::Security::cabinAccessFlow") == {
        ("start", "doorRequested", False),
        ("doorRequested", "readDoorHandle", True),
        ("doorRequested", "runWindowLift", True),
        ("readDoorHandle", "outsideHandle", False),
        ("outsideHandle", "checkUnlocked", True),
        ("outsideHandle", "releaseDoor", True),
        ("checkUnlocked", "carUnlocked", False),
        ("carUnlocked", "releaseDoor", True),
        ("carUnlocked", "stayLatched", True),
        ("releaseDoor", "closeDoor", False),
        ("closeDoor", "doorLatched", False),
        ("doorLatched", "relatch", True),
        ("doorLatched", "keepDoorAjar", True),
        ("relatch", "done", False),
        ("keepDoorAjar", "done", False),
        ("stayLatched", "done", False),
        ("runWindowLift", "done", False),
    }


def test_step_docs_describe_the_flow_not_the_entity():
    """A step says what happens in the flow; its performer's doc says what it owns."""
    from difflib import SequenceMatcher

    from domain.perform import resolve_performers

    elements = _load().elements
    performers = resolve_performers(elements)
    too_close = []
    for step_id, parts in performers.items():
        step_doc = elements[step_id].documentation or ""
        for part_id in parts:
            part_doc = elements[part_id].documentation or ""
            ratio = SequenceMatcher(None, step_doc.lower(), part_doc.lower()).ratio()
            if ratio >= 0.6:
                too_close.append((elements[step_id].name, elements[part_id].name, round(ratio, 2)))
    assert too_close == []


# --- Traceability: function → use case (#refine) -----------------------------

FUNCTION_REFINES = {
    "Security": {
        "StartVehicle",
        "StopVehicle",
        "Unlock",
        "Lock",
        "OpenDoor",
        "CloseDoor",
        "OpenWindow",
        "CloseWindow",
    },
    "Charging": {"Charge"},
    "SpeedControl": {"Accelerate", "Brake", "EmergencyStop"},
    "Maneuvrability": {"ChangeGear", "TurnLeft", "TurnRight"},
    "Lighting": {"ToggleHeadlights", "TurnLeft", "TurnRight", "Brake", "EmergencyStop"},
    "WindshieldCleaning": {"CleanWindshield"},
    "Climate": {"AdjustClimate"},
    "Entertainment": {"PlayMedia"},
    "DriverFeedback": {
        "StartVehicle",
        "StopVehicle",
        "ChangeGear",
        "Accelerate",
        "ToggleHeadlights",
        "OpenDoor",
        "CloseDoor",
        "AdjustClimate",
        "Charge",
    },
}


def _derived(elements, table: str) -> dict[str, set[str]]:
    """Member id -> ids of the use cases it realizes through its steps (`uc_functions` or
    `uc_nodes`). The function, its entities and their parts carry no `#refine` of their own."""
    real = derive_realization(elements)
    out: dict[str, set[str]] = {}
    for uc, members in getattr(real, table).items():
        for member in members:
            if member not in real.via_include.get(uc, ()):
                out.setdefault(member, set()).add(uc)
    return out


def _function_refines(elements) -> dict[str, set[str]]:
    """Function id -> ids of the use cases it realizes."""
    functions, _ = _functions_and_entities(elements)
    return {f: ucs for f, ucs in _derived(elements, "uc_functions").items() if f in functions}


def test_every_function_refines_a_use_case():
    elements = _load().elements
    functions, _ = _functions_and_entities(elements)
    refines = _function_refines(elements)
    assert sorted(elements[f].name for f in functions if f not in refines) == []
    by_name = {
        elements[f].name: {elements[u].name for u in ucs} for f, ucs in refines.items()
    }
    assert by_name == FUNCTION_REFINES


def test_every_leaf_use_case_is_refined_by_a_function():
    """Drive and Park are composites; they are reached through include."""
    elements = _load().elements
    refined = set().union(*_function_refines(elements).values())
    leaves = [uc for uc in _use_cases(elements) if uc.name not in COMPOSITE_USE_CASES]
    assert sorted(uc.name for uc in leaves if uc.id not in refined) == []
    includes = {
        (e.source_id, e.target_id)
        for e in elements.values()
        if e.kind == ArtifactKind.INCLUDE
    }
    for uc in _use_cases(elements):
        if uc.name in COMPOSITE_USE_CASES:
            included = {t for s, t in includes if s == uc.id}
            assert included and included <= refined, uc.name


def _entity_refines(elements) -> dict[str, set[str]]:
    """Functional entity id -> ids of the use cases it realizes."""
    _, entities = _functions_and_entities(elements)
    ids = {e.id for e in entities}
    return {n: ucs for n, ucs in _derived(elements, "uc_nodes").items() if n in ids}


# The 56 (entity, use case) pairs the explicit `#refine` links gave before phase B.
ENTITY_REFINES = {
    ("Security::authenticate", "StartVehicle"),
    ("Security::authenticate", "Unlock"),
    ("Security::authenticate", "Lock"),
    ("Security::immobilizer", "StartVehicle"),
    ("Security::immobilizer", "StopVehicle"),
    ("Security::wakeUp", "Unlock"),
    ("Security::lockControl", "Lock"),
    ("Security::lockControl", "Unlock"),
    ("Security::lockControl", "OpenDoor"),
    ("Security::lockControl", "CloseDoor"),
    ("Security::doorControl", "OpenDoor"),
    ("Security::doorControl", "CloseDoor"),
    ("Security::windowControl", "OpenWindow"),
    ("Security::windowControl", "CloseWindow"),
    ("DriverFeedback::driverInformation", "StartVehicle"),
    ("DriverFeedback::driverInformation", "StopVehicle"),
    ("DriverFeedback::driverInformation", "OpenDoor"),
    ("DriverFeedback::driverInformation", "CloseDoor"),
    ("Charging::chargeConnection", "Charge"),
    ("Charging::chargeSession", "Charge"),
    ("Charging::energyStorage", "Charge"),
    ("SpeedControl::torqueArbitration", "Accelerate"),
    ("SpeedControl::torqueArbitration", "Brake"),
    ("SpeedControl::regenBlending", "Brake"),
    ("SpeedControl::tractionDrive", "Accelerate"),
    ("SpeedControl::frictionBraking", "Brake"),
    ("SpeedControl::frictionBraking", "EmergencyStop"),
    ("Maneuvrability::steeringControl", "TurnLeft"),
    ("Maneuvrability::steeringControl", "TurnRight"),
    ("Maneuvrability::gearSelection", "ChangeGear"),
    ("Maneuvrability::roadHolding", "TurnLeft"),
    ("Maneuvrability::roadHolding", "TurnRight"),
    ("Lighting::headlampControl", "ToggleHeadlights"),
    ("Lighting::indicatorControl", "TurnLeft"),
    ("Lighting::indicatorControl", "TurnRight"),
    ("Lighting::indicatorControl", "Brake"),
    ("Lighting::lampDrive", "ToggleHeadlights"),
    ("Lighting::lampDrive", "TurnLeft"),
    ("Lighting::lampDrive", "TurnRight"),
    ("Lighting::lampDrive", "Brake"),
    ("WindshieldCleaning::wipeControl", "CleanWindshield"),
    ("WindshieldCleaning::wipeSweep", "CleanWindshield"),
    ("Climate::cabinTemperature", "AdjustClimate"),
    ("Entertainment::mediaPlayback", "PlayMedia"),
    ("DriverFeedback::driverInformation", "ChangeGear"),
    ("DriverFeedback::driverInformation", "Accelerate"),
    ("DriverFeedback::driverInformation", "ToggleHeadlights"),
    ("DriverFeedback::driverInformation", "AdjustClimate"),
    ("DriverFeedback::driverInformation", "Charge"),
    ("Security::powerControl", "StartVehicle"),
    ("Security::powerControl", "StopVehicle"),
    ("Security::doorControl", "Lock"),
    ("SpeedControl::torqueArbitration", "EmergencyStop"),
    ("SpeedControl::regenBlending", "EmergencyStop"),
    ("Lighting::indicatorControl", "EmergencyStop"),
    ("Lighting::lampDrive", "EmergencyStop"),
}


def test_derived_entity_refines_are_the_phase_a_baseline():
    elements = _load().elements
    got = {
        (elements[n].parent_id.split("::")[-1] + "::" + elements[n].name, elements[u].name)
        for n, ucs in _entity_refines(elements).items()
        for u in ucs
    }
    assert got == ENTITY_REFINES


def test_no_explicit_function_or_entity_refines():
    """Phase B: the package holds step links only; function, entity and part are derived."""
    elements = _load().elements
    functions, entities = _functions_and_entities(elements)
    ends = set(functions) | {e.id for e in entities}
    explicit = [
        e.id for e in elements.values()
        if e.kind == ArtifactKind.DEPENDENCY
        and "refine" in (e.metadata_keywords or [])
        and e.source_id in ends
    ]
    assert explicit == []


def test_every_entity_refines_a_use_case():
    elements = _load().elements
    _, entities = _functions_and_entities(elements)
    refines = _entity_refines(elements)
    assert sorted(e.name for e in entities if e.id not in refines) == []


def test_an_entity_refines_only_use_cases_of_its_function():
    elements = _load().elements
    by_function = _function_refines(elements)
    outside = sorted(
        (elements[eid].name, elements[u].name)
        for eid, ucs in _entity_refines(elements).items()
        for u in ucs - by_function.get(elements[eid].parent_id, set())
    )
    assert outside == []


def test_a_functions_entities_together_refine_its_use_cases():
    elements = _load().elements
    union: dict[str, set[str]] = {}
    for eid, ucs in _entity_refines(elements).items():
        union.setdefault(elements[eid].parent_id, set()).update(ucs)
    assert union == _function_refines(elements)


def _up_ids(elements, root_id: str) -> list[str]:
    from domain.dependency_tree import build_dependency_tree

    return [n["id"] for n in build_dependency_tree(elements, root_id)["up"]]


def test_logical_parts_climb_to_the_requirement_their_entity_serves():
    """The entity allocated to a part decides its chain, not the first use case
    its function happens to refine. The body controller confirms locking with
    the indicators, so it climbs to LockIndication (AccessControl is about
    authenticating before unlock, which the vehicle controller does)."""
    elements = _load().elements
    assert _up_ids(elements, f"{CAR}::frictionBrakes") == [
        "Requirements::Safety",
        "Requirements::BrakingDistance",
        "UseCases::Driving::Brake",
        "Functions::SpeedControl::frictionBraking",
    ]
    assert _up_ids(elements, f"{CAR}::bodyController") == [
        "Requirements::Security",
        "Requirements::LockIndication",
        "UseCases::Managing::Lock",
        "Functions::Security::lockControl",
    ]


# --- Traceability: satisfy only where the function chain does not reach ------
#
#   requirement ←objective— use case ←#refine— entity —allocate→ logical part
#
# A `satisfy R by L` is redundant when that chain already leads from R to L.
# The rule is taken at entity level: the entity that refines the use case is
# the one allocated to the part, not just any entity of the same function.


def _chain_pairs(elements) -> set[tuple[str, str]]:
    """(requirement id, logical part id) pairs the entity chain connects."""
    objectives: dict[str, set[str]] = {}
    for e in elements.values():
        if e.kind == ArtifactKind.DEPENDENCY and "objective" in (e.metadata_keywords or []):
            objectives.setdefault(e.source_id, set()).add(e.target_id)
    allocated = {
        a.source_id: a.target_id
        for a in elements.values()
        if a.kind == ArtifactKind.ALLOCATION
    }
    pairs: set[tuple[str, str]] = set()
    for entity_id, use_cases in _entity_refines(elements).items():
        for uc in use_cases:
            for req in objectives.get(uc, ()):
                pairs.add((req, allocated[entity_id]))
    return pairs


def test_no_satisfy_repeats_the_function_chain():
    elements = _load().elements
    pairs = _chain_pairs(elements)
    redundant = sorted(
        f"satisfy {elements[s.target_id].name} by {elements[s.source_id].name}"
        for s in elements.values()
        if s.kind == ArtifactKind.SATISFY and (s.target_id, s.source_id) in pairs
    )
    assert redundant == []


# Every (requirement, logical part) pair the model traced with satisfy before
# the function chain existed. Each must still be traced, by the chain or by a
# satisfy, so no satisfy is dropped that the chain does not replace.
SATISFY_BASELINE = {
    ("VehicleLength", "body"),
    ("VehicleWidth", "body"),
    ("VehicleHeight", "body"),
    ("PassengerCapacity", "body"),
    ("CargoVolume", "body"),
    ("Range", "battery"),
    ("Acceleration", "engine"),
    ("TopSpeed", "engine"),
    ("ChargeTime", "battery"),
    ("ChargeTime", "chargeInlet"),
    ("PropulsionModes", "gearStick"),
    ("CrashProtection", "body"),
    ("PedestrianProtection", "body"),
    ("OccupantRestraint", "body"),
    ("BrakingDistance", "brakePedal"),
    ("BrakingDistance", "frictionBrakes"),
    ("BrakingDistance", "driveController"),
    ("DirectionalControl", "steeringWheel"),
    ("ForwardVisibility", "windshield"),
    ("ForwardVisibility", "wipers"),
    ("AccessControl", "locks"),
    ("Immobilizer", "vehicleController"),
    ("LockIndication", "bodyController"),
    ("PowerModes", "vehicleController"),
    ("PowerModes", "startButton"),
    ("NightVisibility", "lamps"),
    ("CabinAccess", "doors"),
    ("CabinAccess", "windowLifts"),
    ("CabinClimate", "climateSystem"),
    ("CabinMedia", "entertainmentSystem"),
}


def test_every_baseline_satisfy_pair_is_still_traced():
    elements = _load().elements
    satisfied = {
        (s.target_id, s.source_id)
        for s in elements.values()
        if s.kind == ArtifactKind.SATISFY
    }
    traced = _chain_pairs(elements) | satisfied
    lost = sorted(
        (req, part)
        for req, part in SATISFY_BASELINE
        if (f"Requirements::{req}", f"{CAR}::{part}") not in traced
    )
    assert lost == []
    # Exactly the baseline pairs the chain does not reach remain as satisfy.
    remaining = {
        (elements[r].name, elements[p].name) for r, p in satisfied
    }
    chained = {
        (req, part)
        for req, part in SATISFY_BASELINE
        if (f"Requirements::{req}", f"{CAR}::{part}") in _chain_pairs(elements)
    }
    assert remaining == SATISFY_BASELINE - chained


def test_every_leaf_requirement_is_traced_to_a_logical_part():
    """A leaf requirement (one that refines a group) is reached by the chain or a satisfy."""
    elements = _load().elements
    groups = {
        e.id
        for e in elements.values()
        if e.kind == ArtifactKind.REQUIREMENT
        and any(
            elements[c].kind == ArtifactKind.ATTRIBUTE
            and elements[c].name == "Type"
            and elements[c].default_value != '"UserStory"'
            for c in e.children
            if c in elements
        )
    }
    stories = {
        e.id
        for e in elements.values()
        if e.kind == ArtifactKind.REQUIREMENT and (e.short_id or "").startswith("US-")
    }
    leaves = {
        e.source_id
        for e in elements.values()
        if e.kind == ArtifactKind.DEPENDENCY
        and "refine" in (e.metadata_keywords or [])
        and e.target_id in groups
        and e.source_id not in stories
    }
    assert len(leaves) == 24
    traced = {r for r, _ in _chain_pairs(elements)} | {
        s.target_id for s in elements.values() if s.kind == ArtifactKind.SATISFY
    }
    assert sorted(elements[r].name for r in leaves - traced) == []


# --- Traceability: physical «implements» reaches the logical architecture ----

def test_every_implements_target_is_a_logical_part():
    """«implements» points straight at a part of LogicalArchitecture::Car, or at
    the logical Car definition itself for the whole physical car."""
    elements = _load().elements
    targets = {
        e.target_id
        for e in elements.values()
        if e.kind == ArtifactKind.DEPENDENCY
        and "implements" in (e.metadata_keywords or [])
        and (e.file_id or "").startswith("physical_architecture/")
    }
    assert len(targets) == 28
    assert CAR in targets
    assert sorted(
        t for t in targets if t != CAR and elements[t].parent_id != CAR
    ) == []


def test_a_physical_part_climbs_through_implements_to_the_logical_part():
    elements = _load().elements
    assert _up_ids(elements, "PhysicalArchitecture::VehiclePhysical::vehicleEcu") == [
        "Requirements::Performance",
        "Requirements::PowerModes",
        "UseCases::Driving::StartVehicle",
        "Functions::Security::authenticate",
        f"{CAR}::vehicleController",
    ]


def test_use_cases_have_running_unique_short_ids():
    use_cases = [
        e for e in _load().elements.values()
        if e.kind == ArtifactKind.USE_CASE and e.is_definition
    ]
    assert len(use_cases) == 21
    tags = [e.short_id for e in use_cases]
    assert tags == [f"UC{n:03d}" for n in range(1, 22)]
    assert next(e for e in use_cases if e.name == "Brake").short_id == "UC006"


# --- The view tests leave examples/ alone -------------------------------------


def _tree_bytes(root: Path) -> dict[str, bytes]:
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in sorted(root.rglob("*")) if p.is_file()}


def test_view_tests_do_not_write_into_the_example(tmp_path, monkeypatch):
    """Opening a project rewrites project.json and state.json when the state is stale. The
    tests that render views run against a copy, so a stale state.json in examples/ is never
    rewritten by a test run (it would overwrite a user's uncommitted project.json)."""
    import inspect
    import shutil
    import sys

    import test_electric_car_dynamics as dynamics

    src = tmp_path / "examples" / "electric_car"
    shutil.copytree(ROOT, src)
    sysml = src / "functions" / "functions.sysml"
    text = sysml.read_text(encoding="utf-8")
    sysml.write_text(text.replace("Base of the functions", "Base of all functions", 1), encoding="utf-8")
    before = _tree_bytes(src)  # state.json is now stale against the model
    here = sys.modules[__name__]
    for module in (here, dynamics):
        monkeypatch.setattr(module, "ROOT", src)
    tests = [
        here.test_shipped_views_render_requested_diagrams,
        here.test_use_case_view_exposes_both_packages,
        here.test_function_views_render,
        here.test_every_flow_has_a_flow_view,
        dynamics.test_state_view_renders,
    ]
    for i, test in enumerate(tests):
        if inspect.signature(test).parameters:
            run = tmp_path / f"run{i}"
            run.mkdir()
            test(run)
        else:
            test()
    assert _tree_bytes(src) == before


def test_function_types_resolve():
    elements = _load().elements
    security = elements["Functions::Security"]
    assert security.type_ref == "Function"
    assert security.type_target_id == "Functions::Function"
    node = elements["Functions::Security::authenticate"]
    assert node.type_ref == "FunctionNode"
    assert node.type_target_id == "Functions::FunctionNode"
    base = elements["Functions::Function"]
    assert base.type_ref is None
    assert base.is_definition


def test_view_payload_carries_type_target_id(tmp_path):
    repo, project, service = open_example_copy(ROOT, tmp_path)
    functions = service.get_view(project.id, "Functions::FunctionsView")
    assert (
        functions["semantic"]["Functions::Security"]["typeTargetId"]
        == "Functions::Function"
    )
