"""Session guard: no test may write into the repository's examples/ folder."""

import hashlib
from pathlib import Path

import pytest

EXAMPLES = Path(__file__).resolve().parents[2] / "examples"


def _hash_examples() -> dict[str, str]:
    return {
        str(path.relative_to(EXAMPLES)): hashlib.sha256(path.read_bytes()).hexdigest()
        for path in sorted(EXAMPLES.rglob("*"))
        if path.is_file()
    }


@pytest.fixture(scope="session", autouse=True)
def examples_untouched_by_test_session():
    """Fails the session (as a teardown error) when a test changed, added or removed a file."""
    before = _hash_examples()
    yield
    after = _hash_examples()
    changed = sorted(
        name for name in before.keys() | after.keys() if before.get(name) != after.get(name)
    )
    assert not changed, f"tests wrote into examples/: {changed[:10]}"
