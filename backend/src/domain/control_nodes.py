"""Control nodes and markers of an action flow.

A control node is an ACTION whose `type_ref` names its kind (`fork`, `join`, `merge`,
`decide`); `start` and `done` are markers. Neither is a step of the flow.
"""

from __future__ import annotations

CONTROL_NODE_TYPES = frozenset({"fork", "join", "merge", "decide"})
# The nodes whose following `then <ref>;` statements are branches from the node.
BRANCHING_NODE_TYPES = frozenset({"fork", "decide"})
DECISION_SYNONYMS = frozenset({"decide", "decision", "condition"})
MARKERS = frozenset({"start", "done"})
# Nodes of a flow that are not steps: the markers and every control node.
NON_STEP_TYPES = MARKERS | CONTROL_NODE_TYPES | DECISION_SYNONYMS


def is_control_node(el) -> bool:
    """A fork, join, merge or decide (or one of decide's older names)."""
    type_ref = (el.type_ref or "")
    return type_ref in CONTROL_NODE_TYPES or type_ref in DECISION_SYNONYMS


def is_marker(el) -> bool:
    return (el.type_ref or "") in MARKERS
