"""The electric car shows its realization: matrix, chains and white-box activities (plan 2, phase C).

Views of `FunctionTraceability`: `UseCaseRealizationMatrix` (GridView), one chain view per
selected use case or function (AllocationView) and a `<UseCase>RealizationView`
(ActionFlowView) for each of the 21 use cases. The expected columns and lanes are frozen
from `derive_realization` on the model of phase A (`LANES`, `NODES`), not copied from the plan.
"""

from __future__ import annotations

import re
import shutil
from pathlib import Path

import pytest
from adapters.api.static_paths import resolve_repo_root
from domain.models import ArtifactKind
from helpers import open_example_copy

ROOT = resolve_repo_root() / "examples" / "electric_car"
FT = "FunctionTraceability"
UC = "UseCases"
DRIVING = {
    "StartVehicle", "StopVehicle", "ChangeGear", "TurnLeft", "TurnRight", "Brake", "Accelerate",
    "EmergencyStop", "CleanWindshield", "ToggleHeadlights", "Drive", "Park",
}
MANAGING = {
    "Unlock", "Lock", "OpenDoor", "CloseDoor", "OpenWindow", "CloseWindow", "AdjustClimate",
    "PlayMedia", "Charge",
}
COMPOSITE = {"Drive", "Park"}


def uc_id(name: str) -> str:
    return f"{UC}::{'Driving' if name in DRIVING else 'Managing'}::{name}"


# Function node -> logical part, per use case: the lanes of the white-box activity (nodes)
# and of the logical one (parts). Frozen from derive_realization on the model of phase A.
LANES: dict[str, dict[str, str]] = {
    "StartVehicle": {
        "Security::powerControl": "Car::vehicleController",
        "Security::authenticate": "Car::vehicleController",
        "Security::immobilizer": "Car::vehicleController",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
    },
    "StopVehicle": {
        "Security::powerControl": "Car::vehicleController",
        "Security::immobilizer": "Car::vehicleController",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
    },
    "ChangeGear": {
        "Maneuvrability::gearSelection": "Car::driveController",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
    },
    "TurnLeft": {
        "Maneuvrability::steeringControl": "Car::driveController",
        "Maneuvrability::roadHolding": "Car::suspension",
        "Lighting::indicatorControl": "Car::bodyController",
        "Lighting::lampDrive": "Car::lamps",
    },
    "TurnRight": {
        "Maneuvrability::steeringControl": "Car::driveController",
        "Maneuvrability::roadHolding": "Car::suspension",
        "Lighting::indicatorControl": "Car::bodyController",
        "Lighting::lampDrive": "Car::lamps",
    },
    "Brake": {
        "SpeedControl::torqueArbitration": "Car::driveController",
        "SpeedControl::regenBlending": "Car::driveController",
        "SpeedControl::frictionBraking": "Car::frictionBrakes",
        "Lighting::indicatorControl": "Car::bodyController",
        "Lighting::lampDrive": "Car::lamps",
    },
    "Accelerate": {
        "SpeedControl::torqueArbitration": "Car::driveController",
        "SpeedControl::tractionDrive": "Car::engine",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
    },
    "EmergencyStop": {
        "SpeedControl::torqueArbitration": "Car::driveController",
        "SpeedControl::frictionBraking": "Car::frictionBrakes",
        "SpeedControl::regenBlending": "Car::driveController",
        "Lighting::indicatorControl": "Car::bodyController",
        "Lighting::lampDrive": "Car::lamps",
    },
    "CleanWindshield": {
        "WindshieldCleaning::wipeControl": "Car::bodyController",
        "WindshieldCleaning::wipeSweep": "Car::wipers",
    },
    "ToggleHeadlights": {
        "Lighting::headlampControl": "Car::bodyController",
        "Lighting::lampDrive": "Car::lamps",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
    },
    "Drive": {
        "Security::authenticate": "Car::vehicleController",
        "Security::immobilizer": "Car::vehicleController",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
        "Security::powerControl": "Car::vehicleController",
        "Maneuvrability::gearSelection": "Car::driveController",
        "SpeedControl::torqueArbitration": "Car::driveController",
        "SpeedControl::tractionDrive": "Car::engine",
        "SpeedControl::regenBlending": "Car::driveController",
        "SpeedControl::frictionBraking": "Car::frictionBrakes",
        "Lighting::indicatorControl": "Car::bodyController",
        "Lighting::lampDrive": "Car::lamps",
        "Maneuvrability::steeringControl": "Car::driveController",
        "Maneuvrability::roadHolding": "Car::suspension",
    },
    "Park": {
        "Security::immobilizer": "Car::vehicleController",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
        "Security::powerControl": "Car::vehicleController",
        "Security::authenticate": "Car::vehicleController",
        "Security::lockControl": "Car::bodyController",
        "Security::doorControl": "Car::bodyController",
    },
    "Unlock": {
        "Security::authenticate": "Car::vehicleController",
        "Security::lockControl": "Car::bodyController",
        "Security::wakeUp": "Car::vehicleController",
    },
    "Lock": {
        "Security::authenticate": "Car::vehicleController",
        "Security::lockControl": "Car::bodyController",
        "Security::doorControl": "Car::bodyController",
    },
    "OpenDoor": {
        "Security::doorControl": "Car::bodyController",
        "Security::lockControl": "Car::bodyController",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
    },
    "CloseDoor": {
        "Security::doorControl": "Car::bodyController",
        "Security::lockControl": "Car::bodyController",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
    },
    "OpenWindow": {
        "Security::windowControl": "Car::bodyController",
    },
    "CloseWindow": {
        "Security::windowControl": "Car::bodyController",
    },
    "AdjustClimate": {
        "Climate::cabinTemperature": "Car::climateSystem",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
    },
    "PlayMedia": {
        "Entertainment::mediaPlayback": "Car::entertainmentSystem",
    },
    "Charge": {
        "Charging::chargeConnection": "Car::chargeInlet",
        "Charging::chargeSession": "Car::battery",
        "Charging::energyStorage": "Car::battery",
        "DriverFeedback::driverInformation": "Car::instrumentCluster",
    },
}


