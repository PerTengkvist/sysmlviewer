"""Skipped statements are visible: in the project payload and in check_sysml."""

import subprocess
import sys
from pathlib import Path

from helpers import open_example_copy

REPO = Path(__file__).resolve().parents[2]
SCRIPT = REPO / "scripts" / "check_sysml.py"


def test_unsupported_warnings_in_project_payload(tmp_path):
    _repo, project, service = open_example_copy(REPO / "examples" / "diagrams", tmp_path)
    payload = service.get_project(project.id).to_dict()
    files = {f["name"]: f for f in payload["files"]}
    assert "line 3: 'in' ignored in alpha subset" in files["hbox.sysml"]["warnings"]
    assert "line 4: 'out' ignored in alpha subset" in files["hbox.sysml"]["warnings"]
    assert files["state_machine.sysml"]["warnings"] == []


def test_check_sysml_prints_file_and_line(tmp_path):
    (tmp_path / "x.sysml").write_text("part def X { in item a; }\n", encoding="utf-8")
    proc = subprocess.run(
        [sys.executable, str(SCRIPT), str(tmp_path)],
        capture_output=True,
        text=True,
        env={"PYTHONPATH": str(REPO / "backend" / "src")},
    )
    assert proc.returncode == 1
    assert "WARNING x.sysml: line 1: 'in' ignored in alpha subset" in proc.stdout
