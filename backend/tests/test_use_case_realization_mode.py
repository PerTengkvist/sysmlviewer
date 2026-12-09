"""ActionFlowView on a use case: diagramMode useCaseRealization (white-box activity)."""

from __future__ import annotations

import shutil
from pathlib import Path

from fastapi.testclient import TestClient

from adapters.api.app import create_app
from domain.diagram_mode import expected_root_kinds, resolve_diagram_mode
from domain.models import ArtifactKind, SemanticElement, ViewDef
from helpers import add_content_file, api_url, open_example_copy

PROBE = (Path(__file__).parent / "fixtures" / "realization_probe.sysml").read_text(
    encoding="utf-8"
)
EXTRA = """
  package Nested { package Deep {
    use case def Own { action only; action unlinked; first start; then only; then unlinked; then done; }
  } }
  package Mixed {
    part def Fn { part n { perform flow.s1; perform flow.s2; } action flow { action s1; action s2; first start; then s1; then s2; then done; } }
    use case def Uc { actor A { perform a1; } action a1; action sys; action later; }
    #refine dependency from Mixed::Fn::flow::s1 to Mixed::Uc::sys;
    #refine dependency from Mixed::Fn::flow::s2 to Mixed::Uc::sys;
    use case def Ex { action e1; }
    #refine dependency from Mixed::Fn::n to Mixed::Ex;
  }
  allocate Mixed::Fn::n to L::vc;
  package Act {
    part def Fa { part n { perform flow.read; } action flow { action read; } }
    use case def Uc { actor Driver { perform press; } action press; }
    #refine dependency from Act::Fa::flow::read to Act::Uc::press;
  }
  allocate Act::Fa::n to L::bc;
"""
VIEWS = """\
package FlowViews {
  view StartFlow : ActionFlowView { expose RealizationProbe::UC::Start; }
  view UnlockFlow : ActionFlowView { expose RealizationProbe::UC::Unlock; }
  view LockFlow : ActionFlowView { expose RealizationProbe::UC::Lock; }
  view DriveFlow : ActionFlowView { expose RealizationProbe::UC::Drive; }
  view SecurityFlow : ActionFlowView { expose RealizationProbe::F::Security::startFlow; }
  view MixedFlow : ActionFlowView { expose RealizationProbe::Mixed::Uc; }
  view MixedExpose : ActionFlowView { expose RealizationProbe::UC::Lock; expose RealizationProbe::F::Security::startFlow; }
  view FlowFirst : ActionFlowView { expose RealizationProbe::F::Security::startFlow; expose RealizationProbe::UC::Lock; }
  view ZWithActor : ActionFlowView { expose RealizationProbe::UC::Start; expose RealizationProbe::UC::Start::Driver; }
  view ZActorFirst : ActionFlowView { expose RealizationProbe::UC::Start::Driver; expose RealizationProbe::UC::Start; }
  view ZOnlyParts : ActionFlowView { expose RealizationProbe::UC::Start; filter @SysML::PartUsage; }
  view ZKeepsUseCase : ActionFlowView { expose RealizationProbe::UC::Start; filter @SysML::ActionUsage; }
  view ActFlow : ActionFlowView { expose RealizationProbe::Act::Uc; }
  view ExFlow : ActionFlowView { expose RealizationProbe::Mixed::Ex; }
  view OwnFlow : ActionFlowView { expose RealizationProbe::Nested::Deep::Own; }
}
"""

P = "RealizationProbe"
START = f"{P}::UC::Start"
UNLOCK = f"{P}::UC::Unlock"
DRIVE = f"{P}::UC::Drive"
SEC = f"{P}::F::Security"
FLOW = f"{SEC}::startFlow"
AUTH, IMMO, LOCKS = f"{SEC}::auth", f"{SEC}::immo", f"{SEC}::locks"
VC, BC = f"{P}::L::vc", f"{P}::L::bc"
DRIVER = f"{START}::Driver"


def _model() -> str:
    return PROBE.rstrip().removesuffix("}") + EXTRA + "}\n"


def _client(tmp_path: Path, *, levels: int | None = None) -> tuple[TestClient, str]:
    client = TestClient(create_app(data_dir=tmp_path))
    pid = client.post(api_url("/projects"), json={"name": "C"}).json()["id"]
    add_content_file(client, pid, tmp_path, "probe.sysml", _model())
    add_content_file(client, pid, tmp_path, "views.sysml", VIEWS)
    return client, pid


