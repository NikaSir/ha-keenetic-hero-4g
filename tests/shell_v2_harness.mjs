import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const frontend = join(root, "custom_components", "keenetic_hero_4g", "frontend");
const source = readFileSync(join(frontend, "nikas-specialized-shell.js"), "utf8");
const context = {};
runInNewContext(`${source}\n;globalThis.shellApi = {
  shouldBlockNikasShellBoundaryMove,
  createNikasShellScrollBoundaryGuard,
};`, context);

const { shouldBlockNikasShellBoundaryMove, createNikasShellScrollBoundaryGuard } = context.shellApi;
const move = (overrides = {}) => shouldBlockNikasShellBoundaryMove({
  deltaX: 0,
  deltaY: 10,
  inViewport: true,
  scrollTop: 0,
  scrollHeight: 1000,
  clientHeight: 500,
  ...overrides,
});

assert.equal(move(), true, "top-edge downward pull must be consumed");
assert.equal(move({ deltaY: -10 }), false, "top-edge upward move must scroll natively");
assert.equal(move({ scrollTop: 250 }), false, "interior movement must scroll natively");
assert.equal(move({ deltaY: -10, scrollTop: 500 }), true, "bottom-edge upward pull must be consumed");
assert.equal(move({ scrollTop: 500 }), false, "bottom-edge downward move must scroll natively");
assert.equal(move({ scrollHeight: 500 }), true, "short view downward movement must be consumed");
assert.equal(move({ deltaY: -10, scrollHeight: 500 }), true, "short view upward movement must be consumed");
assert.equal(move({ inViewport: false }), true, "fixed chrome must not drag the host page");
assert.equal(move({ deltaX: 20, deltaY: 10 }), false, "horizontal-dominant movement must remain untouched");

const listeners = new Map();
const host = {
  addEventListener(type, listener, options) {
    listeners.set(type, { listener, options });
  },
  removeEventListener(type, listener, capture) {
    const registered = listeners.get(type);
    if (registered?.listener === listener && capture === true) listeners.delete(type);
  },
};
const viewport = {
  scrollTop: 0,
  scrollHeight: 1000,
  clientHeight: 500,
  contains: () => false,
};
const cleanup = createNikasShellScrollBoundaryGuard({ host, viewport });
assert.equal(listeners.get("touchstart").options.passive, false, "touch sequence must be cancelable on iOS");
assert.equal(listeners.get("touchmove").options.passive, false, "touchmove must be non-passive");
assert.equal(listeners.get("touchmove").options.capture, true, "touchmove must run in capture phase");

const target = {};
listeners.get("touchstart").listener({
  target,
  touches: [{ clientX: 40, clientY: 100 }],
  composedPath: () => [target, viewport, host],
});
let prevented = false;
listeners.get("touchmove").listener({
  cancelable: true,
  touches: [{ clientX: 40, clientY: 102 }],
  preventDefault: () => { prevented = true; },
});
assert.equal(prevented, false, "tap-sized touch jitter must not be canceled");
listeners.get("touchmove").listener({
  cancelable: true,
  touches: [{ clientX: 40, clientY: 125 }],
  preventDefault: () => { prevented = true; },
});
assert.equal(prevented, true, "top-edge touchmove must be canceled before Home Assistant");
cleanup();
assert.equal(listeners.size, 0, "cleanup must remove every capture listener");

const elements = new Map();
const shadowRoot = {
  activeElement: null,
  getElementById: (id) => elements.get(id),
  querySelectorAll: (selector) => {
    assert.equal(selector, "#k100-tabs button");
    return elements.get("k100-tabs").children;
  },
};

function createElement(id, parent = null) {
  const classes = new Set();
  const attributes = new Map();
  const element = {
    parent,
    children: [],
    dataset: {},
    classList: {
      contains: (name) => classes.has(name),
      toggle(name, enabled) {
        if (enabled) classes.add(name);
        else classes.delete(name);
      },
    },
    setAttribute: (name, value) => attributes.set(name, value),
    getAttribute: (name) => attributes.get(name),
    removeAttribute: (name) => attributes.delete(name),
    focus(options) {
      assert.equal(options.preventScroll, true, "restoring keyboard focus must not scroll the panel");
      shadowRoot.activeElement = element;
    },
    insertBefore(child, reference) {
      for (let focused = shadowRoot.activeElement; focused; focused = focused.parent) {
        if (focused === child) shadowRoot.activeElement = null;
      }
      const previous = child.parent.children;
      previous.splice(previous.indexOf(child), 1);
      element.children.splice(element.children.indexOf(reference), 0, child);
      child.parent = element;
    },
  };
  elements.set(id, element);
  parent?.children.push(element);
  return element;
}

