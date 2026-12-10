"""What the white-box activity of a use case (`ActionFlowView` on a use case) needs to draw.

`build_realization_flow` slices a `Realization` (domain/realization.py, which does all the
deriving) down to one use case and lists the model elements the client needs to draw it:

- the use case with its own steps, markers, control nodes (fork, join, merge, decide) and
  successions, its actors and the steps they perform, its subject and the use cases it
  includes (call nodes);
- for each step that a function step or flow realizes: the realizer, its flow (the
  successions give the order of the steps), the function and the function nodes that perform
  it, and the logical parts those nodes are allocated to;
- the function nodes and logical parts the use case reaches without a step: by a `#refine`
  from the node itself (`explicitNodes`, `explicitParts`, with their precision) or through a
  function that refines the use case as a whole (`functionNodes`, `functionParts`), or only
  through the use cases it includes (`includedNodes`, `includedParts`, with the included use
  cases they come from; never also explicit). They get lanes without steps. Explicit and
  included together are what the realization endpoint gives the use case, which the matrix,
  the chain and Details read.

Nothing is derived here beyond choosing what to show; the client only reads the slice.
Pure domain logic: no I/O.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from domain.models import ArtifactKind, SemanticElement, ViewDef
from domain.perform import is_perform, resolve_perform_target
from domain.realization import UNREALIZED_SYSTEM_STEP, Precision, Realization, function_ids
from domain.realization_labels import unambiguous_labels


@dataclass
class RealizationFlow:
    ids: list[str] = field(default_factory=list)  # semantic ids to send, unordered
    realization: dict[str, Any] = field(default_factory=dict)
    lane_targets: dict[str, list[str]] = field(default_factory=dict)  # node -> logical parts
    labels: dict[str, str] = field(default_factory=dict)

    def restricted_to(self, shown: set[str]) -> RealizationFlow:
        """The flow without what the view's filters hide (the slice, lane targets, labels)."""
        keep = lambda ids: [i for i in ids if i in shown]  # noqa: E731
        real = self.realization
        actor_steps = {s: a for s, a in real["actorSteps"].items() if s in shown and a in shown}
        coarse = {s: keep(rs) for s, rs in real["coarseSteps"].items() if s in shown}
        step_real = {s: keep(rs) for s, rs in real["stepRealizers"].items() if s in shown}
        sliced = dict(real)
        # Included use cases are named in lane tooltips even when the view hides them.
        referenced = {
            u
            for key in ("includedNodes", "includedParts")
            for k, us in real[key].items()
            if k in shown
            for u in us
        }
        sliced.update(
            actors=[a for a in real["actors"] if a in set(actor_steps.values())],
            actorSteps=actor_steps,
            systemSteps=keep(real["systemSteps"]),
            unrealizedSteps=keep(real["unrealizedSteps"]),
            coarseSteps={s: rs for s, rs in coarse.items() if rs},
            stepRealizers={s: rs for s, rs in step_real.items() if rs},
            realizerNodes={f: keep(ns) for f, ns in real["realizerNodes"].items() if f in shown},
            realizerFunctions={
                f: fn for f, fn in real["realizerFunctions"].items() if f in shown and fn in shown
            },
            nodeFunctions={
                n: keep(fns) for n, fns in real["nodeFunctions"].items() if n in shown
            },
            functionNodes={n: f for n, f in real["functionNodes"].items() if n in shown and f in shown},
            functionParts={p: f for p, f in real["functionParts"].items() if p in shown and f in shown},
            explicitNodes={n: x for n, x in real["explicitNodes"].items() if n in shown},
            explicitParts={p: x for p, x in real["explicitParts"].items() if p in shown},
            # The lists are references to use cases, not drawn elements: only the keys are filtered.
            includedNodes={n: us for n, us in real["includedNodes"].items() if n in shown},
            includedParts={p: us for p, us in real["includedParts"].items() if p in shown},
            calls=[c for c in real["calls"] if c["id"] in shown],
        )
        return RealizationFlow(
            ids=keep(self.ids),
            realization=sliced,
            lane_targets={n: keep(ps) for n, ps in self.lane_targets.items() if n in shown and keep(ps)},
            labels={i: label for i, label in self.labels.items() if i in shown or i in referenced},
        )


def _unique(items: list[str]) -> list[str]:
    return list(dict.fromkeys(items))


def _view_of(views: Sequence[ViewDef], use_case_id: str) -> str | None:
    """The view to open for a use case: its activity view, else the first view that exposes it."""
    exposing = [v for v in views if v.root_artifact_id == use_case_id]
    activity = [v for v in exposing if v.type_ref == "ActionFlowView"]
    chosen = (activity or exposing or [None])[0]
    return chosen.id if chosen else None