def _view(client: TestClient, pid: str, name: str, levels: int = 2) -> dict:
    res = client.get(
        api_url(f"/projects/{pid}/views/FlowViews::{name}?levels={levels}")
    )
    assert res.status_code == 200, res.text
    return res.json()


def test_action_flow_on_action_unchanged(tmp_path: Path):
    action = SemanticElement(id="P::A", kind=ArtifactKind.ACTION, name="A")
    view = ViewDef(id="v", name="v", root_artifact_id="P::A", type_ref="ActionFlowView")
    assert resolve_diagram_mode(view, action, {ArtifactKind.ACTION}) == "actionFlow"
    assert expected_root_kinds("actionFlow") == {ArtifactKind.ACTION}
    client, pid = _client(tmp_path)
    payload = _view(client, pid, "SecurityFlow")
    assert payload["diagramMode"] == "actionFlow"
    assert payload.get("modeError") is None
    # Exactly the keys an action flow had before this mode existed.
    assert set(payload) == {
        "autoLayoutEdgeKinds", "diagramMode", "exposeControlsDepth", "exposeKinds",
        "exposeRootIds", "hasViewLayout", "hierarchicalLevels", "hierarchicalLevelsOverride",
        "layoutScopes", "menus", "performers", "realizationMatrix", "semantic", "sequenceLayout", "subdiagrams",
        "view", "viewFilters", "visualization",
    }
    assert payload["performers"] == {f"{FLOW}::checkKeyInCabin": [AUTH],
                                     f"{FLOW}::releaseImmobilizer": [IMMO],
                                     f"{FLOW}::logStart": [IMMO]}


def test_action_flow_on_use_case_is_realization(tmp_path: Path):
    uc = SemanticElement(id="P::U", kind=ArtifactKind.USE_CASE, name="U")
    view = ViewDef(id="v", name="v", root_artifact_id="P::U", type_ref="ActionFlowView")
    assert resolve_diagram_mode(view, uc, {ArtifactKind.USE_CASE}) == "useCaseRealization"
    # A use case together with an action stays an action flow.
    both = {ArtifactKind.USE_CASE, ArtifactKind.ACTION}
    assert resolve_diagram_mode(view, uc, both) == "actionFlow"
    assert expected_root_kinds("useCaseRealization") == {ArtifactKind.USE_CASE}
    client, pid = _client(tmp_path)
    payload = _view(client, pid, "StartFlow")
    assert payload["diagramMode"] == "useCaseRealization"
    assert payload.get("modeError") is None


def test_mode_follows_all_exposes_not_only_the_first(tmp_path: Path):
    client, pid = _client(tmp_path)
    # A use case together with an action: an action flow, whichever comes first.
    assert _view(client, pid, "MixedExpose")["diagramMode"] == "actionFlow"
    assert _view(client, pid, "FlowFirst")["diagramMode"] == "actionFlow"


def test_payload_carries_the_use_case_and_its_realization(tmp_path: Path):
    client, pid = _client(tmp_path)
    payload = _view(client, pid, "StartFlow")
    sem = payload["semantic"]
    for step in ("pressStart", "checkKey", "showReady", "askForBrake", "start", "done", "succ1"):
        assert f"{START}::{step}" in sem
    assert DRIVER in sem and f"{DRIVER}::perform_pressStart" in sem
    # The realizers, their flow with the successions, the performers and the parts.
    for eid in (
        f"{FLOW}::checkKeyInCabin", f"{FLOW}::releaseImmobilizer", FLOW, f"{FLOW}::succ2",
        SEC, AUTH, IMMO, VC,
    ):
        assert eid in sem, eid
    # Nothing of the unrelated flow or of the other use cases.
    assert UNLOCK not in sem and f"{SEC}::unlockFlow" not in sem and LOCKS not in sem and BC not in sem

    real = payload["flowRealization"]
    assert real["useCaseId"] == START
    assert real["inScope"] is True
    assert real["actors"] == [DRIVER]
    assert real["actorSteps"] == {f"{START}::pressStart": DRIVER}
    assert real["systemSteps"] == [f"{START}::{s}" for s in ("checkKey", "showReady", "askForBrake")]
    assert real["stepRealizers"] == {
        f"{START}::checkKey": [f"{FLOW}::checkKeyInCabin"],
        f"{START}::showReady": [f"{FLOW}::releaseImmobilizer"],
    }
    assert real["unrealizedSteps"] == [f"{START}::askForBrake"]
    assert real["coarseSteps"] == {}
    assert real["realizerNodes"] == {
        f"{FLOW}::checkKeyInCabin": [AUTH],
        f"{FLOW}::releaseImmobilizer": [IMMO],
    }
    assert real["nodeFunctions"] == {AUTH: [SEC], IMMO: [SEC]}
    assert real["realizerFunctions"] == {
        f"{FLOW}::checkKeyInCabin": SEC,
        f"{FLOW}::releaseImmobilizer": SEC,
    }
    assert real["calls"] == []
    assert payload["laneTargets"] == {AUTH: [VC], IMMO: [VC]}
    labels = payload["realizationLabels"]
    assert labels[DRIVER] == "Driver" and labels[AUTH] == "auth" and labels[VC] == "vc"
    assert labels[SEC] == "Security"


