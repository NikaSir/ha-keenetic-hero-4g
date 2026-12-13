import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const sourcePath = new URL(
  "../custom_components/keenetic_hero_4g/frontend/keenetic-app-v100.js",
  import.meta.url,
);
const corePath = new URL("keenetic-panel.js", sourcePath);
const source = fs.readFileSync(sourcePath, "utf8");
const components = new Map();
const context = {
  HTMLElement: class {},
  CustomEvent,
  customElements: { get: (name) => components.get(name), define: (name, type) => components.set(name, type) },
  nikasShellV2Styles: () => "",
};
vm.createContext(context);
vm.runInContext(
  `${fs.readFileSync(corePath, "utf8")}\nglobalThis.getTelemetry = KeeneticHeroPanel.prototype._telemetry;`,
  context,
);
vm.runInContext(
  `${source}\nglobalThis.renderOverview = k100Overview;globalThis.dispatchTelemetry = k100DispatchTelemetry;globalThis.pulseFlow = k100PulseFlow;`,
  context,
);

const wanRates = {
  ethernet_rx_mbps: [1.864, "Mbit/s"],
  ethernet_tx_mbps: [288, "kbit/s"],
  lte_rx_mbps: [0, "Мбит/с"],
  lte_tx_mbps: [null, "Mbit/s"],
};
const panel = {
  _bootstrap: { telemetry: { connection_available: true, rci_telemetry_received_at: new Date().toISOString() } },
  _internet: () => ({ online: true }),
  _telemetry: context.getTelemetry,
  _activeWan: () => "ethernet",
  _connection: () => ({ state: "up" }),
  _numeric: role => wanRates[role]?.[0] ?? null,
  _stateObj: role => ({ attributes: { unit_of_measurement: wanRates[role]?.[1] } }),
  _entityId: () => null,
  _display: (_role, fallback) => fallback,
};

const markup = context.renderOverview(panel);

function parseMarkup(html) {
  const root = { tag: "root", classes: [], children: [] };
  const stack = [root];
  const tagPattern = /<\/?[a-z][^>]*>/gi;
  for (const match of html.matchAll(tagPattern)) {
    const token = match[0];
    const closing = token.startsWith("</");
    const tag = token.match(/^<\/?([a-z][\w-]*)/i)?.[1]?.toLowerCase();
    if (!tag) continue;
    if (closing) {
      assert.equal(stack.at(-1)?.tag, tag, `Unbalanced closing tag: ${token}`);
      stack.pop();
      continue;
    }
    const classValue = token.match(/\bclass="([^"]*)"/i)?.[1] ?? "";
    const node = {
      tag,
      opening: token,
      classes: classValue.split(/\s+/).filter(Boolean),
      children: [],
    };
    stack.at(-1).children.push(node);
    if (!new Set(["img", "input", "br", "hr", "meta", "link"]).has(tag)) {
      stack.push(node);
    }
  }
  assert.equal(stack.length, 1, "Markup must be balanced");
  return root;
}

function findByClass(node, className) {
  if (node.classes.includes(className)) return node;
  for (const child of node.children) {
    const found = findByClass(child, className);
    if (found) return found;
  }
  return null;
}

const tree = parseMarkup(markup);
const hero = findByClass(tree, "k100-hero");
assert.ok(hero, "Overview must render the hero surface");

const directHeroClasses = hero.children.flatMap((node) => node.classes);
assert.ok(directHeroClasses.includes("k100-copy"), "Status copy belongs on the hero background");
const copy = findByClass(hero, "k100-copy");
assert.equal(copy.children[0].tag, "h1");
assert.match(markup, /<h1>Интернет работает<\/h1>/);
assert.match(markup, /<p>Keenetic Hero 4G\+<\/p>/);
assert.match(markup, /Через Ethernet/);
assert.equal(findByClass(hero, "k100-status-icons"), null);
assert.equal(findByClass(hero, "k100-hero-thumbnail").children[0].tag, "img");
assert.match(markup, /<button[^>]*data-view="traffic">Трафик<\/button>/);
const modeButtons = findByClass(hero, "k100-hero-layouts").children;
assert.deepEqual(modeButtons.map(button => button.tag), ["button", "button"]);
assert.match(modeButtons[0].opening, /data-k100-layout="phone" aria-pressed="true" aria-label="Телефон" title="Телефон"/);
assert.match(modeButtons[1].opening, /data-k100-layout="desktop" aria-pressed="false" aria-label="ПК" title="ПК"/);
for (const button of modeButtons) assert.deepEqual(button.children.map(node => node.tag), ["ha-icon"]);
assert.doesNotMatch(markup, />(?:Телефон|ПК)<\/button>/);
assert.match(markup, /<button[^>]*data-view="wan" aria-label="Открыть каналы"/);

const wanCards = (html) => findByClass(parseMarkup(html), "k100-flow-map").children
  .filter(node => node.classes.includes("k100-flow-channel"));
const [ethernet, lte] = wanCards(markup);
assert.match(ethernet.opening, /data-channel="ethernet" data-state="active"/);
assert.match(lte.opening, /data-channel="lte" data-state="standby"/);
const rateDescriptions = (card) => findByClass(card, "k100-flow-rates").children.map(node => node.opening);
assert.match(rateDescriptions(ethernet)[0], /Приём роутером · 1,864 Мбит\/с/);
assert.match(rateDescriptions(ethernet)[1], /Передача роутером · 0,288 Мбит\/с/);
assert.match(rateDescriptions(lte)[0], /Приём роутером · 0,00 Мбит\/с/);
assert.match(rateDescriptions(lte)[1], /Передача роутером · нет данных/);
assert.equal(findByClass(findByClass(tree, "k100-flow-lan"), "k100-flow-rates"), null);

