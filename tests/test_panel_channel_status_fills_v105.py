from __future__ import annotations

import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
INTEGRATION = ROOT / "custom_components" / "keenetic_hero_4g"
SOURCE = INTEGRATION / "frontend" / "keenetic-app-v100.js"


class PanelChannelStatusFillsV105Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.source = SOURCE.read_text(encoding="utf-8")
        cls.contract = json.loads(
            (INTEGRATION / "panel_contract.json").read_text(encoding="utf-8")
        )

    def test_hero_has_no_connection_lines(self) -> None:
        self.assertNotIn('class="k100-lines"', self.source)
        self.assertNotIn(".k100-lines{", self.source)
        overview = self.contract["view_patterns"]["overview"]
        self.assertTrue(overview["line_free_channel_composition"])
        self.assertFalse(overview["topology"]["visual_connectors"])

    def test_channel_and_reserve_surfaces_follow_theme(self) -> None:
        self.assertEqual(
            self.contract["view_patterns"]["overview"]["channel_surface_states"],
            {
                "active_or_healthy": "theme_green",
                "ready_reserve": "theme_blue",
                "down": "theme_orange",
                "unknown": "neutral_grey",
            },
        )
        self.assertEqual(
            self.contract["view_patterns"]["overview"]["reserve_readiness_surface_states"],
            {"ready_or_active": "theme_blue", "down": "theme_orange", "unknown": "neutral_grey"},
        )
        for state in ("active", "standby", "down"):
            self.assertRegex(self.source, rf"\.k100-channel\.{state}[^{{}}]*\{{[^}}]*background:light-dark\(")
        self.assertIn(".k100-channel.unknown", self.source)

    def test_unavailable_and_unknown_are_not_conflated(self) -> None:
        self.assertIn('c.state==="down"?"Недоступен":"Нет данных"', self.source)
        self.assertIn('role==="lte"?"Резерв готов":"Канал доступен"', self.source)
        self.assertIn(
            'if(active==="lte")return ["reserve","mdi:check-circle","Работа через резерв"',
            self.source,
        )
        self.assertIn('return ["reserve","mdi:check-circle","Резерв готов"', self.source)
        self.assertIn('return ["unavailable","mdi:alert-circle-outline"', self.source)
        self.assertNotIn(".k100-channel.down{color:#d95d63", self.source)
        self.assertNotIn(".k100-reserve.unavailable{color:#d95d63", self.source)
        self.assertIn('down: ["warning", "mdi:cloud-off-outline"]', self.source)
        self.assertIn('unknown: ["unknown", "mdi:cloud-question-outline"]', self.source)


if __name__ == "__main__":
    unittest.main()
