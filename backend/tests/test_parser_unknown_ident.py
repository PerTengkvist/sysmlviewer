"""A statement that starts with an identifier the parser does not know is reported."""

import re
from pathlib import Path

from adapters.parser.subset_parser import SubsetSysmlParser

ROOT = Path(__file__).resolve().parents[2]


def _parse(text: str):
    return SubsetSysmlParser().parse(text, file_id="f1")


def test_unknown_identifier_warns():
    r = _parse("package P { part def X { foo bar; port p; } }")
    assert r.warnings == ["line 1: unexpected 'foo'; statement skipped"]
    assert "P::X::p" in r.elements


def test_expression_word_in_member_position_warns():
    r = _parse("package P { part def X { to y; port p; } }")
    assert r.warnings == ["line 1: unexpected 'to'; statement skipped"]


def test_leftover_after_partial_statement_warns():
    # `then action x : T { }` is read in full since control-nodes step 10; a statement
    # that stops half way still leaves its rest behind
    r = _parse("action def T; action def A { first start; then action x : T default 5; }")
    assert r.warnings == ["line 1: unexpected 'default'; rest of statement skipped"]


def test_leftover_wording_after_partly_read_statement():
    r = _parse("package P { part def X { attribute m : Real default 5; part y = z; } }")
    assert [w for w in r.warnings if "unexpected" in w] == [
        "line 1: unexpected 'default'; rest of statement skipped",
        "line 1: unexpected 'z'; rest of statement skipped",
    ]
    assert "P::X::y" in r.elements


def _unexpected(text: str) -> list[str]:
    return [w for w in SubsetSysmlParser().parse(text, "f.sysml").warnings if "unexpected" in w]


def test_examples_and_fixtures_have_no_unexpected():
    found = {}
    paths = list((ROOT / "examples").rglob("*.sysml"))
    paths += list((ROOT / "libraries").rglob("*.sysml"))
    paths += list((ROOT / "backend" / "tests" / "fixtures").rglob("*.sysml"))
    for path in paths:
        if bad := _unexpected(path.read_text()):
            found[path.relative_to(ROOT).as_posix()] = bad
    for path in sorted((ROOT / "docs").rglob("*.md")):
        for n, block in enumerate(re.findall(r"```sysml\n(.*?)```", path.read_text(), re.S)):
            if bad := _unexpected(block):
                found[f"{path.relative_to(ROOT).as_posix()}#{n}"] = bad
    assert found == {}