function indicatorNode() {
  const attributes = new Map();
  const glyph = { getAttribute: name => attributes.get(name), setAttribute: (name, value) => attributes.set(name, value) };
  return { ...glyph, dataset: {}, querySelector: () => glyph };
}
const headerNodes = new Map([
  ["k100-menu", {}], ["k100-title", {}], ["k100-refresh", {}],
  ["k100-status-connection", indicatorNode()], ["k100-status-freshness", indicatorNode()],
]);
const app = Object.assign(Object.create(components.get("keenetic-hero-app-panel-v100").prototype), {
  shadowRoot: { getElementById: (id) => headerNodes.get(id) },
  _renderTabs() {}, _syncHeader() {}, _mountChild() {},
});
app._mount();
const plaque = app.shadowRoot.innerHTML.match(/<button id="k100-title"[\s\S]*?<\/button>/)[0];
assert.match(plaque, /aria-describedby="k100-status-connection k100-status-freshness k100-version"/);
const titleLine = findByClass(parseMarkup(plaque), "k100-title-line");
assert.equal(titleLine.children[0].tag, "strong");
assert.match(plaque, /<strong class="k100-mobile-title">Роутер<\/strong>/);
assert.match(plaque, /<strong class="k100-brand-label">Home Assistant NikaS<\/strong>/);
assert.match(plaque, /<ha-icon icon="mdi:home-assistant">/);
const icons = findByClass(titleLine, "k100-status-icons");
assert.deepEqual(icons.children.map((child) => child.classes[1]), ["k100-status-connection", "k100-status-freshness"]);

let events = 0;
panel.dispatchEvent = (event) => {
  assert.equal(event.type, "keenetic-telemetry-status");
  app._patchHeaderTelemetry(event.detail);
  events++;
};

const states = [
  [true, 1, "good", "cloud", "Связь с роутером есть", "good", "check-circle-outline", "Данные актуальны"],
  [true, 91, "good", "cloud", "Связь с роутером есть", "warning", "clock-alert-outline", "Данные устарели"],
  [true, null, "good", "cloud", "Связь с роутером есть", "unknown", "clock-outline", "Нет данных"],
  [false, 1, "warning", "cloud-off-outline", "Связь с роутером потеряна", "warning", "clock-alert-outline", "Данные устарели"],
  [false, null, "warning", "cloud-off-outline", "Связь с роутером потеряна", "unknown", "clock-outline", "Нет данных"],
  [null, null, "unknown", "cloud-question-outline", "Связь с роутером неизвестна", "unknown", "clock-outline", "Нет данных"],
];
for (const [available, age, connectionTone, cloud, connectionLabel, freshnessTone, clock, freshnessLabel] of states) {
  panel._bootstrap.telemetry = {
    connection_available: available,
    rci_telemetry_received_at: age === null ? null : new Date(Date.now() - age * 1000).toISOString(),
  };
  context.dispatchTelemetry(panel);
  context.dispatchTelemetry(panel);
  const expectStatus = (kind, tone, icon, label) => {
    const node = headerNodes.get(`k100-status-${kind}`);
    assert.equal(node.dataset.tone, tone);
    assert.equal(node.getAttribute("icon"), `mdi:${icon}`);
    assert.equal(node.getAttribute("aria-label"), label);
    assert.equal(node.title, label);
  };
  expectStatus("connection", connectionTone, cloud, connectionLabel);
  expectStatus("freshness", freshnessTone, clock, freshnessLabel);
}
assert.equal(events, states.length, "An unchanged status should not notify the persistent header again");

panel._activeWan = () => "lte";
panel._connection = (role) => ({ state: role === "ethernet_connected" ? "down" : "up" });
panel._bootstrap.telemetry = { connection_available: true, rci_telemetry_received_at: new Date().toISOString() };
wanRates.lte_rx_mbps = [0.025, "Mbit/s"];
const failover = context.renderOverview(panel);
assert.match(failover, /Через 4G LTE/);
const [down, activeLte] = wanCards(failover);
assert.match(down.opening, /data-channel="ethernet" data-state="down"/);
assert.match(activeLte.opening, /data-channel="lte" data-state="active"/);
assert.match(rateDescriptions(activeLte)[0], /Приём роутером · 0,025 Мбит\/с/);

panel._activeWan = () => null;
panel._internet = () => ({ online: null });
panel._connection = () => ({ state: "unknown" });
panel._bootstrap.telemetry.rci_telemetry_received_at = new Date(Date.now() - 91_000).toISOString();
const unknown = context.renderOverview(panel);
assert.match(unknown, /<h1>Состояние неизвестно<\/h1>/);
assert.match(unknown, /Канал не определён/);
for (const card of wanCards(unknown)) {
  assert.match(card.opening, /data-state="unknown"/);
  for (const rate of rateDescriptions(card)) assert.match(rate, /нет данных/);
}
assert.doesNotMatch(unknown, /data-flow="on"/);

const pulses = [];
const lane = { dataset: { direction: "rx" }, querySelector: () => ({
  parentElement: { clientWidth: 18 }, offsetWidth: 5,
  animate: frames => pulses.push([frames[0].transform, frames.at(-1).transform]),
}) };
panel._view = "overview";
panel.shadowRoot = { querySelector: () => ({ querySelectorAll: () => [lane] }) };
let reducedMotion = false;
context.window = { matchMedia: () => ({ matches: reducedMotion }) };
context.pulseFlow(panel);
context.pulseFlow(panel);
assert.deepEqual(pulses, [["translateX(0px)", "translateX(13px)"]]);
reducedMotion = true;
panel._bootstrap.telemetry.rci_telemetry_received_at = new Date().toISOString();
context.pulseFlow(panel);
assert.equal(pulses.length, 1);