def test_coarse_and_unrealized_steps(tmp_path: Path):
    client, pid = _client(tmp_path)
    unlock = _view(client, pid, "UnlockFlow")["flowRealization"]
    # unlockFlow refines the whole use case: the system step is realized coarsely.
    assert unlock["coarseSteps"] == {f"{UNLOCK}::unlockDoors": [f"{SEC}::unlockFlow"]}
    assert unlock["stepRealizers"] == {}
    assert unlock["unrealizedSteps"] == []  # no step link: not in scope (opt-in)
    assert unlock["inScope"] is False
    assert unlock["realizerNodes"] == {f"{SEC}::unlockFlow": [LOCKS]}
    lock = _view(client, pid, "LockFlow")["flowRealization"]
    assert lock["coarseSteps"] == {} and lock["unrealizedSteps"] == []
    assert lock["systemSteps"] == [f"{P}::UC::Lock::lockDoors"]


def test_nodes_and_parts_reached_only_through_their_function_are_projected(tmp_path: Path):
    """Security refines Lock as a whole: its nodes and their parts get lanes, as in the matrix."""
    client, pid = _client(tmp_path)
    lock = _view(client, pid, "LockFlow")
    real = lock["flowRealization"]
    assert real["functionNodes"] == {AUTH: SEC, IMMO: SEC, LOCKS: SEC}
    assert real["functionParts"] == {VC: SEC, BC: SEC}
    assert lock["laneTargets"] == {AUTH: [VC], IMMO: [VC], LOCKS: [BC]}
    for eid in (AUTH, IMMO, LOCKS, VC, BC, SEC):
        assert eid in lock["semantic"], eid
    # A use case with step links of its own has nothing projected.
    start = _view(client, pid, "StartFlow")["flowRealization"]
    assert start["functionNodes"] == {} and start["functionParts"] == {}
    # The same projection as the realization endpoint (and so the matrix and Details).
    api = client.get(api_url(f"/projects/{pid}/realization")).json()["useCases"][f"{P}::UC::Lock"]
    assert real["functionNodes"] == api["functionNodes"]
    assert real["functionParts"] == api["functionParts"]


def test_a_node_that_refines_the_use_case_itself_has_a_lane_without_steps(tmp_path: Path):
    """The electric car form: function nodes refine the use case, no step link."""
    client, pid = _client(tmp_path)
    ex = _view(client, pid, "ExFlow")
    real = ex["flowRealization"]
    node = f"{P}::Mixed::Fn::n"
    assert real["explicitNodes"] == {node: "explicit"}
    assert real["explicitParts"] == {VC: "explicit"}
    assert real["nodeFunctions"] == {node: [f"{P}::Mixed::Fn"]}  # the frame of its lane
    assert ex["laneTargets"] == {node: [VC]}
    for eid in (node, VC, f"{P}::Mixed::Fn"):
        assert eid in ex["semantic"], eid
    # Not twice: a node reached through a step stays a step lane.
    start = _view(client, pid, "StartFlow")["flowRealization"]
    assert start["explicitNodes"] == {} and start["explicitParts"] == {}
    # The same sets as the realization endpoint, which the matrix, the chain and Details read.
    api = client.get(api_url(f"/projects/{pid}/realization")).json()["useCases"][f"{P}::Mixed::Ex"]
    assert set(api["nodes"]) == set(real["explicitNodes"])
    assert set(api["parts"]) == set(real["explicitParts"])


