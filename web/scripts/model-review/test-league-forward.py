"""Run with python3 scripts/model-review/test-league-forward.py (numpy/pandas required)."""
import csv
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

FIT = Path(__file__).resolve().parent.parent / "league-fit.py"
DATES = ("2026-01-04", "2026-01-11", "2026-01-18", "2026-01-25")
RATINGS = ("K", "BA", "GAP", "POW", "EYE")


def make_panel(path, shifted=False):
    rows = []
    for week in DATES:
        for i in range(36):
            hits = 140 + i + (2 * (35 - i) if shifted and week == DATES[-1] else 0)
            row = {
                "week": week, "league": "HD450", "split": "vR", "isP": 0, "PA": 800, "AB": 720,
                "cid": i + 1, "var": 0, "vlvl": 0, "bats": ("R", "L", "S")[i % 3],
                "1B_1": hits, "2B_1": 30, "3B_1": 2, "HR": 15, "BB": 70,
                "IBB": 2, "SF": 3, "HP": 7, "m_cal": i + (i % 11),
            }
            for j, rating in enumerate(RATINGS):
                for board in ("vL", "vR"):
                    row[f"{rating}_{board}"] = 50 + ((i + 1) * (i + j + 7)) % (89 + j)
            rows.append(row)
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


class ForwardBatch(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.cwd = Path(self.temp.name)
        self.panel = self.cwd / "panel.csv"
        self.model = self.cwd / "src/data/league-model.json"
        self.model.parent.mkdir(parents=True)
        self.model.write_text("sentinel", encoding="utf-8")
        make_panel(self.panel)

    def run_backtest(self, start):
        return subprocess.run(
            [sys.executable, str(FIT), "--backtest-from", start, str(self.panel)],
            text=True, capture_output=True, cwd=self.cwd, check=False,
        )

    def test_forward_only_and_no_writes(self):
        before = self.run_backtest(DATES[2])
        self.assertEqual(before.returncode, 0, before.stderr)
        self.assertIn(f"train {DATES[0]} through {DATES[1]}", before.stdout)
        self.assertIn("72 lines / 57,600 PA", before.stdout)
        self.assertIn("add hand terms", before.stdout)
        self.assertIn("(forward test: nothing written)", before.stdout)
        self.assertEqual(self.model.read_text(encoding="utf-8"), "sentinel")

        make_panel(self.panel, shifted=True)
        shifted = self.run_backtest(DATES[2])
        self.assertEqual(shifted.returncode, 0, shifted.stderr)
        def week_block(output, day, end):
            return output.split(f"  {day} ·", 1)[1].split(f"  {end} ·", 1)[0]

        # Changing only the last week's outcomes must not change how earlier
        # holdout data is scored or fit anything on future performance.
        self.assertEqual(week_block(before.stdout, DATES[2], DATES[3]),
                         week_block(shifted.stdout, DATES[2], DATES[3]))
        self.assertNotEqual(week_block(before.stdout, DATES[3], "vR"),
                            week_block(shifted.stdout, DATES[3], "vR"))

    def test_no_later_data_fails_without_rewriting_shipped_model(self):
        run = self.run_backtest("2026-03-01")
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("one qualified later holdout", run.stderr)
        self.assertEqual(self.model.read_text(encoding="utf-8"), "sentinel")


if __name__ == "__main__":
    unittest.main()