const shell = createElement("k100-shell");
const frame = createElement("k100-header-frame", shell);
const menu = createElement("k100-menu", frame);
const title = createElement("k100-title", frame);
const refresh = createElement("k100-refresh", frame);
const nav = createElement("k100-tabs", shell);
createElement("k100-scale-status", shell);
const overview = createElement("overview", nav);
overview.dataset.view = "overview";
const traffic = createElement("traffic", nav);
traffic.dataset.view = "traffic";

let appClass;
let observed;
let onResize;
const layoutStorage = new Map();
runInNewContext(readFileSync(join(frontend, "keenetic-app-v100.js"), "utf8"), {
  HTMLElement: class { attachShadow() {} },
  location: { hash: "" },
  localStorage: {
    getItem: key => layoutStorage.get(key) ?? null,
    setItem: (key, value) => layoutStorage.set(key, value),
  },
  customElements: {
    get() {},
    define(name, constructor) {
      assert.equal(name, "keenetic-hero-app-panel-v100");
      appClass = constructor;
    },
  },
  ResizeObserver: class {
    constructor(callback) { onResize = callback; }
    observe(target) { observed = target; }
  },
});
const app = Object.assign(Object.create(appClass.prototype), {
  shadowRoot,
  _view: "traffic",
  getBoundingClientRect: () => ({ width: 943 }),
});
app._updateTabs();
title.setAttribute("aria-label", "Роутер · вернуться на главную панель");
shadowRoot.activeElement = traffic;
app._bindHeaderLayout();
assert.equal(observed, app, "layout responds to the Home Assistant panel width");
for (const [width, wide] of [[943, false], [944, true], [1440, true], [943, false]]) {
  onResize([{ contentRect: { width } }]);
  assert.equal(nav.parent, wide ? frame : shell);
  assert.equal(shell.classList.contains("k100-shell--wide"), wide);
  assert.equal(title.getAttribute("aria-label"), wide
    ? "Home Assistant NikaS · вернуться на главную панель"
    : "Роутер · вернуться на главную панель");
  assert.deepEqual(frame.children, wide ? [title, nav, menu, refresh] : [menu, title, refresh]);
  assert.deepEqual(nav.children, [overview, traffic], "moving tabs preserves their nodes");
  assert.equal(traffic.getAttribute("aria-current"), "page", "the selected destination is preserved");
  assert.equal(shadowRoot.activeElement, traffic, "keyboard focus stays on the same tab");
}

const layout = new appClass();
let layoutRenders = 0;
let layoutMessage;
layout._child = { dataset: {}, _scheduleRender: () => { layoutRenders++; } };
layout._showShellStatus = message => { layoutMessage = message; };

function expectLayout(width, selected, effective) {
  layout._applyOverviewLayout(width);
  assert.equal(layout._child._k100SelectedLayout, selected);
  assert.equal(layout._child.dataset.k100OverviewMode, effective);
}

expectLayout(430, "phone", "phone");
expectLayout(849, "phone", "phone");
expectLayout(850, "desktop", "desktop");
assert.equal(layoutRenders, 2, "resize only rerenders the selected mode when it changes");
layout._selectOverviewLayout("phone");
expectLayout(1440, "phone", "phone");
assert.equal(new appClass()._preferredOverviewLayout, "phone", "new instances retain the user's choice");
expectLayout(759, "phone", "phone");
layout._selectOverviewLayout("desktop");
expectLayout(759, "desktop", "phone");
assert.match(layoutMessage, /Вид ПК/);
expectLayout(760, "desktop", "desktop");
assert.equal(new appClass()._preferredOverviewLayout, "desktop", "narrow fallback retains the user's choice");

console.log("Keenetic shell scroll-boundary, adaptive navigation and overview mode checks passed");
