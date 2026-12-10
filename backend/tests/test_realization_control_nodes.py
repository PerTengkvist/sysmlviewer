"""Control nodes are not steps of a use case or a function flow (control-nodes plan, step 12)."""

from __future__ import annotations

from domain.control_nodes import NON_STEP_TYPES
from domain.models import ArtifactKind
from domain.realization import derive_realization
from domain.use_case_realization_view import build_realization_flow
from test_realization_derive import P, probe

CTL = f"{P}::Ctl"
UC = f"{CTL}::Uc"
FLOW = f"{CTL}::Fn::flow"

EXTRA = """
  package Ctl {
    part def Fn { part n { perform flow.s1; perform flow.s2; }
      action flow { action s1; action s2; first start; then fork f; then s1; then s2;
        first s1 then j; first s2 then j; join j; then merge m; then done; } }
    use case def Uc { actor A { perform a1; } action a1; action sys1; action sys2;
      first start; then a1; then fork f; then sys1; then sys2; first sys1 then j;
      first sys2 then j; join j; then merge m; then decide d; if ok then done; else m; }
    #refine dependency from Ctl::Fn::flow::s1 to Ctl::Uc::sys1;
    #refine dependency from Ctl::Fn::flow::s2 to Ctl::Uc::sys2;
  }
"""


def _real():
    sem = probe(EXTRA)
    return sem, derive_realization(sem)


def test_control_nodes_are_not_uc_steps():
    sem, r = _real()
    assert r.system_steps[UC] == [f"{UC}::sys1", f"{UC}::sys2"]
    assert not [f for f in r.findings if f.code == "unrealized-system-step" and CTL in f.element_id]


def test_control_nodes_in_function_flow_not_steps():
    sem, r = _real()
    assert not [f for f in r.findings if f.code == "untraced-function-step" and CTL in f.element_id]
    assert sem[f"{FLOW}::f"].type_ref == "fork"


def test_realization_flow_ships_control_nodes():
    sem, r = _real()
    flow = build_realization_flow(sem, r, UC)
    for name in ("f", "j", "m", "d"):
        assert f"{UC}::{name}" in flow.ids
    succs = {
        (sem[i].source_id, sem[i].target_id) for i in flow.ids
        if sem[i].kind == ArtifactKind.SUCCESSION
    }
    assert (f"{UC}::f", f"{UC}::sys1") in succs and (f"{UC}::sys1", f"{UC}::j") in succs


def test_non_step_types_are_the_markers_and_every_control_node():
    assert NON_STEP_TYPES == {"start", "done", "fork", "join", "merge", "decide", "decision",
                              "condition"}