def test_two_function_steps_realize_one_step(tmp_path: Path):
    client, pid = _client(tmp_path)
    mixed = _view(client, pid, "MixedFlow")
    real = mixed["flowRealization"]
    fn = f"{P}::Mixed::Fn"
    assert real["stepRealizers"] == {
        f"{P}::Mixed::Uc::sys": [f"{fn}::flow::s1", f"{fn}::flow::s2"]
    }
    assert real["unrealizedSteps"] == [f"{P}::Mixed::Uc::later"]
    assert f"{fn}::flow::succ2" in mixed["semantic"]


def test_a_function_step_that_refines_an_actor_step_is_a_step_realizer(tmp_path: Path):
    client, pid = _client(tmp_path)
    act = _view(client, pid, "ActFlow")
    real = act["flowRealization"]
    uc, fa = f"{P}::Act::Uc", f"{P}::Act::Fa"
    read, node = f"{fa}::flow::read", f"{fa}::n"
    assert real["actorSteps"] == {f"{uc}::press": f"{uc}::Driver"}
    assert real["stepRealizers"] == {f"{uc}::press": [read]}
    assert real["unrealizedSteps"] == []  # an actor step is never unrealized
    assert real["realizerNodes"] == {read: [node]}
    assert real["realizerFunctions"] == {read: fa}
    assert real["nodeFunctions"] == {node: [fa]}
    assert real["explicitNodes"] == {}  # reached through a step, not an empty lane
    assert act["laneTargets"] == {node: [BC]}
    for eid in (read, f"{fa}::flow", node, fa, BC):
        assert eid in act["semantic"], eid
    api = client.get(api_url(f"/projects/{pid}/realization")).json()["useCases"][uc]
    assert node in api["nodes"]


def test_composite_use_case_has_call_nodes(tmp_path: Path):
    client, pid = _client(tmp_path)
    payload = _view(client, pid, "DriveFlow")
    assert payload["diagramMode"] == "useCaseRealization"
    calls = payload["flowRealization"]["calls"]
    # viewId: the view to open for a call, the activity view of the called use case first.
    assert calls == [
        {"id": f"{DRIVE}::include_Start", "calledUseCaseId": START, "viewId": "FlowViews::StartFlow"},
        {"id": f"{DRIVE}::include_Unlock", "calledUseCaseId": UNLOCK, "viewId": "FlowViews::UnlockFlow"},
    ]
    for call in calls:
        assert call["id"] in payload["semantic"]
        assert call["calledUseCaseId"] in payload["semantic"]
    assert payload["flowRealization"]["systemSteps"] == []


def test_a_call_opens_the_activity_view_before_other_views_and_none_when_there_is_none(tmp_path: Path):
    client = TestClient(create_app(data_dir=tmp_path))
    pid = client.post(api_url("/projects"), json={"name": "C"}).json()["id"]
    add_content_file(client, pid, tmp_path, "probe.sysml", _model())
    add_content_file(
        client, pid, tmp_path, "views.sysml",
        """package FlowViews {
  view StartChain : AllocationView { expose RealizationProbe::UC::Start; }
  view StartFlow : ActionFlowView { expose RealizationProbe::UC::Start; }
  view DriveFlow : ActionFlowView { expose RealizationProbe::UC::Drive; }
}
""",
    )
    calls = {c["calledUseCaseId"]: c["viewId"] for c in _view(client, pid, "DriveFlow")["flowRealization"]["calls"]}
    assert calls == {START: "FlowViews::StartFlow", UNLOCK: None}


def test_one_use_case_per_view(tmp_path: Path):
    client = TestClient(create_app(data_dir=tmp_path))
    pid = client.post(api_url("/projects"), json={"name": "C"}).json()["id"]
    add_content_file(client, pid, tmp_path, "probe.sysml", _model())
    add_content_file(
        client, pid, tmp_path, "views.sysml",
        "package FlowViews { view Two : ActionFlowView { expose RealizationProbe::UC::Start; "
        "expose RealizationProbe::UC::Lock; } }\n",
    )
    body = _view(client, pid, "Two")
    assert body["diagramMode"] == "useCaseRealization"
    assert "one use case" in body["modeError"]
    assert "flowRealization" not in body


