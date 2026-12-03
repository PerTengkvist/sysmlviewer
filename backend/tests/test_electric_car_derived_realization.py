"""The electric car's function and entity traceability follows from the step links alone.

Plan 2 phase B: failure impact and the dependency tree read the derived chain, so the
explicit `#refine` links from functions and functional entities to use cases are not
needed. The chain is compared with a copy of the model that declares them explicitly
(synthesized from the derivation, in the derivation's own order), list for list, so a
change in the order of causes (R2) cannot pass unnoticed.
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


def _explicit_block(elements) -> str:
    """`#refine` links from every function and entity the derivation reaches, as source text."""
    real = derive_realization(elements)
    lines = []
    for reached in (real.uc_functions, real.uc_nodes):
        for uc, ids in reached.items():
            own = [i for i in ids if i not in real.via_include.get(uc, ())]
            lines += [f"  #refine dependency from {i} to {uc};\n" for i in own]
    return "".join(lines)


def _strip(o):
    if isinstance(o, dict):
        return {k: _strip(v) for k, v in o.items() if k != "relationId"}
    if isinstance(o, list):
        return [_strip(x) for x in o]
    return o


def _snapshot(elements):
    graph = build_impact_graph(elements)
    # Only the climb: the links themselves are elements below their ends and use up the
    # tree's node budget, so the subtrees of an explicit model are not comparable.
    climbs = {
        eid: _strip(build_dependency_tree(elements, eid)["up"])
        for eid, el in elements.items() if el.kind.value != "dependency"
    }
    return graph.nodes, [(k, list(v)) for k, v in graph.inputs.items()], graph.parent, graph.warnings, climbs


def test_explicit_links_added_to_the_step_links_change_nothing(committed):
    """Declaring what the derivation already gives is invisible: graph (inputs in order) and
    the climb of every element are the same."""
    block = _explicit_block(committed)
    assert block.count("#refine") > 80
    assert _snapshot(_parse(block)) == _snapshot(committed)


# -- phase B against phase A ---------------------------------------------------------------
#
# Removing the explicit function and entity links must leave failure impact and FMEA byte for
# byte as they were (checked against the committed reports in test_fmea_outputs and
# test_failure_golden). The dependency tree is frozen here: per element the climb and an
# order-insensitive digest of the tree below, both as the explicit-link model gave them.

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
    "Functions::Security::doorControl": 3,
    "Functions::Security::doorControl::perform_cabinAccessFlow_readDoorHandle": 3,
    "Functions::Security::doorControl::perform_cabinAccessFlow_releaseDoor": 3,
    "Functions::Security::doorControl::perform_cabinAccessFlow_closeDoor": 3,
    "Functions::Security::doorControl::perform_cabinAccessFlow_keepDoorAjar": 3,
    "Functions::Security::doorControl::perform_lockFlow_checkDoorsClosed": 3,
}


def own_ids(ids):
    return [e for e in ids if not e.startswith("FunctionTraceability::dep")]


def _digest(node) -> str:
    lines: list[str] = []

    def walk(n, depth):
        lines.append(f"{depth}|{n['id']}|{n['label']}|{n['alternatives']}|{n['repeated']}|{n['truncated']}")
        for c in n["children"]:
            walk(c, depth + 1)

    walk(node, 0)
    return hashlib.sha1("\n".join(sorted(lines)).encode()).hexdigest()[:12]


def test_dependency_trees_equal_phase_a_but_for_one_climb(committed):
    climbs, digests = {}, {}
    for eid in own_ids(committed):
        tree = build_dependency_tree(committed, eid)
        climbs[eid] = _strip([[n["id"], n["label"]] for n in tree["up"]])
        digests[eid] = _digest(tree["down"])
    # A dependency's id is its position in the package, so the links are not comparable by id.
    assert set(own_ids(committed)) == set(own_ids(FROZEN["up"]))
    expected = {e: FROZEN["up"][e] for e in own_ids(committed)}
    for eid, n in APPROVED_CLIMBS.items():
        old = expected[eid]
        assert old[0][0] == "Requirements::Comfort", eid
        expected[eid] = LOCK_CLIMB + old[n:]
    assert climbs == {e: expected[e] for e in climbs}
    assert digests == {e: FROZEN["down"][e] for e in digests}
