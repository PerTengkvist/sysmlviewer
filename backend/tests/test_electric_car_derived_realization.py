"""The electric car's function and entity traceability follows from the step links alone.

Plan 2 phase B: failure impact and the dependency tree read the derived chain, so the
explicit `#refine` links from functions and functional entities to use cases are gone. The
failure reports are checked byte for byte by test_fmea_outputs and test_failure_golden; the
dependency tree is frozen below, as the model with the explicit links gave it.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest

from adapters.api.static_paths import resolve_repo_root
from adapters.parser.subset_parser import SubsetSysmlParser
from domain.dependency_tree import build_dependency_tree
from domain.failure.extract import build_impact_graph
from domain.models import SysmlFile
from domain.realization import derive_realization

CAR = resolve_repo_root() / "examples" / "electric_car"


TRACE = "functions/functions.sysml"


def _files(extra: str = "") -> list[SysmlFile]:
    files = []
    for p in sorted(CAR.rglob("*.sysml")):
        rel = p.relative_to(CAR).as_posix()
        text = p.read_text(encoding="utf-8")
        if rel == TRACE and extra:
            text = text.rstrip().removesuffix("}") + extra + "}\n"
        files.append(SysmlFile(id=rel, name=p.name, content=text, path=rel))
    return files


def _parse(extra: str = ""):
    result = SubsetSysmlParser().parse_project(_files(extra))
    assert result.warnings == []
    return result.elements


@pytest.fixture(scope="module")
def committed():
    return _parse()


def _strip(o):
    if isinstance(o, dict):
        return {k: _strip(v) for k, v in o.items() if k != "relationId"}
    if isinstance(o, list):
        return [_strip(x) for x in o]
    return o


# -- phase B against phase A ---------------------------------------------------------------
#
# Removing the explicit function and entity links must leave failure impact and FMEA byte for
# byte as they were (checked against the committed reports in test_fmea_outputs and
# test_failure_golden). The dependency tree is frozen here: per element the climb, a digest of
# the tree below that ignores the order of children, and one that keeps it, all as the
# explicit-link model gave them (the fixture is generated from the phase A model, 36c493e,
# without the FunctionTraceability dependencies, whose ids are positions in the package).
# Phase C adds the realization views listed in PHASE_C_VIEWS; they are new elements that no
# tree reaches, and any other new element still fails the comparison.

FROZEN = json.loads(
    (Path(__file__).parent / "fixtures" / "electric_car_dependency_trees_phase_a.json").read_text(encoding="utf-8")
)

# The one difference the derivation cannot avoid (plan 2, R2). A climb takes the first use case
# of an element, and the derivation lists the use cases once for all nodes, in order of first
# appearance among the step links, where the explicit links listed them node by node.
# lockControl needs Lock before OpenDoor and CloseDoor, doorControl the opposite. The Security
# links follow lockControl, so doorControl, which climbed to OpenDoor through CabinAccess, now
# climbs to Lock through LockIndication. Its subtree and all other trees are unchanged.
LOCK_CLIMB = [
    ["Requirements::Security", "refine"],
    ["Requirements::LockIndication", "objective"],
    ["UseCases::Managing::Lock", "refine"],
]
APPROVED_CLIMBS = {
    "Functions::Security::doorControl",
    "Functions::Security::doorControl::perform_cabinAccessFlow_readDoorHandle",
    "Functions::Security::doorControl::perform_cabinAccessFlow_releaseDoor",
    "Functions::Security::doorControl::perform_cabinAccessFlow_closeDoor",
    "Functions::Security::doorControl::perform_cabinAccessFlow_keepDoorAjar",
    "Functions::Security::doorControl::perform_lockFlow_checkDoorsClosed",
}
CLIMB_CUT = 3

# Order-only differences from phase A, accepted: the same children at the same depths, in another
# order, because the derivation lists the realizers of a use case step in order of first
# appearance among the step links. Each root maps to the ordered digest of its tree as it is now,
# so a further change of order in these trees fails as well. Any other root must keep the order
# phase A gave. The order is user-visible: the frontend shows children in API order.
ACCEPTED_REORDERS = {
    "Requirements::Acceleration": "0841666b3e13",
    "Requirements::BrakingDistance": "0748c9fee745",
    "Requirements::CabinAccess": "cba492d486bf",
    "Requirements::CabinClimate": "724e6bf48063",
    "Requirements::CabinMedia": "fbc3381b36d8",
    "Requirements::ChargeAtHome": "a553ad854fc6",
    "Requirements::ChargeAway": "96acc61a4a12",
    "Requirements::ChargeTime": "d5485368198f",
    "Requirements::Comfort": "37075365a95f",
    "Requirements::ControlSpeed": "d830ff990431",
    "Requirements::DriveAtNight": "81b5ef516122",
    "Requirements::DriveToDestination": "1410b65b2678",
    "Requirements::EnjoyTheCabin": "b4aa34a4432a",
    "Requirements::EnterAndExit": "5aebc11ed051",
    "Requirements::Immobilizer": "a1a33cfbeaef",
    "Requirements::LockIndication": "a62f4e2bfbab",
    "Requirements::NightVisibility": "25d9e5cc3b86",
    "Requirements::ParkAndLeave": "07068e02918a",
    "Requirements::Performance": "7131e339d7f1",
    "Requirements::PowerModes": "e9196369aab1",
    "Requirements::PropulsionModes": "a780f6c1709b",
    "Requirements::Range": "8360d17bd79f",
    "Requirements::Safety": "cfc310ff911c",
    "Requirements::Security": "8eb1a90660f6",
    "Requirements::TopSpeed": "a6be5ec6714d",
    "UseCases::Driving::Accelerate": "4acd952835b4",
    "UseCases::Driving::Brake": "eaffcbe4d96b",
    "UseCases::Driving::ChangeGear": "b199be4fc8d3",
    "UseCases::Driving::Drive": "03224f7da78f",
    "UseCases::Driving::EmergencyStop": "44caab208bfd",
    "UseCases::Driving::EmergencyStop::brakeAtMaximum": "c336f3a27741",
    "UseCases::Driving::Park": "9dc4eb9b7485",
    "UseCases::Driving::StartVehicle": "97a9053653c7",
    "UseCases::Driving::StartVehicle::askForBrake": "9992f71eb303",
    "UseCases::Driving::StartVehicle::rejectKey": "0a79135d6a32",
    "UseCases::Driving::StartVehicle::showReady": "d7d8add4a445",
    "UseCases::Driving::StopVehicle": "1372e82a1b1d",
    "UseCases::Driving::StopVehicle::askForPark": "34e770ad6827",
    "UseCases::Driving::StopVehicle::shutDown": "f6e137e331f8",
    "UseCases::Driving::ToggleHeadlights": "da7c31ea6a8e",
    "UseCases::Managing::AdjustClimate": "55e554d567e4",
    "UseCases::Managing::Charge": "ad00eed34c6d",
    "UseCases::Managing::CloseDoor": "c00827c398b2",
    "UseCases::Managing::Lock": "c36d09512475",
    "UseCases::Managing::Lock::lockDoors": "46d05fd790ab",
    "UseCases::Managing::OpenDoor": "e40920135138",
}


PHASE_C_VIEWS = frozenset({
    "FunctionTraceability::UseCaseRealizationMatrix",
    "FunctionTraceability::StartVehicleChainView",
    "FunctionTraceability::BrakeChainView",
    "FunctionTraceability::SecurityChainView",
    "FunctionTraceability::StartVehicleRealizationView",
    "FunctionTraceability::StopVehicleRealizationView",
    "FunctionTraceability::ChangeGearRealizationView",
    "FunctionTraceability::TurnLeftRealizationView",
    "FunctionTraceability::TurnRightRealizationView",
    "FunctionTraceability::BrakeRealizationView",
    "FunctionTraceability::AccelerateRealizationView",
    "FunctionTraceability::EmergencyStopRealizationView",
    "FunctionTraceability::CleanWindshieldRealizationView",
    "FunctionTraceability::ToggleHeadlightsRealizationView",
    "FunctionTraceability::DriveRealizationView",
    "FunctionTraceability::ParkRealizationView",
    "FunctionTraceability::UnlockRealizationView",
    "FunctionTraceability::LockRealizationView",
    "FunctionTraceability::OpenDoorRealizationView",
    "FunctionTraceability::CloseDoorRealizationView",
    "FunctionTraceability::OpenWindowRealizationView",
    "FunctionTraceability::CloseWindowRealizationView",
    "FunctionTraceability::AdjustClimateRealizationView",
    "FunctionTraceability::PlayMediaRealizationView",
    "FunctionTraceability::ChargeRealizationView",
})


# Elements the control-nodes plan adds to the car: `enum def FailureKind` is read as an
# attribute definition (phase 1); `VehicleModes` gets an initial state and its transition
# (phase 4, `entry; then Locked;`). No tree reaches them: states and transitions are not
# owned kinds of the dependency tree.
CTRL_PLAN_ADDED = frozenset({
    "FailureModel::FailureKind",
    "Dynamics::VehicleModes::entry",
    "Dynamics::VehicleModes::entry_Locked",
})


def own_ids(ids):
    return [
        e for e in ids
        if not e.startswith("FunctionTraceability::dep")
        and e not in PHASE_C_VIEWS
        and e not in CTRL_PLAN_ADDED
    ]


def test_ctrl_plan_added_is_exactly_the_new_ids(committed):
    new = {e for e in committed if e not in FROZEN["up"]}
    new -= PHASE_C_VIEWS
    new = {e for e in new if not e.startswith("FunctionTraceability::dep")}
    assert new == CTRL_PLAN_ADDED


def _digest(node, ordered=False) -> str:
    lines: list[str] = []

    def walk(n, depth):
        lines.append(f"{depth}|{n['id']}|{n['label']}|{n['alternatives']}|{n['repeated']}|{n['truncated']}")
        for c in n["children"]:
            walk(c, depth + 1)

    walk(node, 0)
    return hashlib.sha1("\n".join(lines if ordered else sorted(lines)).encode()).hexdigest()[:12]


def test_dependency_trees_equal_phase_a_but_for_one_climb(committed):
    climbs, digests, ordered = {}, {}, {}
    for eid in own_ids(committed):
        tree = build_dependency_tree(committed, eid)
        climbs[eid] = _strip([[n["id"], n["label"]] for n in tree["up"]])
        digests[eid] = _digest(tree["down"])
        ordered[eid] = _digest(tree["down"], ordered=True)
    # A dependency's id is its position in the package, so the links are not comparable by id.
    assert set(own_ids(committed)) == set(own_ids(FROZEN["up"]))
    expected = {e: FROZEN["up"][e] for e in own_ids(committed)}
    for eid in APPROVED_CLIMBS:
        old = expected[eid]
        assert old[0][0] == "Requirements::Comfort", eid
        expected[eid] = LOCK_CLIMB + old[CLIMB_CUT:]
    assert climbs == {e: expected[e] for e in climbs}
    assert digests == {e: FROZEN["down"][e] for e in digests}
    # Child order: as in phase A, except for the accepted reorders, which must still differ.
    assert set(ACCEPTED_REORDERS) <= set(ordered)
    for eid in ACCEPTED_REORDERS:
        assert FROZEN["down_ordered"][eid] != ACCEPTED_REORDERS[eid], eid
    expected_order = {e: ACCEPTED_REORDERS.get(e, FROZEN["down_ordered"][e]) for e in ordered}
    assert ordered == expected_order


# -- explicit links would be redundant -----------------------------------------------------


def _explicit_block(elements) -> str:
    """`#refine` links from every function and entity the derivation reaches, as source text."""
    real = derive_realization(elements)
    lines = []
    for reached in (real.uc_functions, real.uc_nodes):
        for uc, ids in reached.items():
            own = [i for i in ids if i not in real.via_include.get(uc, ())]
            lines += [f"  #refine dependency from {i} to {uc};\n" for i in own]
    return "".join(lines)


def _impact(elements):
    """The impact graph with its inputs in order; the key order of `inputs` is not meaningful."""
    graph = build_impact_graph(elements)
    inputs = {k: list(v) for k, v in sorted(graph.inputs.items())}
    return graph.nodes, inputs, graph.parent, graph.warnings


def test_explicit_links_added_to_the_step_links_change_nothing(committed):
    """Declaring what the derivation already gives leaves the impact graph (every input list in
    order) as it is, so the removed explicit links carried no information."""
    block = _explicit_block(committed)
    assert block.count("#refine") > 80
    assert _impact(_parse(block)) == _impact(committed)


# -- causal chains in the JSON failure report ------------------------------------------------
#
# The chain of a node follows the first cause that limits it, so it depends on the order of the
# step links: with the links in the order of the base model, authenticate and the immobilizer
# turned into powerControl for vehicleEcu, vehicleControlSw and bodyEcu. Locked here as phase A
# gave them (the committed FMEA reports are not affected).

CHAINS = json.loads(
    (Path(__file__).parent / "fixtures" / "electric_car_fail_chains_phase_a.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("part", sorted(CHAINS))
def test_fail_json_chains_equal_phase_a(part, capsys):
    import importlib.util

    script = resolve_repo_root() / "scripts" / "failure_impact.py"
    spec = importlib.util.spec_from_file_location("failure_impact", script)
    cli = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cli)
    assert cli.main([str(CAR), "--fail", f"{part}:loss", "--format", "json"]) == 0
    nodes = json.loads(capsys.readouterr().out)["nodes"]
    assert {k: v["chain"] for k, v in nodes.items() if v.get("chain")} == CHAINS[part]
