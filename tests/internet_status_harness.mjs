import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const bundle = new URL("../custom_components/keenetic_hero_4g/frontend/keenetic-panel-bundle.js", import.meta.url);
const components = new Map();
const intervals = new Map();
let now = Date.parse("2026-12-14T09:00:00Z");
let nextInterval = 0;

runInNewContext(readFileSync(bundle, "utf8"), {
  Date: class extends Date { static now() { return now; } },
  HTMLElement: class {},
  CustomEvent,
  customElements: { get: name => components.get(name), define: (name, type) => components.set(name, type) },
  window: {
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout,
    setInterval(callback) {
      const id = ++nextInterval;
      intervals.set(id, callback);
      return id;
    },
    clearInterval(id) { intervals.delete(id); },
  },
});

const panelPrototype = components.get("keenetic-hero-panel").prototype;
const externalProbeEntity = "binary_sensor.1_1_1_1";
const wanEntity = "sensor.keenetic_active_wan";
const reported = age => new Date(now - age * 1000).toISOString();

function makePanel({
  connected = true,
  routerAvailable = true,
  routerAge = 1,
  probeState = "on",
  probeAge = 1,
  liveProbeState = probeState,
  liveChangeAge = 3600,
  source = "external_probe",
  externalFallbackAge = null,
} = {}) {
  const internetEntity = source === "rci" ? "binary_sensor.keenetic_internet" : externalProbeEntity;
  const externalFallback = externalFallbackAge === null ? null : {
    entity_id: externalProbeEntity,
    source: "external_probe",
    state: "on",
    reported_at: reported(externalFallbackAge),
  };
  return Object.assign(Object.create(panelPrototype), {
    _hass: {
      connected,
      states: {
        [internetEntity]: {
          state: liveProbeState,
          last_updated: reported(liveChangeAge),
          last_changed: reported(liveChangeAge),
        },
        [wanEntity]: { state: "ethernet" },
        ...(externalFallback ? { [externalProbeEntity]: { state: "on" } } : {}),
      },
    },
    _bootstrap: {
      entities: { internet_connectivity: internetEntity, active_wan: wanEntity },
      sources: { internet_connectivity: source, active_wan: "rci" },
      internet_connectivity: probeAge === null ? null : {
        entity_id: internetEntity,
        source,
        state: probeState,
        reported_at: reported(probeAge),
      },
      internet_connectivity_fallback: externalFallback,
      telemetry: {
        connection_available: routerAvailable,
        rci_telemetry_received_at: routerAge === null ? null : reported(routerAge),
        scan_interval_seconds: 30,
      },
    },
  });
}

const online = /<h1>Интернет работает<\/h1>/;
const offline = /<h1>Нет подключения<\/h1>/;

function assertUnconfirmed(panel, message) {
  assert.equal(panel._internet().online, null, message);
  const overview = panel._renderOverview();
  assert.doesNotMatch(overview, online, message);
  assert.doesNotMatch(overview, offline, message);
  return overview;
}

const disconnected = makePanel({ connected: false, routerAge: 120, probeAge: 120 });
const disconnectedOverview = assertUnconfirmed(disconnected, "Disconnected Home Assistant cannot confirm its cached on status");
assert.match(disconnectedOverview, /<h1>Нет связи с HA<\/h1>/);
assert.match(disconnectedOverview, /Канал не определён/);
assertUnconfirmed(makePanel({ connected: false }), "Even a recent cached sample cannot confirm internet during disconnection");
assertUnconfirmed(makePanel({ connected: false, probeState: "off" }), "A cached off status cannot prove an outage during disconnection");

const routerDown = makePanel({ routerAvailable: false, probeAge: null });
const routerDownOverview = assertUnconfirmed(routerDown, "A router poll error is not an internet outage");
assert.match(routerDownOverview, /Связь с роутером потеряна/);
assert.match(routerDownOverview, /Канал не определён/);
const routerStale = makePanel({ routerAge: 120, probeAge: 120 });
const routerStaleOverview = assertUnconfirmed(routerStale, "Stale data cannot confirm internet");
assert.match(routerStaleOverview, /<h1>Данные устарели<\/h1>/);
assert.match(routerStaleOverview, /Канал не определён/);