def test_an_actor_along_with_the_use_case_is_not_a_second_use_case(tmp_path: Path):
    client, pid = _client(tmp_path)
    for name in ("ZWithActor", "ZActorFirst"):
        body = _view(client, pid, name)
        assert body["diagramMode"] == "useCaseRealization", name
        assert body.get("modeError") is None, name
        assert body["flowRealization"]["useCaseId"] == START


def test_the_view_filter_prunes_the_slice(tmp_path: Path):
    client, pid = _client(tmp_path)
    plain = _view(client, pid, "StartFlow")["flowRealization"]
    assert plain["systemSteps"] and plain["stepRealizers"]
    # A filter that keeps the actions keeps the use case flow, with what realizes it.
    kept = _view(client, pid, "ZKeepsUseCase")
    assert kept["diagramMode"] == "useCaseRealization"
    assert kept["flowRealization"]["systemSteps"] == plain["systemSteps"]
    # A filter that drops every action leaves no step and nothing that only a step reached.
    only = _view(client, pid, "ZOnlyParts")
    assert only["diagramMode"] == "useCaseRealization"
    real = only["flowRealization"]
    assert real["systemSteps"] == [] and real["actorSteps"] == {} and real["actors"] == []
    assert real["stepRealizers"] == {} and real["unrealizedSteps"] == []
    assert not any(f"{START}::{n}" in only["semantic"] for n in ("checkKey", "start", "done"))
    assert set(only["realizationLabels"]) <= set(only["semantic"])
    assert set(only["laneTargets"]) <= set(only["semantic"])


def test_unrealized_steps_are_the_findings_of_the_checks(tmp_path: Path):
    from domain.realization import UNREALIZED_SYSTEM_STEP, derive_realization
    from adapters.parser.subset_parser import SubsetSysmlParser
    from domain.models import SysmlFile

    elements = SubsetSysmlParser().parse_project(
        [SysmlFile(id="f.sysml", name="f", content=_model(), path="f.sysml")]
    ).elements
    flagged = {f.element_id for f in derive_realization(elements).findings if f.code == UNREALIZED_SYSTEM_STEP}
    client, pid = _client(tmp_path)
    shown = set()
    for name in ("StartFlow", "MixedFlow", "UnlockFlow", "LockFlow", "OwnFlow"):
        shown |= set(_view(client, pid, name)["flowRealization"]["unrealizedSteps"])
    assert shown == flagged and flagged


def test_content_does_not_depend_on_the_depth_setting(tmp_path: Path):
    client, pid = _client(tmp_path)
    for name in ("StartFlow", "OwnFlow", "DriveFlow"):
        shallow, deep = _view(client, pid, name, 1), _view(client, pid, name, 6)
        assert shallow["diagramMode"] == deep["diagramMode"] == "useCaseRealization"
        assert list(shallow["semantic"]) == list(deep["semantic"])
        assert shallow["flowRealization"] == deep["flowRealization"]
    nested = _view(client, pid, "OwnFlow", 1)
    assert f"{P}::Nested::Deep::Own::only" in nested["semantic"]
    assert nested["flowRealization"]["systemSteps"] == [
        f"{P}::Nested::Deep::Own::only", f"{P}::Nested::Deep::Own::unlinked",
    ]
    assert nested["flowRealization"]["unrealizedSteps"] == []  # not in scope


def test_nodes_carry_no_saved_position(tmp_path: Path):
    client, pid = _client(tmp_path)
    nodes = _view(client, pid, "StartFlow")["visualization"]["nodes"]
    assert all("x" not in n and "y" not in n for n in nodes.values())