def lane_nodes(name: str) -> dict[str, str]:
    return {f"Functions::{n}": f"LogicalArchitecture::{p}" for n, p in LANES[name].items()}


@pytest.fixture(scope="module")
def car(tmp_path_factory):
    """The example opened from a copy (a view may be rendered, nothing is written into examples/)."""
    _, project, service = open_example_copy(ROOT, tmp_path_factory.mktemp("car"))
    return project, service


def view(car, name: str) -> dict:
    project, service = car
    return service.get_view(project.id, f"{FT}::{name}")


# -- step 15: the matrix ------------------------------------------------------------------


def test_matrix_view_is_a_realization_matrix(car):
    payload = view(car, "UseCaseRealizationMatrix")
    assert payload["diagramMode"] == "realizationMatrix"
    assert payload.get("modeError") is None
    # Use cases and no requirements (plan 1 R6). The packages Driving and Managing are exposed,
    # not UseCases and Functions: a view that exposes the package of other views becomes their
    # parent (merge.rebuild_views), and the flow views would move under the matrix.
    assert payload["exposeRootIds"] == ["UseCases::Driving", "UseCases::Managing"]


def test_matrix_rows_are_the_21_use_cases(car):
    payload = view(car, "UseCaseRealizationMatrix")
    rows = {k for k, e in payload["semantic"].items() if e["kind"] == "useCase"}
    assert rows == {uc_id(n) for n in LANES}
    assert len(rows) == 21
    # 19 leaves are in scope; Drive and Park are composites reached through their includes.
    assert set(payload["realization"]["inScope"]) == {uc_id(n) for n in LANES if n not in COMPOSITE}


def test_matrix_columns_are_the_25_function_nodes(car):
    payload = view(car, "UseCaseRealizationMatrix")
    nodes = payload["matrixColumns"]["nodes"]
    assert len(nodes) == 25
    # Every node serves some use case, so the columns are exactly the nodes of the lanes.
    assert {n["id"] for n in nodes} == {f"Functions::{n}" for lanes in LANES.values() for n in lanes}
    for n in nodes:
        assert n["functionId"] == n["id"].rsplit("::", 1)[0]