def _calls(
    semantic: Mapping[str, SemanticElement], uc: SemanticElement, views: Sequence[ViewDef]
) -> list[dict[str, str | None]]:
    """`then perform X;` and `include use case X;` where X is a use case, in declaration order."""
    calls: list[dict[str, str | None]] = []
    performed: set[str] = set()
    for cid in uc.children:
        el = semantic.get(cid)
        if el is None or el.kind != ArtifactKind.ACTION or not is_perform(el):
            continue
        target = el.perform_target_id
        if target not in semantic:
            target = resolve_perform_target(dict(semantic), el)
        if target and semantic[target].kind == ArtifactKind.USE_CASE:
            calls.append({"id": cid, "calledUseCaseId": target, "viewId": _view_of(views, target)})
            performed.add(target)
    for cid in uc.children:
        el = semantic.get(cid)
        if (
            el is not None
            and el.kind == ArtifactKind.INCLUDE
            and el.target_id in semantic
            and semantic[el.target_id].kind == ArtifactKind.USE_CASE
            and el.target_id not in performed
        ):
            calls.append(
                {"id": cid, "calledUseCaseId": el.target_id, "viewId": _view_of(views, el.target_id)}
            )
    rank = {cid: i for i, cid in enumerate(uc.children)}
    calls.sort(key=lambda c: rank.get(str(c["id"]), 0))
    return calls


def _flow_of(semantic: Mapping[str, SemanticElement], realizer: str) -> str | None:
    """The flow of a realizer: the realizer itself when a part owns it, else its owner."""
    owner = semantic.get(semantic[realizer].parent_id or "")
    if owner is None:
        return None
    return realizer if owner.kind == ArtifactKind.PART else owner.id


def _function_of(semantic: Mapping[str, SemanticElement], realizer: str) -> str | None:
    """The part that owns the flow of a realizer (a flow, or a step of a flow)."""
    flow = _flow_of(semantic, realizer)
    owner = semantic.get(semantic[flow].parent_id or "") if flow else None
    return owner.id if owner is not None and owner.kind == ArtifactKind.PART else None


