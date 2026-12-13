from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
HARNESS = ROOT / "tests/overview_v108_markup_harness.mjs"
CONTRACT = ROOT / "custom_components/keenetic_hero_4g/panel_contract.json"


class PanelOverviewV108HeaderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.contract = json.loads(CONTRACT.read_text(encoding="utf-8"))

    def test_status_header_and_photo_scene_have_separate_ownership(self) -> None:
        result = subprocess.run(
            ["node", str(HARNESS)],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_compact_scene_places_channel_states_below_artwork(self) -> None:
        overview = self.contract["view_patterns"]["overview"]
        self.assertEqual(overview["hero_style"], "internet_status_with_inset_room_scene")
        self.assertEqual(overview["compact_scene_max_width_px"], 499)
        self.assertEqual(overview["compact_scene_height_range_px"], [162, 220])
        self.assertEqual(
            overview["channel_layout"], {"compact": "grid_below_photo", "wide": "room_overlay"}
        )


if __name__ == "__main__":
    unittest.main()