const independent = makePanel({ routerAvailable: false, routerAge: 120 });
assert.equal(independent._internet().online, true, "A freshly reported unchanged probe remains valid without RCI");
assert.match(independent._renderOverview(), online);
assert.match(independent._renderOverview(), /Канал не определён/);
assert.match(independent._renderOverview(), /Связь с роутером потеряна/);

const failure = makePanel({ probeState: "off" });
assert.equal(failure._internet().online, false, "A fresh off reading confirms the negative result of the probe");
assert.match(failure._renderOverview(), offline);
const newerFailure = makePanel({ probeAge: 15, liveProbeState: "off", liveChangeAge: 1 });
assert.match(newerFailure._renderOverview(), offline, "A newer off state updates the overview before the next bootstrap");
assertUnconfirmed(
  makePanel({ probeAge: 15, liveProbeState: "unavailable", liveChangeAge: 1 }),
  "A newer unavailable state invalidates prior confirmation before the next bootstrap",
);
assert.match(
  makePanel({ probeAge: 1, liveProbeState: "off", liveChangeAge: 15 })._renderOverview(),
  online,
  "An older browser state cannot override a newer authenticated snapshot",
);
assertUnconfirmed(makePanel({ probeState: "off", probeAge: 120 }), "An expired off reading cannot confirm an outage");
assertUnconfirmed(makePanel({ probeState: "unavailable" }), "An unavailable probe does not confirm an outage");
assertUnconfirmed(makePanel({ probeAge: null, liveChangeAge: 1 }), "A legacy cached state without a report timestamp is unconfirmed");

const rciFresh = makePanel({ source: "rci" });
assert.equal(rciFresh._internet().online, true, "An RCI internet status can be confirmed while its telemetry is current");
assert.match(rciFresh._renderOverview(), /Через Ethernet/);
assertUnconfirmed(makePanel({ source: "rci", routerAvailable: false }), "An RCI internet status cannot outlive its source");
assertUnconfirmed(makePanel({ source: "rci", routerAge: 120 }), "Fresh-looking state cannot renew expired RCI telemetry");
const fallback = makePanel({ source: "rci", routerAvailable: false, externalFallbackAge: 1 });
assert.equal(fallback._internet().online, true, "The independent probe can confirm internet when the primary RCI status fails");
assert.match(fallback._renderOverview(), online);
assert.match(fallback._renderOverview(), /Канал не определён/);

const reconnecting = makePanel();
reconnecting._stableMountedV075 = true;
reconnecting._scheduleRender = () => {};
reconnecting._maybeRefreshIndicatorV075 = () => {};
const previous = reconnecting._bootstrap;
const ha = reconnecting._hass;
reconnecting.hass = { ...ha, connected: false };
assertUnconfirmed(reconnecting, "Disconnecting invalidates an otherwise fresh report");
reconnecting.hass = { ...ha, connected: true, callWS: async () => ({ ...previous }) };
assertUnconfirmed(reconnecting, "Reconnecting cannot confirm internet from a pre-disconnection response");
await reconnecting._loadBootstrap(true);
assert.match(reconnecting._renderOverview(), online, "The first successful bootstrap after reconnect restores confirmation");

const expiring = makePanel({ probeAge: 89 });
let renderedOverview;
let renderCount = 0;
expiring._stableMountedV075 = true;
expiring._patchStableDomV075 = () => {
  renderedOverview = expiring._renderOverview();
  renderCount++;
};
expiring._scheduleRender = () => expiring._render();
expiring._maybeRefreshIndicatorV075 = () => {};
expiring.dispatchEvent = () => {};
expiring.connectedCallback();
assert.match(renderedOverview, online);
const tick = intervals.get(expiring._refreshTimer);
assert.equal(typeof tick, "function");
const initialRenderCount = renderCount;
tick();
assert.equal(renderCount, initialRenderCount, "The clock tick should not rerender if visible status is unchanged");
now += 10_000;
tick();
assert.equal(renderCount, initialRenderCount + 1);
assert.match(renderedOverview, /<h1>Данные устарели<\/h1>/, "The open overview must expire its probe even when the router remains current and HA sends no update");
assert.equal(expiring._telemetry().trusted, true);
expiring.disconnectedCallback();