def test_electric_car_copy_with_a_use_case_flow_is_reasonable(tmp_path: Path):
    """The car realizes StartVehicle step by step: every system step has its realizers."""
    src = Path(__file__).resolve().parents[2] / "examples" / "electric_car"
    ws = tmp_path / "ec"
    shutil.copytree(src, ws)
    (ws / "flow_views.sysml").write_text(
        "package CarFlows {\n"
        "  view StartFlow : ActionFlowView { expose UseCases::Driving::StartVehicle; }\n"
        "  view SecurityFlow : ActionFlowView { expose Functions::Security::securityFlow; }\n}\n",
        encoding="utf-8",
    )
    client = TestClient(create_app(workspace=ws))
    project = client.get(api_url("/session")).json()["project"]
    start = client.get(api_url(f"/projects/{project['id']}/views/CarFlows::StartFlow")).json()
    assert start["diagramMode"] == "useCaseRealization"
    assert start.get("modeError") is None
    real = start["flowRealization"]
    assert real["useCaseId"] == "UseCases::Driving::StartVehicle"
    uc = "UseCases::Driving::StartVehicle"
    # The system steps, and readStartRequest that realizes the actor step pressStart.
    sec, fb = "Functions::Security::startFlow", "Functions::DriverFeedback::powerModeFlow"
    assert real["stepRealizers"] == {
        f"{uc}::pressStart": [f"{sec}::readStartRequest"],
        f"{uc}::checkKey": [f"{sec}::checkKeyInCabin"],
        f"{uc}::showReady": [
            f"{sec}::releaseImmobilizer",
            f"{fb}::showPowerMode",
            f"{sec}::switchOnHighVoltage",
            f"{sec}::enableDrive",
        ],
        f"{uc}::rejectKey": [f"{fb}::showPrompt", f"{sec}::refuseStart"],
        f"{uc}::askForBrake": [f"{fb}::showPrompt", f"{sec}::refuseStart"],
    }
    assert real["unrealizedSteps"] == []
    assert real["inScope"] is True
    # Every node and part the endpoint (matrix, chain, Details) gives the use case has a lane.
    api = client.get(api_url(f"/projects/{project['id']}/realization")).json()["useCases"][
        "UseCases::Driving::StartVehicle"
    ]
    assert api["nodes"] or api["functionNodes"], "the car refines StartVehicle with nodes"
    lanes = set(real["explicitNodes"]) | set(real["functionNodes"]) | {
        n for ns in real["realizerNodes"].values() for n in ns
    }
    assert set(api["nodes"]) | set(api["functionNodes"]) <= lanes
    parts = set(real["explicitParts"]) | set(real["functionParts"])
    assert set(api["parts"]) | set(api["functionParts"]) <= parts | {
        p for ps in start["laneTargets"].values() for p in ps
    }
    for node in lanes:
        assert node in start["semantic"]
    security = client.get(api_url(f"/projects/{project['id']}/views/CarFlows::SecurityFlow")).json()
    assert security["diagramMode"] == "actionFlow"


def test_what_a_composite_has_only_through_include_is_not_explicit(tmp_path: Path):
    """Drive includes Start and Unlock: their nodes and parts are `included*`, never `explicit*`."""
    client, pid = _client(tmp_path)
    real = _view(client, pid, "DriveFlow")["flowRealization"]
    assert real["explicitNodes"] == {} and real["explicitParts"] == {}
    assert real["includedNodes"], "the nodes of the included use cases still get lanes"
    assert set(real["includedNodes"]) == {AUTH, IMMO, LOCKS}
    assert real["includedNodes"][AUTH] == [START]
    assert real["includedNodes"][LOCKS] == [UNLOCK]
    assert set(real["includedParts"]) == {VC, BC}
    assert real["includedParts"][VC] == [START]
    # A node of the included use case stays what it is there: explicit or step reached.
    assert _view(client, pid, "MixedFlow")["flowRealization"]["includedNodes"] == {}


def test_a_node_that_is_explicit_and_included_stays_explicit(tmp_path: Path):
    client = TestClient(create_app(data_dir=tmp_path))
    pid = client.post(api_url("/projects"), json={"name": "C"}).json()["id"]
    model = _model().rstrip().removesuffix("}") + """
  package Both {
    part def Fn { part n { perform flow.s1; } action flow { action s1; first start; then s1; then done; } }
    use case def Inner { action x; }
    use case def Outer { include use case Inner; }
    #refine dependency from Both::Fn::n to Both::Inner;
    #refine dependency from Both::Fn::n to Both::Outer;
  }
}
"""
    add_content_file(client, pid, tmp_path, "probe.sysml", model)
    add_content_file(
        client, pid, tmp_path, "views.sysml",
        "package FlowViews { view BothFlow : ActionFlowView { expose RealizationProbe::Both::Outer; } }\n",
    )
    real = _view(client, pid, "BothFlow")["flowRealization"]
    node = f"{P}::Both::Fn::n"
    assert real["explicitNodes"] == {node: "explicit"}
    assert real["includedNodes"] == {}


