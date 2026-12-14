from __future__ import annotations

import ast
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace


INTEGRATION = Path(__file__).resolve().parents[1] / "custom_components" / "keenetic_hero_4g"
PANEL_SOURCE = INTEGRATION / "panel.py"
EXTERNAL_PROBE = "binary_sensor.1_1_1_1"
ROUTER_CONNECTIVITY = "binary_sensor.keenetic_hero_4g_kn_2311_connectivity"
RCI_INTERNET = "binary_sensor.renamed_keenetic_internet"
UPDATED_AT = datetime(2026, 12, 14, 11, 47, tzinfo=timezone.utc)
REPORTED_AT = UPDATED_AT + timedelta(minutes=3)


def _load_panel_functions():
    """Load the payload functions without importing Home Assistant."""
    constants_source = INTEGRATION / "const.py"
    namespace = {
        "CONF_HOST": "host",
        "POLICY_READ": "read",
        "er": SimpleNamespace(async_get=lambda hass: hass.registry),
    }
    exec(
        compile(constants_source.read_text(encoding="utf-8"), str(constants_source), "exec"),
        namespace,
    )

    tree = ast.parse(PANEL_SOURCE.read_text(encoding="utf-8"), filename=str(PANEL_SOURCE))
    names = {"INTEGRATION_ENTITY_KEYS", "LEGACY_ENTITY_CANDIDATES"}
    tree.body = [node for node in tree.body if (
        (isinstance(node, ast.ImportFrom) and node.module == "__future__")
        or (isinstance(node, ast.AnnAssign) and node.target.id in names)
        or (isinstance(node, ast.FunctionDef) and node.name.startswith("_") and not node.decorator_list)
    )]
    exec(compile(tree, str(PANEL_SOURCE), "exec"), namespace)
    return namespace


def _state(value, *, reported_at=REPORTED_AT):
    return SimpleNamespace(state=value, last_updated=UPDATED_AT, last_reported=reported_at)


class PanelInternetConnectivityTests(unittest.TestCase):
    def setUp(self) -> None:
        functions = _load_panel_functions()
        self.bootstrap = functions["_bootstrap_payload"]
        self.add_internet_connectivity = functions["_add_internet_connectivity"]
        self.entry = SimpleNamespace(
            entry_id="router-entry",
            title="Keenetic",
            data={},
            unique_id="router",
            runtime_data=SimpleNamespace(
                # The last RCI poll failed while the independent probe kept running.
                data={},
                update_interval=timedelta(seconds=30),
                last_update_success=False,
                last_exception=RuntimeError("RCI unavailable"),
            ),
        )
        self.hass = SimpleNamespace(states={}, registry=SimpleNamespace(entities={}))

    def payload(self, *, readable=(EXTERNAL_PROBE, RCI_INTERNET)):
        permissions = SimpleNamespace(
            check_entity=lambda entity_id, policy: policy == "read" and entity_id in readable,
        )
        connection = SimpleNamespace(user=SimpleNamespace(permissions=permissions))
        payload = self.bootstrap(self.hass, self.entry)
        self.add_internet_connectivity(self.hass, connection, payload)
        return payload

    def test_external_probe_reports_unchanged_state_even_without_rci(self) -> None:
        self.hass.states[EXTERNAL_PROBE] = _state("on")
        first_payload = self.payload()
        self.assertFalse(first_payload["telemetry"]["connection_available"])
        self.assertEqual(
            first_payload["internet_connectivity"],
            {
                "entity_id": EXTERNAL_PROBE,
                "source": "external_probe",
                "state": "on",
                "reported_at": REPORTED_AT.isoformat(),
            },
        )

        next_report = REPORTED_AT + timedelta(seconds=30)
        self.hass.states[EXTERNAL_PROBE] = _state("on", reported_at=next_report)
        self.assertEqual(
            self.payload()["internet_connectivity"]["reported_at"],
            next_report.isoformat(),
        )

    def test_probe_without_report_timestamp_keeps_unknown_freshness(self) -> None:
        self.hass.states[EXTERNAL_PROBE] = _state("off", reported_at=None)
        sample = self.payload()["internet_connectivity"]
        self.assertEqual(sample["state"], "off")
        self.assertIsNone(sample["reported_at"])

    def test_router_connectivity_does_not_replace_missing_probe(self) -> None:
        self.hass.states[ROUTER_CONNECTIVITY] = _state("on")
        payload = self.payload()
        self.assertEqual(payload["sources"]["router_connectivity"], "ndms2")
        self.assertIsNone(payload.get("internet_connectivity"))

    def test_probe_evidence_requires_the_entity_read_permission(self) -> None:
        self.hass.states[EXTERNAL_PROBE] = _state("on")
        bootstrap_fallback = self.bootstrap(self.hass, self.entry)
        self.assertNotIn("internet_connectivity", bootstrap_fallback)
        self.assertIsNone(self.payload(readable=()).get("internet_connectivity"))

    def test_rci_source_keeps_provenance_after_an_entity_rename(self) -> None:
        self.hass.registry.entities[RCI_INTERNET] = SimpleNamespace(
            entity_id=RCI_INTERNET,
            unique_id="router_internet_connectivity",
            config_entry_id=self.entry.entry_id,
            platform="keenetic_hero_4g",
        )
        self.hass.states[RCI_INTERNET] = _state("off")
        self.hass.states[EXTERNAL_PROBE] = _state("on")
        payload = self.payload()
        self.assertEqual(
            payload["internet_connectivity"],
            {
                "entity_id": RCI_INTERNET,
                "source": "rci",
                "state": "off",
                "reported_at": REPORTED_AT.isoformat(),
            },
        )
        fallback = payload["internet_connectivity_fallback"]
        self.assertEqual(fallback["entity_id"], EXTERNAL_PROBE)
        self.assertEqual(fallback["source"], "external_probe")
        self.assertIsNone(self.payload(readable=(RCI_INTERNET,)).get("internet_connectivity_fallback"))

        del self.hass.states[RCI_INTERNET]
        sample = self.payload()["internet_connectivity"]
        self.assertIsNone(sample["state"])
        self.assertIsNone(sample["reported_at"])