def test_matrix_has_one_cell_per_pair_of_the_frozen_set(car):
    payload = view(car, "UseCaseRealizationMatrix")
    cells = {uc: set(info["nodes"]) for uc, info in payload["realization"]["useCases"].items()}
    assert {uc: cells[uc] for uc in (uc_id(n) for n in LANES)} == {
        uc_id(n): set(lane_nodes(n)) for n in LANES
    }


def test_matrix_has_no_unmarked_system_step(car):
    payload = view(car, "UseCaseRealizationMatrix")
    assert payload["realization"]["findings"] == []
    assert not any(f["code"] == "unrealized-system-step" for f in payload["realization"]["findings"])


# -- step 16: the realization chains ---------------------------------------------------------

# Columns of the chain views, frozen from derive_realization on the model of phase A. The plan
# names the function of the cluster "DriverInformation"; it is DriverFeedback (decision B3),
# and driverInformation is its function node.
CHAINS = {
    "StartVehicleChainView": {
        "useCase": ["Driving::StartVehicle"],
        "function": ["Functions::Security", "Functions::DriverFeedback"],
        "node": [
            "Functions::Security::authenticate",
            "Functions::Security::immobilizer",
            "Functions::Security::powerControl",
            "Functions::DriverFeedback::driverInformation",
        ],
        "part": ["LogicalArchitecture::Car::vehicleController", "LogicalArchitecture::Car::instrumentCluster"],
    },
    "BrakeChainView": {
        "useCase": ["Driving::Brake"],
        "function": ["Functions::SpeedControl", "Functions::Lighting"],
        "node": [
            "Functions::SpeedControl::torqueArbitration",
            "Functions::SpeedControl::regenBlending",
            "Functions::SpeedControl::frictionBraking",
            "Functions::Lighting::indicatorControl",
            "Functions::Lighting::lampDrive",
        ],
        "part": [
            "LogicalArchitecture::Car::driveController",
            "LogicalArchitecture::Car::bodyController",
            "LogicalArchitecture::Car::frictionBrakes",
            "LogicalArchitecture::Car::lamps",
        ],
    },
    "SecurityChainView": {
        "useCase": [
            "Driving::StartVehicle", "Driving::StopVehicle", "Driving::Drive", "Driving::Park",
            "Managing::Unlock", "Managing::Lock", "Managing::OpenDoor", "Managing::CloseDoor",
            "Managing::OpenWindow", "Managing::CloseWindow",
        ],
        "function": ["Functions::Security"],
        "node": [
            f"Functions::Security::{n}"
            for n in ("authenticate", "immobilizer", "powerControl", "wakeUp", "lockControl", "doorControl", "windowControl")
        ],
        "part": ["LogicalArchitecture::Car::vehicleController", "LogicalArchitecture::Car::bodyController"],
    },
}


@pytest.mark.parametrize("name", CHAINS)
def test_chain_view_draws_the_realization_chain(car, name):
    payload = view(car, name)
    assert payload["diagramMode"] == "realizationChain"
    assert payload.get("modeError") is None


@pytest.mark.parametrize("name", CHAINS)
def test_chain_columns_are_the_frozen_ones(car, name):
    roles: dict[str, set[str]] = {}
    for eid, role in view(car, name)["chainRoles"].items():
        roles.setdefault(role, set()).add(eid)
    expected = {role: {i if role != "useCase" else f"UseCases::{i}" for i in ids} for role, ids in CHAINS[name].items()}
    assert roles == expected


def test_start_vehicle_chain_edges(car):
    edges = {(e["source"], e["target"], e["kind"]) for e in view(car, "StartVehicleChainView")["chainEdges"]}
    uc = "UseCases::Driving::StartVehicle"
    vc, ic = "LogicalArchitecture::Car::vehicleController", "LogicalArchitecture::Car::instrumentCluster"
    assert edges == {
        ("Functions::Security", uc, "refine"),
        ("Functions::DriverFeedback", uc, "refine"),
        *(("Functions::Security", f"Functions::Security::{n}", "owns") for n in ("authenticate", "immobilizer", "powerControl")),
        ("Functions::DriverFeedback", "Functions::DriverFeedback::driverInformation", "owns"),
        *((f"Functions::Security::{n}", vc, "allocate") for n in ("authenticate", "immobilizer", "powerControl")),
        ("Functions::DriverFeedback::driverInformation", ic, "allocate"),
    }