def test_electric_car_drive_and_park_realize_only_through_include(tmp_path: Path):
    src = Path(__file__).resolve().parents[2] / "examples" / "electric_car"
    open_example_copy(src, tmp_path)
    client = TestClient(create_app(workspace=tmp_path / "electric_car"))
    project = client.get(api_url("/session")).json()["project"]
    expected = {
        "Drive": {"StartVehicle", "ChangeGear", "Accelerate", "TurnLeft", "TurnRight", "Brake"},
        "Park": {"StopVehicle", "Lock"},
    }
    for name, included in expected.items():
        payload = client.get(
            api_url(f"/projects/{project['id']}/views/FunctionTraceability::{name}RealizationView")
        ).json()
        real = payload["flowRealization"]
        assert real["explicitNodes"] == {} and real["explicitParts"] == {}, name
        assert real["includedNodes"], name
        named = {u.split("::")[-1] for us in real["includedNodes"].values() for u in us}
        assert named <= included and named, name
        for node in real["includedNodes"]:
            assert node in payload["semantic"]
        # Everything the endpoint gives the use case has a lane, none of it called explicit.
        uc = f"UseCases::Driving::{name}"
        api = client.get(api_url(f"/projects/{project['id']}/realization")).json()["useCases"][uc]
        lanes = (
            set(real["explicitNodes"]) | set(real["includedNodes"]) | set(real["functionNodes"])
            | {n for ns in real["realizerNodes"].values() for n in ns}
        )
        assert api["nodes"] or api["functionNodes"], name
        assert set(api["nodes"]) | set(api["functionNodes"]) <= lanes, name
        parts = (
            set(real["explicitParts"]) | set(real["includedParts"]) | set(real["functionParts"])
            | {p for ps in payload["laneTargets"].values() for p in ps}
        )
        assert set(api["parts"]) | set(api["functionParts"]) <= parts, name


_INC = """
  package Inc {
    part def Fn { part n { perform flow.s1; } part m { perform flow.s2; }
      action flow { action s1; action s2; first start; then s1; then s2; then done; } }
    use case def E { action e1; }
    use case def C { action c1; }
    use case def G { include use case E; then perform C; }
    #refine dependency from Inc::Fn::n to Inc::E;
    #refine dependency from Inc::Fn::n to Inc::C;
    use case def A { include use case B; }
    use case def B { include use case Cc; }
    use case def Cc { action c; }
    #refine dependency from Inc::Fn::m to Inc::Cc;
  }
"""
_INC_VIEWS = """package IncViews {
  view GFlow : ActionFlowView { expose RealizationProbe::Inc::G; }
  view AFlow : ActionFlowView { expose RealizationProbe::Inc::A; }
  view AParts : ActionFlowView { expose RealizationProbe::Inc::A; filter @SysML::PartUsage; }
}
"""


def _inc_view(tmp_path: Path, name: str) -> dict:
    client = TestClient(create_app(data_dir=tmp_path))
    pid = client.post(api_url("/projects"), json={"name": "C"}).json()["id"]
    add_content_file(client, pid, tmp_path, "probe.sysml", _model().rstrip().removesuffix("}") + _INC + "}\n")
    add_content_file(client, pid, tmp_path, "views.sysml", _INC_VIEWS)
    res = client.get(api_url(f"/projects/{pid}/views/IncViews::{name}?levels=2"))
    assert res.status_code == 200, res.text
    return res.json()


def test_a_perform_call_is_not_named_as_an_included_use_case(tmp_path: Path):
    real = _inc_view(tmp_path, "GFlow")["flowRealization"]
    assert real["includedNodes"] == {f"{P}::Inc::Fn::n": [f"{P}::Inc::E"]}


def test_nested_includes_name_the_direct_include(tmp_path: Path):
    real = _inc_view(tmp_path, "AFlow")["flowRealization"]
    assert real["includedNodes"] == {f"{P}::Inc::Fn::m": [f"{P}::Inc::B"]}


def test_a_filtered_view_keeps_the_included_use_cases_and_their_labels(tmp_path: Path):
    payload = _inc_view(tmp_path, "AParts")
    real = payload["flowRealization"]
    b = f"{P}::Inc::B"
    assert real["includedNodes"] == {f"{P}::Inc::Fn::m": [b]}
    assert payload["realizationLabels"][b]
