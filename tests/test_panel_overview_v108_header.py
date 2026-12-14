from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
HARNESS = ROOT / "tests/overview_v108_markup_harness.mjs"
INTERNET_STATUS_HARNESS = ROOT / "tests/internet_status_harness.mjs"
CONTRACT = ROOT / "custom_components/keenetic_hero_4g/panel_contract.json"


class PanelOverviewV108HeaderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.contract = json.loads(CONTRACT.read_text(encoding="utf-8"))

    def run_harness(self, harness: Path) -> None:
        result = subprocess.run(
            ["node", str(harness)],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_overview_controls_and_flow_use_the_persistent_header(self) -> None:
        self.run_harness(HARNESS)

    def test_overview_internet_status_uses_current_evidence(self) -> None:
        self.run_harness(INTERNET_STATUS_HARNESS)

    def test_overview_declares_traffic_action_and_view_preferences(self) -> None:
        overview = self.contract["view_patterns"]["overview"]
        self.assertEqual(overview["overview_sections"][:2], ["hero", "traffic_flow"])
        actions = overview["hero_actions"]
        self.assertEqual(actions["traffic"], "existing_traffic_view")
        modes = actions["overview_view_modes"]
        self.assertEqual(modes["items"], ["phone", "desktop"])
        self.assertEqual(modes["default"], "automatic_container_width")
        self.assertEqual(modes["min_touch_target_px"], 44)


if __name__ == "__main__":
    unittest.main()
