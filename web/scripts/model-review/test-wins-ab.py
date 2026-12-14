"""Run with python3 scripts/model-review/test-wins-ab.py (numpy required)."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

RUN = Path(__file__).resolve().with_name("wins-ab.py")


def rows(unit, fmt=None):
    common = {"unit": unit, "kind": "tour", "year": 2010, "pitSP": 0.1, "pitRP": 0.1}
    if fmt is not None:
        common.update(constraintFormat=fmt, constraintSource="catalogue", runDay="2026-12-05")
    return [dict(common, org=f"team{i}", W=i + 1, L=6 - i, off=i / 3) for i in range(4)]


class ClassifiedArchiveAB(unittest.TestCase):
    def compare(self, off, on):
        with tempfile.TemporaryDirectory() as d:
            directory = Path(d)
            for name, data in (("off", off), ("on", on)):
                (directory / name).mkdir()
                (directory / name / "teams.json").write_text(json.dumps(data), encoding="utf-8")
            return subprocess.run([sys.executable, str(RUN), str(directory / "off"), str(directory / "on")],
                                  capture_output=True, text=True, check=False)

    def test_groups_use_metadata_not_apparent_filenames(self):
        off = rows("named-like-slots", "cap") + rows("named-like-cap", "slots") + rows("both", "cap+slots")
        off += rows("unrestricted", "neither") + rows("legacy-caption")
        on = list(off)
        off += rows("different", "cap")
        on += rows("different", "neither")
        off += rows("partial", "cap")
        on += rows("partial", "cap")[:3]
        result = self.compare(off, on)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("16 comparable team-events in 4 known-format exports", result.stdout)
        self.assertIn("excluded 1 unresolved/legacy, 2 mismatched, 0 unpaired", result.stdout)
        self.assertIn("cap events", result.stdout)
        self.assertIn("slots events", result.stdout)
        self.assertIn("cap + slots events", result.stdout)
        self.assertIn("no cap, no slots", result.stdout)

    def test_never_claims_result_from_legacy_exports(self):
        result = self.compare(rows("looks-like-cap_45"), rows("looks-like-cap_45"))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("No comparable known-format events.", result.stderr)


if __name__ == "__main__":
    unittest.main()
