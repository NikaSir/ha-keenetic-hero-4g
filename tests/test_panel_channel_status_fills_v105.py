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

    def test_topology_connects_each_wan_and_keeps_lan_topological(self) -> None:
        topology = self.contract["view_patterns"]["overview"]["topology"]
        self.assertTrue(topology["visual_connectors"])
        self.assertEqual(topology["uplinks"], ["ethernet", "lte"])
        self.assertEqual(topology["center"], "router")
        self.assertEqual(topology["local_network"], "lan")
        self.assertEqual(topology["lan_payload"], "topology_only")

    def test_channel_surfaces_distinguish_outage_and_missing_data(self) -> None:
        self.assertEqual(
            self.contract["view_patterns"]["overview"]["channel_surface_states"],
            {
                "active": "theme_green",
                "ready_reserve": "theme_blue",
                "down": "theme_orange",
                "unknown": "neutral_grey",
            },
        )
        self.assertIn('down: ["warning", "mdi:cloud-off-outline"]', self.source)
        self.assertIn('unknown: ["unknown", "mdi:cloud-question-outline"]', self.source)

    def test_wan_rate_sources_are_independent_of_active_route(self) -> None:
        flow = self.contract["view_patterns"]["overview"]["traffic_flow"]
        self.assertEqual(flow["directions"], ["rx", "tx"])
        self.assertEqual(flow["rate_source"], "channel_entity_roles")
        self.assertEqual(flow["active_route_source"], "active_wan")
        self.assertTrue(flow["show_measured_zero"])
        self.assertEqual(flow["missing_or_stale_rate"], "unavailable")
        self.assertIn('`${channel}_rx_mbps`', self.source)
        self.assertIn('`${channel}_tx_mbps`', self.source)


if __name__ == "__main__":
    unittest.main()
