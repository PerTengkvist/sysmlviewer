"""Which reserved words open statements the parser does not read, in the examples and tutorials.

The inventory is a reference for the warnings the parser gives (control-nodes plan, phase 1).
A statement is counted when its first word is reserved and has no branch in the parser. It
looks at the text only, so a statement inside a block that a supported declaration skips
(`perform x { in a = b; }`) is counted too.
"""

import re
from collections import defaultdict
from pathlib import Path

from domain import sysml_keywords as kw
from support.statement_starts import statement_starts

ROOT = Path(__file__).resolve().parents[2]


def _unsupported(text: str) -> list[tuple[int, str]]:
    return [
        (line, word)
        for line, word in statement_starts(text)
        if word in kw.RESERVED and kw.classify(word) != "supported"
    ]


def _by_word(found: list[tuple[str, int, str]]) -> dict[str, list]:
    words: dict[str, list] = defaultdict(list)
    for where, line, word in found:
        words[word].append((where, line))
    return words


def test_inventory_examples():
    found = []
    for path in sorted((ROOT / "examples").rglob("*.sysml")):
        rel = path.relative_to(ROOT / "examples").as_posix()
        found += [(rel, line, word) for line, word in _unsupported(path.read_text())]
    car = {w for rel, _, w in found if rel.startswith("electric_car/")}
    diagrams = {w for rel, _, w in found if rel.startswith("diagrams/")}
    # `entry` starts the initial state of VehicleModes (`entry; then Locked;`), which is read.
    assert car == {"enum", "metadata", "entry"}
    # `join`, `if` and `else` start statements of control_nodes.sysml, which the parser reads
    # since control-nodes step 10 (it has no warnings); the others are what the parser skips.
    # `entry`, `do`, `exit` and `accept` start statements of state_transitions.sysml, which
    # the parser reads since control-nodes steps 21 and 22 (it has no warnings).
    assert diagrams == {
        "in", "out", "item", "metadata", "join", "if", "else", "entry", "do", "exit", "accept"
    }
    assert {rel for rel, _, w in found if w in {"join", "if", "else"}} == {
        "diagrams/control_nodes.sysml"
    }
    assert {rel for rel, _, w in found if w in {"entry", "do", "exit", "accept"}} == {
        "diagrams/state_transitions.sysml",
        "electric_car/dynamics/sequences.sysml",
    }
    words = _by_word(found)
    assert sorted(words["in"]) == [("diagrams/hbox.sysml", 3), ("diagrams/vehicle2.sysml", 15),
                                   ("diagrams/vehicle2.sysml", 18), ("diagrams/vehicle2.sysml", 19)]
    assert sorted(words["out"]) == [("diagrams/hbox.sysml", 4), ("diagrams/vehicle2.sysml", 14),
                                    ("diagrams/vehicle2.sysml", 20), ("diagrams/vehicle2.sysml", 24)]
    assert words["item"] == [("diagrams/vehicle2.sysml", 8)]
    assert words["enum"] == [("electric_car/failure_model/failure_model.sysml", 12)]
    assert sorted(words["metadata"]) == [
        ("diagrams/occurrence_sequences.sysml", 3),
        ("electric_car/dynamics/sequences.sysml", 7),
        ("electric_car/failure_model/failure_model.sysml", 13),
        ("electric_car/failure_model/failure_model.sysml", 14),
        ("electric_car/failure_model/failure_model.sysml", 15),
        ("electric_car/failure_model/failure_model.sysml", 16),
    ]


def test_inventory_tutorials():
    found = []
    for path in sorted((ROOT / "docs" / "tutorials").glob("*.md")):
        for block in re.findall(r"```sysml\n(.*?)```", path.read_text(), re.S):
            found += [(path.name, line, word) for line, word in _unsupported(block)]
    # Lines are within the sysml block. The inventory is lexical: `if`, `else` and `merge`
    # are what the parser reads as decide branches and merge nodes since control-nodes
    # steps 8-10 (the tutorial blocks parse without warnings), and `in` is inside
    # `perform x { in a = b; }`, a block the parser skips whole. `entry` starts the initial
    # state of the VehicleModes excerpt in mbse.md, which is read. The cheatsheet's Activities
    # and States excerpts (control_nodes.sysml, state_transitions.sysml) use `join`, `if`, `else`,
    # `entry`, `do`, `exit` and `accept`, all read; test_cheatsheet_state_activity_snippets.py
    # checks that they parse clean.
    assert sorted(found) == [
        ("cheatsheet.md", 1, "metadata"),
        ("cheatsheet.md", 2, "entry"),
        ("cheatsheet.md", 5, "entry"),
        ("cheatsheet.md", 6, "do"),
        ("cheatsheet.md", 7, "exit"),
        ("cheatsheet.md", 9, "join"),
        ("cheatsheet.md", 10, "accept"),
        ("cheatsheet.md", 13, "if"),
        ("cheatsheet.md", 14, "else"),
        ("fmea.md", 4, "enum"),
        ("fmea.md", 5, "metadata"),
        ("fmea.md", 6, "metadata"),
        ("fmea.md", 7, "metadata"),
        ("fmea.md", 8, "metadata"),
        ("mbse.md", 2, "entry"),
        ("use-cases-and-scenarios.md", 1, "metadata"),
        ("use-cases-and-scenarios.md", 5, "if"),
        ("use-cases-and-scenarios.md", 6, "else"),
        ("use-cases-and-scenarios.md", 9, "merge"),
        ("use-cases-and-scenarios.md", 29, "in"),
        ("use-cases-and-scenarios.md", 31, "if"),
        ("use-cases-and-scenarios.md", 32, "else"),
        ("use-cases-and-scenarios.md", 33, "in"),
        ("use-cases-and-scenarios.md", 34, "in"),
        ("use-cases-and-scenarios.md", 35, "merge"),
    ]
