"""The electric car's function and entity traceability follows from the step links alone.

Plan 2 phase B: failure impact and the dependency tree read the derived chain, so the
explicit `#refine` links from functions and functional entities to use cases are not
needed. The chain is compared with a copy of the model that declares them explicitly
(synthesized from the derivation, in the derivation's own order), list for list, so a
change in the order of causes (R2) cannot pass unnoticed.
"""

from __future__ import annotations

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