# -- step 17: the white-box activity of every use case ----------------------------------------

from test_electric_car_realization import REALIZATION  # noqa: E402  (the frozen step table)

INCLUDED = {
    "Drive": ["StartVehicle", "ChangeGear", "Accelerate", "TurnLeft", "TurnRight", "Brake"],
    "Park": ["StopVehicle", "Lock"],
}


def realization_view(name: str) -> str:
    return f"{name}RealizationView"


def test_every_use_case_has_a_realization_view(car):
    for name in LANES:
        meta = view(car, realization_view(name))["view"]
        assert meta["typeRef"] == "ActionFlowView", name
        assert meta["rootArtifactId"] == uc_id(name), name
    # Exactly one per use case, none for anything else.
    source = (ROOT / "functions" / "functions.sysml").read_text(encoding="utf-8")
    declared = re.findall(r"view (\w+RealizationView) : ActionFlowView", source)
    assert sorted(declared) == sorted(realization_view(n) for n in LANES)


@pytest.mark.parametrize("name", list(LANES))
def test_realization_view_is_the_white_box_activity(car, name):
    payload = view(car, realization_view(name))
    assert payload["diagramMode"] == "useCaseRealization"
    assert payload.get("modeError") is None
    assert payload["exposeRootIds"] == [uc_id(name)]


@pytest.mark.parametrize("name", [n for n in LANES if n not in COMPOSITE])
def test_realization_view_has_the_table_rows_and_no_unrealized_step(car, name):
    real = view(car, realization_view(name))["flowRealization"]
    assert real["inScope"] is True
    assert real["unrealizedSteps"] == []
    uc = uc_id(name)
    assert real["stepRealizers"] == {
        f"{uc}::{step}": realizers for step, realizers in REALIZATION[name].items()
    }


@pytest.mark.parametrize("name", list(LANES))
def test_realization_view_lanes_are_the_frozen_ones(car, name):
    payload = view(car, realization_view(name))
    assert payload["laneTargets"] == {k: [v] for k, v in lane_nodes(name).items()}


def test_start_vehicle_lanes(car):
    """Plan step 17, test 3: the nodes of StartVehicle and the parts they sit on."""
    payload = view(car, "StartVehicleRealizationView")
    vc, ic = "LogicalArchitecture::Car::vehicleController", "LogicalArchitecture::Car::instrumentCluster"
    assert payload["laneTargets"] == {
        "Functions::Security::powerControl": [vc],
        "Functions::Security::authenticate": [vc],
        "Functions::Security::immobilizer": [vc],
        "Functions::DriverFeedback::driverInformation": [ic],
    }
    real = payload["flowRealization"]
    assert real["actorSteps"] == {"UseCases::Driving::StartVehicle::pressStart": "UseCases::Driving::StartVehicle::Driver"}


@pytest.mark.parametrize("name", list(INCLUDED))
def test_composite_realization_view_calls_the_included_use_cases(car, name):
    calls = view(car, realization_view(name))["flowRealization"]["calls"]
    assert [c["calledUseCaseId"] for c in calls] == [uc_id(n) for n in INCLUDED[name]]
    # A call leads on to the realization view of the use case it calls.
    assert [c["viewId"] for c in calls] == [f"{FT}::{realization_view(n)}" for n in INCLUDED[name]]


def test_the_new_views_have_no_layout_file_of_their_own():
    """Plan 1 B12: the lane order is saved only when a user changes it."""
    saved = {p.stem for p in (ROOT / "views").glob("*.json")}
    new = {"UseCaseRealizationMatrix", *CHAINS, *(realization_view(n) for n in LANES)}
    assert saved & new == set()