def build_realization_flow(
    semantic: Mapping[str, SemanticElement],
    realization: Realization,
    use_case_id: str,
    views: Sequence[ViewDef] = (),
) -> RealizationFlow:
    r = realization
    uc = semantic[use_case_id]
    out = RealizationFlow()
    ids: list[str] = [use_case_id]

    children = [semantic[c] for c in uc.children if c in semantic]
    for child in children:
        ids.append(child.id)
        if child.kind == ArtifactKind.ACTOR:
            ids.extend(g for g in child.children if g in semantic)
    subject = next(
        (c.id for c in children if c.kind == ArtifactKind.PART and "subject" in c.metadata_keywords),
        None,
    )

    actor_steps = dict(r.actor_steps.get(use_case_id, {}))
    system_steps = list(r.system_steps.get(use_case_id, []))
    rank = {eid: i for i, eid in enumerate(semantic)}
    actors = sorted(set(actor_steps.values()), key=lambda a: rank.get(a, 0))

    step_realizers: dict[str, list[str]] = {}
    coarse_steps: dict[str, list[str]] = {}
    # A system step nothing realizes, in a use case with step links: the finding of the checks.
    flagged = {f.element_id for f in r.findings if f.code == UNREALIZED_SYSTEM_STEP}
    unrealized = [s for s in system_steps if s in flagged]
    uc_coarse = r.coarse_realizers.get(use_case_id, [])
    # An actor step can be refined too: its realizers follow it, they do not replace it.
    for step in actor_steps:
        if r.step_realizers.get(step):
            step_realizers[step] = list(r.step_realizers[step])
    for step in system_steps:
        stepwise = r.step_realizers.get(step, [])
        coarse = r.coarse_realizers.get(step, []) or uc_coarse
        if stepwise:
            step_realizers[step] = list(stepwise)
        elif coarse:
            coarse_steps[step] = list(coarse)

    realizers = _unique([f for fs in step_realizers.values() for f in fs]
                        + [f for fs in coarse_steps.values() for f in fs])
    realizer_nodes = {f: list(r.realizer_nodes.get(f, [])) for f in realizers}
    nodes = _unique([n for ns in realizer_nodes.values() for n in ns])
    # What the use case reaches only through its function (the matrix and Details show the
    # same): the nodes and parts of a function that refines the use case as a whole.
    function_nodes = dict(r.uc_function_nodes.get(use_case_id, {}))
    function_parts = dict(r.uc_function_parts.get(use_case_id, {}))
    # What a `#refine` from the node itself gives the use case, and the parts of those nodes.
    # What the use case has only through the use cases it includes is not explicit: it is
    # listed apart (`includedNodes`, `includedParts`) with the included use cases it comes from.
    calls = _calls(semantic, uc, views)
    # Only real `include use case` steps: a `then perform` of a use case is a call, not an include.
    called = _unique(
        [
            str(semantic[c].target_id)
            for c in uc.children
            if c in semantic
            and semantic[c].kind == ArtifactKind.INCLUDE
            and semantic[c].target_id in semantic
        ]
    )
    via_include = r.via_include.get(use_case_id, set())

    def _included(key: str, owned: dict[str, dict[str, Precision]]) -> list[str]:
        return [c for c in called if key in owned.get(c, {})]

    explicit_nodes: dict[str, Precision] = {}
    included_nodes: dict[str, list[str]] = {}
    for n, x in r.uc_nodes.get(use_case_id, {}).items():
        if n in nodes or n in function_nodes:
            continue
        if n in via_include:
            included_nodes[n] = _included(n, r.uc_nodes)
        else:
            explicit_nodes[n] = x
    reached_parts = {p for n in nodes for p in r.node_parts.get(n, [])}
    explicit_parts: dict[str, Precision] = {}
    included_parts: dict[str, list[str]] = {}
    for p, x in r.uc_parts.get(use_case_id, {}).items():
        if p in reached_parts:
            continue
        if p in via_include:
            included_parts[p] = _included(p, r.uc_parts)
        else:
            explicit_parts[p] = x
    node_functions = {
        n: list(fns)
        for n, fns in r.uc_node_functions.get(use_case_id, {}).items()
        if n in nodes
    }
    # The frame of an explicit node's lane: the function that owns it.
    functions_of_model = function_ids(semantic) if explicit_nodes or included_nodes else set()
    for n in [*explicit_nodes, *included_nodes]:
        owner = semantic.get(semantic[n].parent_id or "")
        if owner is not None and owner.id in functions_of_model:
            node_functions[n] = [owner.id]
    realizer_functions: dict[str, str] = {}
    for realizer in realizers:
        function = _function_of(semantic, realizer)
        if function:
            realizer_functions[realizer] = function

    functions = _unique(
        list(realizer_functions.values())
        + [f for fs in node_functions.values() for f in fs]
        + list(function_nodes.values())
    )
    for realizer in realizers:
        ids.append(realizer)
        flow = _flow_of(semantic, realizer)
        if flow in semantic:
            ids.append(flow)  # type: ignore[arg-type]
            ids.extend(c for c in semantic[flow].children if c in semantic)  # type: ignore[index]
    ids.extend(functions)
    lane_nodes = _unique(nodes + list(explicit_nodes) + list(included_nodes) + list(function_nodes))
    ids.extend(lane_nodes)
    lane_targets = {n: list(r.node_parts.get(n, [])) for n in lane_nodes if r.node_parts.get(n)}
    ids.extend(p for ps in lane_targets.values() for p in ps)
    ids.extend(explicit_parts)
    ids.extend(included_parts)
    ids.extend(function_parts)
    ids.extend(actors)

    for call in calls:
        ids.append(call["calledUseCaseId"])

    out.ids = _unique([i for i in ids if i in semantic])
    out.lane_targets = lane_targets
    out.realization = {
        "useCaseId": use_case_id,
        "subject": subject,
        "inScope": use_case_id in r.in_scope,
        "actors": actors,
        "actorSteps": actor_steps,
        "systemSteps": system_steps,
        "unrealizedSteps": unrealized,
        "coarseSteps": coarse_steps,
        "stepRealizers": step_realizers,
        "realizerNodes": realizer_nodes,
        "realizerFunctions": realizer_functions,
        "nodeFunctions": node_functions,
        "functionNodes": function_nodes,
        "functionParts": function_parts,
        "explicitNodes": explicit_nodes,
        "explicitParts": explicit_parts,
        "includedNodes": included_nodes,
        "includedParts": included_parts,
        "calls": calls,
    }
    labelled = _unique(
        actors + lane_nodes + functions + realizers + list(explicit_parts) + list(included_parts)
        + list(function_parts)
        + [p for ps in lane_targets.values() for p in ps]
        + [u for us in (*included_nodes.values(), *included_parts.values()) for u in us]
    )
    out.labels = unambiguous_labels(semantic, labelled)
    return out

