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
    assert car == {"enum", "metadata"}
    assert diagrams == {"in", "out", "item", "metadata"}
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
    words = _by_word(found)
    # `in`, `else` come from `perform x { in a = b; }` and `then if .. else` in the
    # use-case tutorial (blocks the parser skips whole); `if` and `merge` from `decide`.
    assert set(words) == {"enum", "metadata", "in", "else", "if", "merge"}
    for word in ("in", "else", "if", "merge"):
        assert {name for name, _ in words[word]} == {"use-cases-and-scenarios.md"}
    assert {name for name, _ in words["enum"]} == {"fmea.md"}
