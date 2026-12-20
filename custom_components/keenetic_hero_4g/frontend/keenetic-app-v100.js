const K100_VERSION = "1.0.21";
const K100_ROUTER_ASSET = `/keenetic_hero_4g_static/assets/keenetic-hero-router-v086.webp?v=${K100_VERSION}`;
const K100_RATE_FORMAT = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const K100_RATE_TO_MBPS = new Map([
  ["bit/s", 1e-6], ["kbit/s", 1e-3], ["Mbit/s", 1], ["Gbit/s", 1e3],
  ["B/s", 8e-6], ["kB/s", 8e-3], ["MB/s", 8], ["GB/s", 8e3],
  ["KiB/s", 8 * 1024 / 1e6], ["MiB/s", 8 * 1024 ** 2 / 1e6], ["GiB/s", 8 * 1024 ** 3 / 1e6],
  ["Мбит/с", 1],
]);
const K100_SCALE_MIN = 0.75;
const K100_SCALE_MAX = 2;
const K100_SCALE_SNAP_MIN = 0.97;
const K100_SCALE_SNAP_MAX = 1.03;
const K100_PAN_THRESHOLD = 6;
const K100_TAP_DURATION = 300;
const K100_DOUBLE_TAP_GAP = 420;
const K100_CLICK_GUARD = 460;
const K100_STATUS_TICK_MS = 10_000;
const K100_REFRESH_MINIMUM_MS = 900;
const K100_REFRESH_RESULT_MS = 1400;
const K100_REFRESH_STATES = {
  idle: ["mdi:refresh", "Обновить"],
  busy: ["mdi:refresh", "Обновление данных"],
  success: ["mdi:check", "Запрос обновления выполнен"],
  error: ["mdi:alert-circle-outline", "Не удалось обновить данные"],
};
const K100_CONNECTION_ICONS = {
  up: ["good", "mdi:cloud"],
  down: ["warning", "mdi:cloud-off-outline"],
  unknown: ["unknown", "mdi:cloud-question-outline"],
};
const K100_FRESHNESS_ICONS = {
  current: ["good", "mdi:check-circle-outline"],
  stale: ["warning", "mdi:clock-alert-outline"],
  unknown: ["unknown", "mdi:clock-outline"],
};
const k100Clamp = (value,min,max)=>Math.min(max,Math.max(min,value));
const k100Finite = (value,fallback)=>value!==null&&value!==""&&Number.isFinite(Number(value))?Number(value):fallback;
const K100_CORE = customElements.get("keenetic-hero-panel");
const K100_TABS = [
  ["overview","mdi:view-dashboard-outline","Обзор"],
  ["wan","mdi:web","Каналы"],
  ["failover","mdi:swap-horizontal-bold","Failover"],
  ["traffic","mdi:chart-timeline-variant","Трафик"],
  ["diagnostics","mdi:stethoscope","Диагн."],
];
const K100_VIEW_IDS = new Set([...K100_TABS.map(([view])=>view),"system"]);
const K100_OVERVIEW_LAYOUT_KEY = "nikas:keenetic:overview-layout";
const K100_OVERVIEW_AUTO_DESKTOP_WIDTH = 850;
const K100_OVERVIEW_MIN_DESKTOP_WIDTH = 760;
function k100ViewFromLocation(){const value=(location.hash||"").slice(1).toLowerCase();return K100_VIEW_IDS.has(value)?value:"overview";}

function k100RestoreOverviewLayout() {
  try {
    const stored = localStorage.getItem(K100_OVERVIEW_LAYOUT_KEY);
    if (stored === "phone" || stored === "desktop") return stored;
  } catch (_error) {
    // The automatic layout still works if browser storage is unavailable.
  }
  return "auto";
}

function k100Esc(v){return String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;");}
function k100StatusIcon(kind, [tone, icon], label) {
  const question = kind === "freshness"
    ? '<ha-icon class="k100-status-question" icon="mdi:help" aria-hidden="true"></ha-icon>'
    : "";
  return `<span id="k100-status-${kind}" class="k100-status-icon k100-status-${kind}" data-tone="${tone}" role="img" aria-label="${k100Esc(label)}" title="${k100Esc(label)}"><ha-icon icon="${icon}" aria-hidden="true"></ha-icon>${question}</span>`;
}
function k100DispatchTelemetry(panel) {
  const { reachability, connectionLabel, freshness, freshnessLabel } = panel._telemetry();
  const key = `${reachability}:${freshness}`;
  if (key === panel._k100TelemetryKey) return false;
  panel._k100TelemetryKey = key;
  panel.dispatchEvent(new CustomEvent("keenetic-telemetry-status", {
    detail: { reachability, connectionLabel, freshness, freshnessLabel },
  }));
  return true;
}

function k100FlowRate(panel, role, trusted) {
  if (!trusted) return null;
  const value = panel._numeric(role);
  const unit = panel._stateObj(role)?.attributes?.unit_of_measurement;
  const rate = value * (unit ? K100_RATE_TO_MBPS.get(unit) : 1);
  return Number.isFinite(value) && Number.isFinite(rate) && rate >= 0 ? rate : null;
}

function k100FlowChannel(panel, channel, name, active, trusted) {
  const connection = panel._connection(`${channel}_connected`).state;
  const rx = k100FlowRate(panel, `${channel}_rx_mbps`, trusted);
  const tx = k100FlowRate(panel, `${channel}_tx_mbps`, trusted);
  if (active === channel) return { channel, name, state: "active", label: "Активный канал", rx, tx };
  if (connection === "up") {
    const label = channel === "lte" && active === "ethernet" ? "Резерв готов" : "Канал доступен";
    return { channel, name, state: "standby", label, rx, tx };
  }
  const down = connection === "down";
  return { channel, name, state: down ? "down" : "unknown", label: down ? "Недоступен" : "Нет данных", rx, tx };
}

function k100FlowRateLabel(direction, rate) {
  const incoming = direction === "rx";
  const label = incoming ? "Приём роутером" : "Передача роутером";
  const value = rate === null ? "—" : rate > 0 && rate < 0.001 ? "< 0,001" : K100_RATE_FORMAT.format(rate);
  const description = rate === null ? `${label} · нет данных` : `${label} · ${value} Мбит/с`;
  return `<span class="k100-flow-rate" data-direction="${direction}" aria-label="${k100Esc(description)}"><span aria-hidden="true">${incoming ? "↓" : "↑"}</span> <strong>${k100Esc(value)}</strong></span>`;
}

function k100FlowCard({ channel, name, state, label, rx, tx }) {
  return `<div class="k100-flow-channel" data-channel="${channel}" data-state="${state}">
    <strong>${name}</strong><span>${label}</span>
    <div class="k100-flow-rates">${k100FlowRateLabel("rx", rx)}${k100FlowRateLabel("tx", tx)}</div>
  </div>`;
}

function k100FlowLink({ channel, state, rx, tx }) {
  const available = state === "active" || state === "standby";
  return `<div class="k100-flow-link" data-channel="${channel}" data-state="${state}">
    ${[["rx", rx], ["tx", tx]].map(([direction, rate]) => `<span class="k100-flow-lane" data-direction="${direction}" data-flow="${available && rate > 0 ? "on" : "off"}"><span class="k100-flow-end"><i class="k100-flow-arrow"></i><i class="k100-flow-pulse"></i></span></span>`).join("")}
  </div>`;
}

function k100FlowMap(panel, active, telemetry) {
  const channels = [
    k100FlowChannel(panel, "ethernet", "Ethernet", active, telemetry.trusted),
    k100FlowChannel(panel, "lte", "4G LTE", active, telemetry.trusted),
  ];
  return `<article class="k100-flow" aria-labelledby="k100-flow-title">
    <div class="k100-flow-heading"><h2 id="k100-flow-title">Поток данных</h2><span>Мбит/с</span></div>
    <div class="k100-flow-map">
      ${channels.map(k100FlowCard).join("")}
      <div class="k100-flow-links" aria-hidden="true">${channels.map(k100FlowLink).join("")}</div>
      <div class="k100-flow-router"><img src="${K100_ROUTER_ASSET}" alt=""><strong>Роутер</strong></div>
      <div class="k100-flow-lan-link" aria-hidden="true"></div>
      <div class="k100-flow-lan"><strong>LAN</strong><span>Локальная сеть</span></div>
    </div>
    <div class="k100-flow-legend"><span>↓ Приём роутером</span><span>↑ Передача роутером</span></div>
    <p class="k100-flow-caption">Скорость WAN за последний опрос</p>
  </article>`;
}

function k100PulseFlow(panel) {
  const sample = panel._bootstrap?.telemetry?.rci_telemetry_received_at;
  if (panel._view !== "overview" || !sample || sample === panel._k100FlowSample) return;
  const flow = panel.shadowRoot.querySelector(".k100-flow");
  if (!flow) return;
  panel._k100FlowSample = sample;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const lane of flow.querySelectorAll('.k100-flow-lane[data-flow="on"]')) {
    const pulse = lane.querySelector(".k100-flow-pulse");
    const distance = Math.max(0, pulse.parentElement.clientWidth - pulse.offsetWidth);
    const receiving = lane.dataset.direction === "rx";
    pulse.animate([
      { transform: `translateX(${receiving ? 0 : distance}px)`, opacity: 0 },
      { opacity: 1, offset: 0.25 },
      { transform: `translateX(${receiving ? distance : 0}px)`, opacity: 0 },
    ], { duration: 650, easing: "ease-out" });
  }
}
function k100OverviewHero(panel, title, activeName, active, online) {
  const selected = panel._k100SelectedLayout || "phone";
  const onlineTone = active && online === true ? "is-online" : "";
  const route = active ? (online === true ? `Через ${activeName}` : `Маршрут · ${activeName}`) : activeName;
  return `<article class="k100-hero">
    <div class="k100-copy">
      <h1>${k100Esc(title)}</h1>
      <p>Keenetic Hero 4G+</p>
      <span class="k100-hero-route ${onlineTone}">${k100Esc(route)}</span>
    </div>
    <div class="k100-hero-thumbnail">
      <img src="${K100_ROUTER_ASSET}" alt="">
    </div>
    <div class="k100-hero-actions">
      <button type="button" class="k100-hero-traffic" data-view="traffic">Трафик</button>
      <div class="k100-hero-layouts" role="group" aria-label="Вид обзора">
        <button type="button" data-k100-layout="phone" aria-pressed="${selected === "phone"}" aria-label="Телефон" title="Телефон"><ha-icon icon="mdi:cellphone" aria-hidden="true"></ha-icon></button>
        <button type="button" data-k100-layout="desktop" aria-pressed="${selected === "desktop"}" aria-label="ПК" title="ПК"><ha-icon icon="mdi:monitor" aria-hidden="true"></ha-icon></button>
      </div>
    </div>
  </article>`;
}
function k100Metric(panel,role,icon,label,value,wide=""){const id=role?panel._entityId?.(role):null;return `<div class="k100-metric ${wide}"${id?` data-entity="${k100Esc(id)}" tabindex="0"`:""}><ha-icon icon="${icon}"></ha-icon><div><span>${k100Esc(label)}</span><strong>${k100Esc(value)}</strong></div></div>`;}
function k100Overview(panel){
  const internet=panel._internet();const telemetry=panel._telemetry();const active=panel._activeWan();
  const activeName=active==="ethernet"?"Ethernet":active==="lte"?"4G LTE":"Канал не определён";
  const heroTitle = {
    ha_disconnected: "Нет связи с HA",
    stale: "Данные устарели",
  }[internet.reason] ?? (internet.online === true ? "Интернет работает" : internet.online === false ? "Нет подключения" : "Состояние неизвестно");
  const alertLabel = telemetry.reachability === "down" ? telemetry.connectionLabel : telemetry.label;
  const ping=active==="lte"?"lte_ping":active==="ethernet"?"ethernet_ping":null;
  const loss=active==="lte"?"lte_packet_loss":active==="ethernet"?"ethernet_packet_loss":null;
  const rx=active==="lte"?"lte_rx_mbps":active==="ethernet"?"ethernet_rx_mbps":null;
  const tx=active==="lte"?"lte_tx_mbps":active==="ethernet"?"ethernet_tx_mbps":null;
  const ip=active==="lte"?"lte_wan_ipv4":active==="ethernet"?"ethernet_wan_ipv4":null;
  const uptime=active==="lte"?"lte_interface_uptime":active==="ethernet"?"ethernet_interface_uptime":null;
  const link=active==="lte"?"lte_rsrp":active==="ethernet"?"ethernet_link_speed":null;
  const linkLabel=active==="lte"?"Сигнал":"Link";
  const linkValue=active==="lte"?panel._display("lte_rsrp","—"):active==="ethernet"?panel._display("ethernet_link_speed","—"):"—";
  return `<section class="k100-overview">
    ${k100OverviewHero(panel, heroTitle, activeName, active, internet.online)}
    ${k100FlowMap(panel, active, telemetry)}
    <article class="k100-active-card">
      <div class="k100-active-head"><ha-icon icon="${active==="lte"?"mdi:radio-tower":active==="ethernet"?"mdi:ethernet":"mdi:lan-disconnect"}" aria-hidden="true"></ha-icon><strong>${k100Esc(activeName)}</strong><span class="${active?"ok":"unknown"}"><i></i>${active?"Активен":"Нет данных"}</span><button type="button" data-view="wan" aria-label="Открыть каналы"><ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon></button></div>
      <div class="k100-grid">
        ${k100Metric(panel,ping,"mdi:earth","Ping",active?panel._display(ping,"—"):"—")}
        ${k100Metric(panel,loss,"mdi:shield-check-outline","Потеря пакетов",active?panel._display(loss,"—"):"—")}
        ${k100Metric(panel,null,"mdi:timer-outline","Телеметрия",telemetry.age===null?"—":`${Math.round(telemetry.age)} с`)}
        ${k100Metric(panel,link,"mdi:link-variant",linkLabel,linkValue)}
        ${k100Metric(panel,rx,"mdi:download-network-outline","RX",active?panel._display(rx,"—"):"—")}
        ${k100Metric(panel,tx,"mdi:upload-network-outline","TX",active?panel._display(tx,"—"):"—")}
        ${k100Metric(panel,ip,"mdi:ip-network-outline","WAN IP",active?panel._display(ip,"—"):"—","wide")}
        ${k100Metric(panel,uptime,"mdi:clock-outline","Uptime",active?panel._display(uptime,"—"):"—")}
      </div>
    </article>
    <div class="k100-alert ${telemetry.trusted?"hidden":telemetry.tone}"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><div><strong>${k100Esc(alertLabel)}</strong><span>${k100Esc(telemetry.detail)}</span></div></div>
  </section>`;
}

function k100InstallCore(){
  if(!K100_CORE||K100_CORE.prototype.__k100)return;K100_CORE.prototype.__k100=true;
  K100_CORE.prototype._renderOverview=function(){return k100Overview(this);};
  const connect = K100_CORE.prototype.connectedCallback;
  K100_CORE.prototype.connectedCallback = function (...args) {
    connect.apply(this, args);
    this._refreshTimer = window.setInterval(() => {
      // Freshness can expire even if Home Assistant sends no new state.
      const telemetryChanged = k100DispatchTelemetry(this);
      if (telemetryChanged || this._internet().reason !== this._k100InternetReason) this._scheduleRender();
      this._maybeRefreshIndicatorV075();
    }, K100_STATUS_TICK_MS);
  };
  const oldMount=K100_CORE.prototype._mountStableDomV075;
  if(oldMount)K100_CORE.prototype._mountStableDomV075=function(...args){const r=oldMount.apply(this,args);k100InstallStyles(this.shadowRoot);return r;};
  const oldRender=K100_CORE.prototype._render;
  K100_CORE.prototype._render = function (...args) {
    const result = oldRender.apply(this, args);
    k100InstallStyles(this.shadowRoot);
    k100DispatchTelemetry(this);
    this._k100InternetReason = this._internet().reason;
    k100PulseFlow(this);
    return result;
  };
}
function k100InstallStyles(root) {
  if (!root || root.querySelector("style[data-k100]")) return;
  const style = document.createElement("style");
  style.dataset.k100 = "1";
  style.textContent = `
:host{height:100%!important;min-height:100%!important}
.shell{width:100%!important;height:100%!important;min-height:100%!important;margin:0!important;padding:0!important;display:flex!important;flex-direction:column!important}
.shell>main{display:flex!important;flex:1 1 auto;min-height:0!important}
.v075-view-slot{width:100%;min-height:100%!important;flex:1 0 auto}
.v075-view-slot[data-view-v075="overview"]{container:k100-overview / inline-size}

.k100-overview{display:grid;align-content:start;gap:12px;min-height:100%;color:var(--primary-text-color)}
.k100-hero,.k100-flow,.k100-active-card,.k100-alert{min-width:0;border:1px solid var(--divider-color);border-radius:16px;background:var(--card-background-color)}
.k100-hero{--k100-hero-thumb:94px;grid-area:hero;display:grid;grid-template-columns:minmax(0,1fr) var(--k100-hero-thumb) 94px;align-items:center;gap:8px;padding:12px}
.k100-copy{min-width:0;overflow-wrap:anywhere}
.k100-copy h1{margin:0;font-size:25px;line-height:1.15}
.k100-copy p{margin:5px 0 0;font-size:13px;line-height:1.3;color:var(--secondary-text-color)}
.k100-hero-route{display:flex;align-items:baseline;gap:5px;margin-block-start:5px;font-size:12px;font-weight:700;color:var(--secondary-text-color)}
.k100-hero-route::before{content:"";inline-size:6px;block-size:6px;flex:none;border-radius:50%;background:currentColor}
.k100-hero-route.is-online{color:light-dark(#236340,#8bd1a6)}
.k100-hero-thumbnail{display:grid;place-items:center;box-sizing:border-box;inline-size:var(--k100-hero-thumb);block-size:var(--k100-hero-thumb);padding:6px;border:1px solid var(--k100-warm-border);border-radius:12px;background:var(--k100-warm)}
.k100-hero-thumbnail img{inline-size:100%;block-size:100%;min-block-size:0;object-fit:contain}
.k100-hero-actions,.k100-hero-layouts{display:grid;gap:6px}
.k100-hero-layouts{grid-template-columns:repeat(2,44px)}
.k100-hero-actions button{box-sizing:border-box;min-block-size:44px;padding:0;border:1px solid var(--divider-color);border-radius:8px;font:inherit;color:var(--primary-text-color);background:var(--card-background-color);cursor:pointer}
.k100-hero-actions .k100-hero-traffic{background:#f5c443;border-color:transparent;color:#201604;font-size:14px;font-weight:700}
.k100-hero-layouts button{display:grid;place-items:center;inline-size:44px;block-size:44px}
.k100-hero-layouts button[aria-pressed="true"]{border-color:var(--primary-text-color);background:var(--k100-selection)}
.k100-hero-layouts ha-icon{--mdc-icon-size:20px}
.k100-hero-actions button:focus-visible{outline:2px solid var(--k100-focus);outline-offset:2px}
@container k100-overview (max-width:335px){
  .k100-hero{--k100-hero-thumb:68px;gap:6px;padding:9px}
  .k100-hero .k100-copy h1{font-size:20px}
  .k100-copy p{font-size:12px}
}

.k100-flow{grid-area:flow;padding:12px}
.k100-flow-heading{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-block-end:12px}
.k100-flow-heading h2{margin:0;font-size:21px;line-height:1.2}
.k100-flow-heading>span,.k100-flow-caption{color:var(--secondary-text-color);font-size:12px}
.k100-flow-map{
  display:grid;
  grid-template-columns:minmax(0,3fr) minmax(17px,.75fr) minmax(58px,1.55fr) minmax(12px,.68fr) minmax(56px,1.55fr);
  grid-template-areas:"ethernet wan-link router lan-link lan" "lte wan-link router lan-link lan";
  grid-template-rows:repeat(2,minmax(76px,1fr));row-gap:12px;align-items:center
}
.k100-flow-channel{
  display:grid;align-content:center;gap:4px;box-sizing:border-box;min-width:0;align-self:stretch;
  padding:8px 10px;border:1px solid var(--flow-border,var(--divider-color));border-radius:12px;
  color:var(--flow-ink,var(--secondary-text-color));background:var(--flow-fill,var(--card-background-color))
}
.k100-flow-channel[data-channel="ethernet"]{grid-area:ethernet}
.k100-flow-channel[data-channel="lte"]{grid-area:lte}
.k100-flow-channel>strong{font-size:15px}
.k100-flow-channel>span,.k100-flow-lan>span{font-size:12px;line-height:1.2;overflow-wrap:anywhere}
.k100-flow-rates{display:flex;flex-wrap:wrap;gap:2px 8px;align-items:baseline;margin-block-start:2px}
.k100-flow-rate{display:inline-flex;align-items:baseline;gap:3px;font-size:14px;white-space:nowrap;font-variant-numeric:tabular-nums}
.k100-flow-channel[data-state="active"],.k100-flow-link[data-state="active"]{
  --flow-ink:light-dark(#236340,#8bd1a6);--flow-fill:light-dark(#eaf6ed,#213a2d);--flow-border:light-dark(#a3cbb0,#3e674d)
}
.k100-flow-channel[data-state="standby"],.k100-flow-link[data-state="standby"]{
  --flow-ink:light-dark(#1d617a,#92cbe0);--flow-fill:light-dark(#eaf4f8,#203743);--flow-border:light-dark(#a4c7d6,#3d6477)
}
.k100-flow-channel[data-state="down"],.k100-flow-link[data-state="down"]{
  --flow-ink:light-dark(#85520c,#f4c178);--flow-fill:light-dark(#fff3de,#3d3021);--flow-border:light-dark(#dbbd89,#795d35)
}
.k100-flow-router,.k100-flow-lan{
  display:grid;justify-items:center;gap:5px;min-width:0;box-sizing:border-box;
  padding:8px 4px;border:1px solid var(--divider-color);border-radius:12px;text-align:center
}
.k100-flow-router{grid-area:router;background:var(--k100-warm);border-color:var(--k100-warm-border)}
.k100-flow-router img{display:block;width:min(100%,52px);height:44px;object-fit:contain}
.k100-flow-router strong{font-size:12px}
.k100-flow-lan{grid-area:lan;background:var(--k100-background)}
.k100-flow-lan strong{font-size:14px}
.k100-flow-lan>span{color:var(--secondary-text-color)}
.k100-flow-lan-link{grid-area:lan-link;border-block-start:2px solid var(--secondary-text-color);opacity:.65}

.k100-flow-links{grid-area:wan-link;position:relative;align-self:stretch}
.k100-flow-link{position:absolute;inset:0;color:var(--flow-ink,var(--secondary-text-color));--flow-stroke:dashed}
.k100-flow-link[data-state="active"]{--flow-stroke:solid}
.k100-flow-link:not([data-state="active"]):not(:has([data-flow="on"])) [data-direction="tx"]{display:none}
.k100-flow-lane{
  position:absolute;inset-inline:0;inset-block-start:var(--lane-top);
  block-size:calc(var(--lane-bottom) - var(--lane-top));pointer-events:none
}
.k100-flow-link[data-channel="ethernet"] [data-direction="rx"]{--lane-top:21%;--lane-bottom:39%;--lane-turn:62%}
.k100-flow-link[data-channel="ethernet"] [data-direction="tx"]{--lane-top:30%;--lane-bottom:48%;--lane-turn:38%}
.k100-flow-link[data-channel="lte"] [data-direction="rx"]{--lane-top:53%;--lane-bottom:71%;--lane-turn:38%}
.k100-flow-link[data-channel="lte"] [data-direction="tx"]{--lane-top:62%;--lane-bottom:80%;--lane-turn:62%}
.k100-flow-lane::before,.k100-flow-end{position:absolute;box-sizing:border-box;block-size:100%}
.k100-flow-lane::before{
  content:"";inset-inline:0 auto;inline-size:var(--lane-turn);
  border-inline-end:2px var(--flow-stroke) currentColor;border-block-start:2px var(--flow-stroke) currentColor
}
.k100-flow-end{
  inset-inline:var(--lane-turn) 0;border-block-end:2px var(--flow-stroke) currentColor;
  --lane-tip:100%;
}
.k100-flow-link[data-channel="lte"] .k100-flow-lane::before{border-block-start:0;border-block-end:2px var(--flow-stroke) currentColor}
.k100-flow-link[data-channel="lte"] .k100-flow-end{border-block-end:0;border-block-start:2px var(--flow-stroke) currentColor;--lane-tip:0%}
.k100-flow-arrow,.k100-flow-pulse{display:none;position:absolute;inset-block-start:var(--lane-tip)}
.k100-flow-lane[data-flow="on"] .k100-flow-arrow,.k100-flow-lane[data-flow="on"] .k100-flow-pulse{display:block}
.k100-flow-arrow{
  inline-size:5px;block-size:5px;border-block-start:2px solid currentColor;border-inline-end:2px solid currentColor;
  inset-inline-end:3px;transform:translateY(-50%) rotate(45deg)
}
.k100-flow-lane[data-direction="tx"] .k100-flow-arrow{inset-inline:3px auto;transform:translateY(-50%) rotate(225deg)}
.k100-flow-pulse{inset-inline-start:0;margin-block-start:-2px;inline-size:5px;block-size:5px;border-radius:50%;background:currentColor;opacity:0}
@media (prefers-reduced-motion: reduce){.k100-flow-pulse{display:none!important}}

.k100-flow-legend{
  display:flex;flex-wrap:wrap;gap:3px 14px;padding-block-start:8px;margin-block-start:12px;
  border-block-start:1px solid var(--divider-color);font-size:12px;color:var(--secondary-text-color)
}
.k100-flow-caption{margin:5px 0 0}
.k100-active-head .ok{color:light-dark(#236340,#8bd1a6)}
.k100-active-head .unknown,.k100-alert.unknown{color:var(--secondary-text-color)}
.k100-alert.warn{color:light-dark(#85520c,#f4c178);background:light-dark(#fff3de,#3d3021);border-color:light-dark(#dbbd89,#795d35)}
.k100-alert.bad{color:light-dark(#9e3239,#ffadb0);background:light-dark(#fff0f0,#43292e);border-color:light-dark(#e5b3b5,#865155)}
.k100-alert{grid-area:alert;display:flex;align-items:center;gap:10px;padding:10px 12px}
.k100-alert>ha-icon{--mdc-icon-size:25px;flex:none}
.k100-alert strong,.k100-alert span{display:block}
.k100-alert strong{font-size:15px}
.k100-alert span{font-size:13px;line-height:1.25;margin-top:2px;color:var(--secondary-text-color)}
.k100-alert.hidden{display:none}

.k100-active-card{grid-area:active;overflow:hidden}
.k100-active-head{min-height:54px;display:flex;align-items:center;gap:8px;padding:5px 10px}
.k100-active-head>ha-icon,.k100-metric>ha-icon{color:var(--secondary-text-color);--mdc-icon-size:22px;flex:none}
.k100-active-head>strong{font-size:17px;overflow-wrap:anywhere}
.k100-active-head>span{display:flex;align-items:center;gap:5px;font-size:12px;font-weight:700}
.k100-active-head i{width:8px;height:8px;border-radius:50%;background:currentColor;flex:none}
.k100-active-head button{display:grid;place-items:center;margin-inline-start:auto;inline-size:44px;block-size:44px;flex:none;border:1px solid var(--k100-warm-border);border-radius:12px;background:var(--k100-warm);color:var(--primary-text-color);cursor:pointer}
.k100-active-head button:focus-visible,.k100-metric[tabindex]:focus-visible{outline:2px solid var(--k100-focus);outline-offset:-3px}
.k100-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;padding-block-start:1px;background:var(--divider-color)}
.k100-metric{box-sizing:border-box;min-height:65px;min-width:0;padding:8px;display:flex;align-items:center;gap:7px;background:var(--card-background-color)}
.k100-metric>div{min-width:0;overflow-wrap:anywhere}
.k100-metric span,.k100-metric strong{display:block}
.k100-metric span{font-size:12px;color:var(--secondary-text-color);font-weight:600}
.k100-metric strong{font-size:15px;margin-top:2px;font-variant-numeric:tabular-nums}
.k100-metric.wide{grid-column:span 2}

.k100-overview{grid-template-columns:minmax(0,1fr);grid-template-areas:"hero" "flow" "active" "alert"}
:host([data-k100-overview-mode="desktop"]) .k100-overview{
  grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);grid-template-areas:"hero hero" "flow active" "alert alert";align-items:start
}
@container k100-overview (max-width:380px){
  .k100-overview{gap:8px}
  .k100-flow{padding:9px}
  .k100-flow-channel{padding-inline:6px}
  .k100-flow-rate{font-size:13px}
  .k100-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .k100-metric.wide{grid-column:auto}
}
`;
  root.append(style);
}

class KeeneticHeroAppPanelV100 extends HTMLElement{
  constructor(){super();this.attachShadow({mode:"open"});this._hass=null;this._panel=null;this._route=null;this._child=null;this._view=k100ViewFromLocation();this._preferredOverviewLayout=k100RestoreOverviewLayout();this._zoom={scale:1,x:0,y:0};this._zoomSession=null;this._lastTwoFingerTap=0;this._suppressClicksUntil=0;this._returnRoute=null;this._sentPanel=null;this._sentRoute=null;this._sentHass=null;this._refreshRequest=null;this._hashHandler=()=>{const view=k100ViewFromLocation();if(view!==this._view)this._setView(view,false);};}
  set hass(v){this._hass=v;this._mount();this._syncChild();} set panel(v){this._panel=v;if(!this._returnRoute)this._returnRoute=captureNikasShellReturnRoute({panelId:"keenetic",parentRoute:v?.config?.parent_route,safeReturnRoute:"/home/overview"});this._mount();this._syncChild();} set route(v){this._route=v;this._mount();this._syncChild();}
  connectedCallback(){this._mount();this._bindHeaderLayout();this._bind();this._bindScrollBoundaryGuard();window.addEventListener("hashchange",this._hashHandler);}
  disconnectedCallback() {
    this._headerLayoutObserver?.disconnect();
    this._headerLayoutObserver = null;
    this._unbind();
    this._unbindScrollBoundaryGuard();
    window.removeEventListener("hashchange", this._hashHandler);
    this._refreshRequest = null;
    clearTimeout(this._refreshResultTimer);
    clearTimeout(this._scaleStatusTimer);
    this._setRefreshState("idle");
    this.shadowRoot.getElementById("k100-scale-status")?.classList.remove("visible");
  }

  _zoomKey(){return `nikas:panel-transform:v2:${location.pathname}:keenetic:panel`;}
  _restoreZoom(){
    let state={scale:1,x:0,y:0};
    let resetTo100=true;
    try{
      const stored=JSON.parse(localStorage.getItem(this._zoomKey())||"null");
      if(stored){
        const scale=k100Clamp(k100Finite(stored.scale,1),K100_SCALE_MIN,K100_SCALE_MAX);
        state={scale,x:k100Finite(stored.x,0),y:k100Finite(stored.y,0)};
        resetTo100=scale>=K100_SCALE_SNAP_MIN&&scale<=K100_SCALE_SNAP_MAX;
      }
    }catch(_error){}
    if(resetTo100)state={scale:1,x:0,y:0};
    else if(state.scale<=1)state={scale:state.scale,x:0,y:0};
    this._zoom=state;
    return resetTo100;
  }
  _saveZoom(){try{localStorage.setItem(this._zoomKey(),JSON.stringify(this._zoom));}catch(_error){}}
  _zoomBounds(scale=this._zoom.scale){
    const viewport=this.shadowRoot.getElementById("k100-work");
    const stage=this.shadowRoot.getElementById("k100-stage");
    if(!viewport||!stage||scale<=1)return{minX:0,minY:0};
    const width=Math.max(stage.offsetWidth,stage.scrollWidth,1);
    const height=Math.max(stage.offsetHeight,stage.scrollHeight,1);
    return{minX:Math.min(0,viewport.clientWidth-width*scale),minY:Math.min(0,viewport.clientHeight-height*scale)};
  }
  _clampZoom(scale,x,y){
    const safeScale=k100Clamp(k100Finite(scale,1),K100_SCALE_MIN,K100_SCALE_MAX);
    if(safeScale<=1)return{scale:safeScale,x:0,y:0};
    const bounds=this._zoomBounds(safeScale);
    return{scale:safeScale,x:k100Clamp(k100Finite(x,0),bounds.minX,0),y:k100Clamp(k100Finite(y,0),bounds.minY,0)};
  }
  _applyZoom(){
    const viewport=this.shadowRoot.getElementById("k100-work");
    const stage=this.shadowRoot.getElementById("k100-stage");
    if(!viewport||!stage)return;
    const zoomed=this._zoom.scale>1.0001;
    if(!zoomed)this._zoom={scale:this._zoom.scale,x:0,y:0};
    viewport.classList.toggle("zoomed",zoomed);
    stage.style.transform=Math.abs(this._zoom.scale-1)<.0001?"none":`translate3d(${this._zoom.x}px,${this._zoom.y}px,0) scale(${this._zoom.scale})`;
  }
  _clampAndApplyZoom(persist=true){this._zoom=this._clampZoom(this._zoom.scale,this._zoom.x,this._zoom.y);this._applyZoom();if(persist)this._saveZoom();}
  _showShellStatus(message, duration = 1100){
    const status=this.shadowRoot.getElementById("k100-scale-status");if(!status)return;
    status.textContent=message;
    status.classList.add("visible");clearTimeout(this._scaleStatusTimer);this._scaleStatusTimer=setTimeout(()=>status.classList.remove("visible"),duration);
  }
  _showScaleStatus(){this._showShellStatus("Масштаб 100%");}
  _setRefreshState(state) {
    const button = this.shadowRoot.getElementById("k100-refresh");
    if (!button) return;
    const [icon, label] = K100_REFRESH_STATES[state];
    button.dataset.state = state;
    button.disabled = state === "busy";
    if (button.disabled) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
    button.setAttribute("aria-label", label);
    button.querySelector("ha-icon").setAttribute("icon", icon);
  }

  async _runManualRefresh() {
    if (this._refreshRequest || !this.isConnected) return;
    clearTimeout(this._refreshResultTimer);
    const request = Symbol();
    this._refreshRequest = request;
    this._setRefreshState("busy");
    this._showShellStatus("Обновление данных…");

    const minimum = new Promise(resolve => setTimeout(resolve, K100_REFRESH_MINIMUM_MS));
    let succeeded = false;
    try {
      succeeded = await this._child?._refreshNow?.() === true;
    } catch (_error) {
      // Keep transport errors out of the user-facing feedback.
    }
    await minimum;
    if (this._refreshRequest !== request || !this.isConnected) return;

    this._refreshRequest = null;
    const state = succeeded ? "success" : "error";
    this._setRefreshState(state);
    this._showShellStatus(K100_REFRESH_STATES[state][1], K100_REFRESH_RESULT_MS);
    this._refreshResultTimer = setTimeout(() => this._setRefreshState("idle"), K100_REFRESH_RESULT_MS);
  }
  _resetZoom(showStatus=false){
    this._zoom={scale:1,x:0,y:0};
    const viewport=this.shadowRoot.getElementById("k100-work");if(viewport){viewport.scrollLeft=0;viewport.scrollTop=0;}
    this._applyZoom();this._saveZoom();if(showStatus)this._showScaleStatus();
  }
  _resetZoomPosition(){
    const viewport=this.shadowRoot.getElementById("k100-work");if(viewport){viewport.scrollLeft=0;viewport.scrollTop=0;}
    this._zoom=this._clampZoom(this._zoom.scale,0,0);this._applyZoom();this._saveZoom();
  }
  _cancelPendingHold(target){
    if(!target?.dispatchEvent)return;
    const init={bubbles:true,composed:true,cancelable:false,pointerType:"touch"};
    target.dispatchEvent(typeof PointerEvent==="function"?new PointerEvent("pointercancel",init):new Event("pointercancel",init));
  }
  _guardActivation(event){
    if(Date.now()>=this._suppressClicksUntil)return;
    event.preventDefault();event.stopPropagation();event.stopImmediatePropagation?.();
  }

  _bindScrollBoundaryGuard(){
    if(this._scrollGuardCleanup)return;
    const viewport=this.shadowRoot.getElementById("k100-work");if(!viewport)return;
    this._scrollGuardCleanup=createNikasShellScrollBoundaryGuard({host:this,viewport});
  }
  _unbindScrollBoundaryGuard(){this._scrollGuardCleanup?.();this._scrollGuardCleanup=null;}

  _mount(){if(!this.shadowRoot.getElementById("k100-shell")){this.shadowRoot.innerHTML=`<style data-k100-shell-v106>${nikasShellV2Styles()}
:host{color-scheme:light dark}
#k100-shell{
  --k100-background:light-dark(#f5f5f5,var(--primary-background-color,#171717));
  --k100-surface:light-dark(#fbfbfb,var(--card-background-color,#242424));
  --k100-border:light-dark(#d9d8d6,var(--divider-color,#444));
  --k100-text:light-dark(#161616,var(--primary-text-color,#f3f3f3));
  --k100-muted:light-dark(#575757,var(--secondary-text-color,#bdbdbd));
  --k100-warm:light-dark(#f4f1ee,color-mix(in srgb,#8a7969 14%,var(--card-background-color,#242424)));
  --k100-warm-border:light-dark(#d8d3cd,color-mix(in srgb,#8a7969 30%,var(--divider-color,#444)));
  --k100-selection:color-mix(in srgb,#f5c443 24%,var(--k100-surface));
  --k100-focus:light-dark(#886418,#efc35a);
  --k100-frame-inset:16px;
  background:var(--k100-background);
  color:var(--k100-text)
}
.k100-header{
  display:block;
  padding:env(safe-area-inset-top,0px) 0 0;
  background:color-mix(in srgb,var(--k100-background) 97%,transparent);
  border-color:color-mix(in srgb,var(--k100-border) 70%,transparent)
}
.k100-header-frame{
  inline-size:100%;
  max-inline-size:1280px;
  block-size:100%;
  min-inline-size:0;
  margin-inline:auto;
  padding-inline:calc(var(--k100-frame-inset) + env(safe-area-inset-left,0px))
    calc(var(--k100-frame-inset) + env(safe-area-inset-right,0px));
  display:grid;
  grid-template-columns:48px minmax(0,1fr) 48px;
  align-items:center
}
.k100-title{
  min-inline-size:0;
  color:var(--k100-text);
  border-color:var(--k100-warm-border);
  background:var(--k100-warm)
}
.k100-title strong{font-size:22px;font-weight:700;text-overflow:clip}
.k100-title small{font-size:clamp(11px,calc(2.7273cqi + 2.2727px),14px);font-weight:500;white-space:nowrap;color:var(--k100-muted)}
.k100-title-copy{min-inline-size:0}
.k100-title .k100-brand-label,.k100-brand-icon{display:none}
.k100-title-line,.k100-status-icons{display:flex;align-items:center;justify-content:center}
.k100-title-line{gap:6px;min-inline-size:0}
.k100-status-icons{gap:4px;flex:none}
.k100-status-icon{position:relative;display:grid;place-items:center;inline-size:18px;block-size:18px}
.k100-status-icon>ha-icon{--mdc-icon-size:18px}
.k100-status-icon[data-tone="good"]{color:light-dark(#23763f,#66c78b)}
.k100-status-icon[data-tone="warning"]{color:light-dark(#a55308,#f5ae53)}
.k100-status-icon[data-tone="unknown"]{color:light-dark(#5b6874,#a6afb7)}
.k100-status-icon>.k100-status-question{display:none;position:absolute;inset-inline-end:-2px;inset-block-end:0;--mdc-icon-size:9px;border-radius:50%;background:var(--k100-warm)}
.k100-status-icon[data-tone="unknown"]>.k100-status-question{display:block}
.k100-title:active{border-color:var(--k100-focus);background:var(--k100-selection)}
.k100-side{color:var(--k100-text);background:var(--k100-surface);border-color:var(--k100-border);border-radius:8px}
.k100-title:focus-visible,.k100-side:focus-visible,.k100-tabs button:focus-visible{outline:2px solid var(--k100-focus);outline-offset:2px}
.k100-work{background:var(--k100-background)}
.k100-stage>keenetic-hero-panel{
  --primary-background-color:var(--k100-background);
  --ha-card-background:var(--k100-surface);
  --card-background-color:var(--k100-surface);
  --divider-color:var(--k100-border);
  --primary-text-color:var(--k100-text);
  --secondary-text-color:var(--k100-muted)
}
.k100-tabs{background:var(--k100-surface);border-color:var(--k100-border)}
.k100-tabs .nikas-shell__tab{color:var(--k100-muted);border-radius:12px}
.k100-tabs .nikas-shell__tab.active{color:var(--k100-text);background:var(--k100-selection)}
.k100-tabs ha-icon{--mdc-icon-size:20px;flex-basis:20px}
.k100-shell--wide{grid-template-areas:"header" "viewport";grid-template-rows:calc(60px + env(safe-area-inset-top,0px)) minmax(0,1fr)}
.k100-shell--wide .k100-header-frame{
  max-inline-size:none;padding-inline-end:calc(24px + env(safe-area-inset-right,0px));
  grid-template-columns:280px minmax(0,1fr) 44px 44px;gap:12px
}
.k100-shell--wide .k100-title{
  grid-column:1;inline-size:100%;grid-template-columns:34px minmax(0,1fr);
  align-items:center;gap:9px;padding-inline:0;border:0;background:transparent;box-shadow:none;text-align:start
}
.k100-shell--wide .k100-title:active{background:var(--k100-selection)}
.k100-shell--wide .k100-title-line{justify-content:flex-start}
.k100-shell--wide .k100-title small{font-size:12px}
.k100-shell--wide .k100-mobile-title{display:none}
.k100-shell--wide .k100-brand-label{display:block;color:light-dark(#000,#fff);font-size:16px;font-weight:750}
.k100-shell--wide .k100-brand-icon{
  display:grid;place-items:center;inline-size:34px;block-size:34px;border-radius:8px;
  background:#4e606e;color:#fff;--mdc-icon-size:24px
}
.k100-shell--wide #k100-menu{grid-column:3}
.k100-shell--wide #k100-refresh{grid-column:4}
.k100-shell--wide .k100-header-frame>*{grid-row:1}
.k100-shell--wide .k100-tabs{
  grid-area:1 / 2 / 2 / 3;
  min-inline-size:0;
  gap:4px;
  padding:0;
  background:transparent;
  border:0;
  box-shadow:none
}
.k100-shell--wide .k100-tabs .nikas-shell__tab{block-size:44px;flex-direction:row;gap:6px;padding:4px 6px}
.k100-shell--wide .k100-tabs ha-icon{--mdc-icon-size:22px;flex-basis:22px}
.k100-shell--wide .k100-tabs small{flex:0 1 auto;font-size:clamp(12px,1.3cqw,13px)}
.k100-shell--wide .k100-stage{
  padding-inline:calc(var(--k100-frame-inset) + env(safe-area-inset-left,0px))
    calc(var(--k100-frame-inset) + env(safe-area-inset-right,0px));
  padding-block-end:calc(20px + env(safe-area-inset-bottom,0px))
}
.k100-shell--wide .k100-scale-status{inset-block-end:calc(12px + env(safe-area-inset-bottom,0px))}
@container nikas-panel (min-width:1024px){.k100-header-frame,.k100-stage{--k100-frame-inset:24px}}
@container nikas-panel (max-width:359px){
  .k100-header-frame{--k100-frame-inset:12px}
  .k100-title strong{font-size:20px}
}
.k100-stage{position:relative;display:flex;will-change:transform}.k100-work.zoomed .k100-stage{position:absolute;inset-inline-start:0;inset-block-start:0}.k100-stage>keenetic-hero-panel{display:block;inline-size:100%;block-size:100%;min-block-size:100%;flex:1 0 100%}
.k100-scale-status{position:absolute;z-index:90;inset-inline-start:50%;inset-block-end:calc(76px + env(safe-area-inset-bottom,0px));transform:translate(-50%,10px);opacity:0;pointer-events:none;padding:9px 14px;border-radius:999px;background:rgba(20,27,34,.88);color:#fff;font-size:13px;font-weight:720;white-space:nowrap;transition:opacity .14s ease,transform .14s ease}.k100-scale-status.visible{opacity:1;transform:translate(-50%,0)}
.k100-refresh{color:light-dark(#000,#fff);background:light-dark(#fff,color-mix(in srgb,#1c1c1c 92%,var(--card-background-color,#1c1c1c) 8%))}
.k100-refresh[data-state="busy"]{opacity:1}
.k100-refresh[data-state="busy"] ha-icon{animation:k100-refresh-spin .9s linear infinite}
.k100-refresh[data-state="success"]{color:#43a047}.k100-refresh[data-state="error"]{color:#e53935}
@keyframes k100-refresh-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.k100-scale-status{transition:none}.k100-refresh[data-state="busy"]{outline:2px solid var(--primary-color,#03a9d9);outline-offset:2px}.k100-refresh[data-state="busy"] ha-icon{animation:none}}
</style>
<div id="k100-shell" class="nikas-shell">
  <header class="k100-header nikas-shell__header">
    <div id="k100-header-frame" class="k100-header-frame">
      <button id="k100-menu" class="k100-side nikas-shell__side-action" type="button" aria-label="Открыть меню Home Assistant"><ha-icon icon="mdi:menu" aria-hidden="true"></ha-icon></button>
      <button id="k100-title" class="k100-title nikas-shell__title" type="button" aria-label="Роутер · вернуться на главную панель" aria-describedby="k100-status-connection k100-status-freshness k100-version">
        <span class="k100-brand-icon" aria-hidden="true"><ha-icon icon="mdi:home-assistant"></ha-icon></span>
        <span class="k100-title-copy">
          <span class="k100-title-line">
            <strong class="k100-mobile-title">Роутер</strong>
            <strong class="k100-brand-label">Home Assistant NikaS</strong>
            <span class="k100-status-icons">
              ${k100StatusIcon("connection", K100_CONNECTION_ICONS.unknown, "Связь с роутером неизвестна")}
              ${k100StatusIcon("freshness", K100_FRESHNESS_ICONS.unknown, "Нет данных")}
            </span>
          </span>
          <small id="k100-version">UI v${K100_VERSION} / —</small>
        </span>
      </button>
      <button id="k100-refresh" class="k100-side k100-refresh nikas-shell__side-action nikas-shell__side-action--right" type="button" data-state="idle" aria-label="Обновить"><ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon></button>
    </div>
  </header>
  <main id="k100-work" class="k100-work nikas-shell__viewport" aria-label="Рабочая область панели Keenetic"><div id="k100-stage" class="k100-stage nikas-shell__canvas nikas-shell__content"></div></main>
  <nav id="k100-tabs" class="k100-tabs nikas-shell__tabs" style="--nikas-shell-tab-count:5" aria-label="Основные разделы"></nav>
  <div id="k100-scale-status" class="k100-scale-status" role="status" aria-live="polite">Масштаб 100%</div>
</div>`;
      this.shadowRoot.getElementById("k100-menu").onclick=e=>e.currentTarget.dispatchEvent(new CustomEvent("hass-toggle-menu",{bubbles:true,composed:true}));
      this.shadowRoot.getElementById("k100-title").onclick=()=>navigateNikasShell(this._returnRoute||"/home/overview");
      this.shadowRoot.getElementById("k100-refresh").onclick=()=>this._runManualRefresh();
      this._renderTabs();
    }
    this._syncHeader();
    this._mountChild();
  }
  _syncHeader() {
    const shell = this.shadowRoot.getElementById("k100-shell");
    const darkMode = this._hass?.themes?.darkMode;
    const colorScheme = darkMode === true ? "dark" : darkMode === false ? "light" : "";
    if (shell.style.colorScheme !== colorScheme) shell.style.colorScheme = colorScheme;

    const version = this.shadowRoot.getElementById("k100-version");
    const installed = this._panel?.config?.integration_version || "—";
    const label = `UI v${K100_VERSION} / ${installed}`;
    if (version.textContent !== label) version.textContent = label;
  }
  _patchHeaderTelemetry({ reachability, connectionLabel, freshness, freshnessLabel }) {
    const indicators = [
      ["connection", K100_CONNECTION_ICONS[reachability], connectionLabel],
      ["freshness", K100_FRESHNESS_ICONS[freshness], freshnessLabel],
    ];
    for (const [kind, [tone, icon], label] of indicators) {
      const status = this.shadowRoot.getElementById(`k100-status-${kind}`);
      if (status.dataset.tone !== tone) status.dataset.tone = tone;
      const glyph = status.querySelector("ha-icon");
      if (glyph.getAttribute("icon") !== icon) glyph.setAttribute("icon", icon);
      if (status.getAttribute("aria-label") !== label) status.setAttribute("aria-label", label);
      if (status.title !== label) status.title = label;
    }
  }
  _bindHeaderLayout() {
    this._placeTabs(this.getBoundingClientRect().width);
    if (this._headerLayoutObserver || typeof ResizeObserver !== "function") return;
    this._headerLayoutObserver = new ResizeObserver(([entry]) => this._placeTabs(entry.contentRect.width));
    this._headerLayoutObserver.observe(this);
  }
  _placeTabs(width) {
    const root = this.shadowRoot;
    const shell = root.getElementById("k100-shell");
    const frame = root.getElementById("k100-header-frame");
    const menu = root.getElementById("k100-menu");
    const title = root.getElementById("k100-title");
    const nav = root.getElementById("k100-tabs");
    const status = root.getElementById("k100-scale-status");
    const wide = width >= 944;
    if (shell.classList.contains("k100-shell--wide") === wide) return;
    const focused = root.activeElement;
    shell.classList.toggle("k100-shell--wide", wide);
    title.setAttribute("aria-label", wide ? "Home Assistant NikaS · вернуться на главную панель" : "Роутер · вернуться на главную панель");
    if (wide) {
      frame.insertBefore(title, menu);
      frame.insertBefore(nav, menu);
    } else {
      frame.insertBefore(menu, title);
      shell.insertBefore(nav, status);
    }
    if (focused && focused !== root.activeElement) focused.focus({preventScroll: true});
  }
  _applyOverviewLayout(width) {
    const child = this._child;
    this._overviewWidth = width;
    const selected = this._preferredOverviewLayout === "auto"
      ? (width >= K100_OVERVIEW_AUTO_DESKTOP_WIDTH ? "desktop" : "phone")
      : this._preferredOverviewLayout;
    const effective = selected === "desktop" && width >= K100_OVERVIEW_MIN_DESKTOP_WIDTH ? "desktop" : "phone";
    if (child.dataset.k100OverviewMode !== effective) child.dataset.k100OverviewMode = effective;
    if (child._k100SelectedLayout !== selected) {
      child._k100SelectedLayout = selected;
      child._scheduleRender();
    }
  }
  _selectOverviewLayout(layout) {
    if (layout !== "phone" && layout !== "desktop") return;
    this._preferredOverviewLayout = layout;
    try { localStorage.setItem(K100_OVERVIEW_LAYOUT_KEY, layout); } catch (_error) {}
    this._applyOverviewLayout(this._overviewWidth);
    if (layout === "desktop" && this._overviewWidth < K100_OVERVIEW_MIN_DESKTOP_WIDTH) {
      this._showShellStatus("Вид ПК включится в широкой панели");
    }
  }
  _mountChild() {
    const stage = this.shadowRoot.getElementById("k100-stage");
    if (!this.isConnected || !stage) return;
    if (!this._child) {
      this._child = document.createElement("keenetic-hero-panel");
      this._child.addEventListener("keenetic-view-request", event => {
        const view = event.detail?.view;
        if (!K100_VIEW_IDS.has(view)) return;
        event.preventDefault();
        this._setView(view);
      });
      this._child.addEventListener("keenetic-telemetry-status", event => this._patchHeaderTelemetry(event.detail));
      this._child.shadowRoot.addEventListener("click", event => {
        const layout = event.target.closest("button[data-k100-layout]")?.dataset.k100Layout;
        if (layout) this._selectOverviewLayout(layout);
      });
      stage.append(this._child);
      this._applyOverviewLayout(this._child.clientWidth);
    }
    this._syncChild();
  }
  _syncChild(){if(!this._child)return;if(this._panel&&this._sentPanel!==this._panel){this._child.panel=this._panel;this._sentPanel=this._panel;}if(this._route&&this._sentRoute!==this._route){this._child.route=this._route;this._sentRoute=this._route;}if(this._child._view!==this._view)this._child._view=this._view;if(this._hass&&this._sentHass!==this._hass){this._child.hass=this._hass;this._sentHass=this._hass;}}
  _renderTabs(){const nav=this.shadowRoot.getElementById("k100-tabs");if(!nav)return;if(nav.dataset.mounted!=="true"){for(const[v,icon,label]of K100_TABS){const button=document.createElement("button");button.className="nikas-shell__tab";button.dataset.view=v;button.type="button";const glyph=document.createElement("ha-icon");glyph.setAttribute("icon",icon);const text=document.createElement("small");text.textContent=label;button.append(glyph,text);button.addEventListener("click",()=>this._setView(v));nav.append(button);}nav.dataset.mounted="true";}this._updateTabs();}
  _updateTabs(){this.shadowRoot.querySelectorAll("#k100-tabs button").forEach(button=>{const active=button.dataset.view===this._view||(this._view==="system"&&button.dataset.view==="diagnostics");button.classList.toggle("active",active);if(active)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");});}
  _setView(v,updateLocation=true){if(!K100_VIEW_IDS.has(v))return;this._view=v;if(updateLocation)history.replaceState(null,"",`${location.pathname}${location.search}#${v}`);this._mountChild();if(this._child){this._child._view=v;this._child._showStableViewV075?.(v);this._child._scheduleRender?.();this._child._loadViewData?.();}this._resetZoomPosition();this._updateTabs();}
  _bind(){
    if(this._zoomBound)return;
    const viewport=this.shadowRoot.getElementById("k100-work");if(!viewport)return;
    const stage=this.shadowRoot.getElementById("k100-stage");if(!stage)return;
    this._zoomBound=true;const normalizeStoredZoom=this._restoreZoom();
    const distance=touches=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
    const midpoint=touches=>({x:(touches[0].clientX+touches[1].clientX)/2,y:(touches[0].clientY+touches[1].clientY)/2});
    this._touchStart=event=>{
      if(event.touches.length===1){
        const touch=event.touches[0];
        this._zoomSession={startedAt:performance.now(),moved:false,multi:false,startX:touch.clientX,startY:touch.clientY,startState:{...this._zoom},target:event.composedPath?.()[0]||event.target};
        return;
      }
      if(event.touches.length!==2)return;
      const mid=midpoint(event.touches);const rect=viewport.getBoundingClientRect();
      const localX=mid.x-rect.left-stage.offsetLeft;const localY=mid.y-rect.top-stage.offsetTop;
      const nativeScrollY=this._zoom.scale<=1?viewport.scrollTop:0;
      this._zoomSession={...(this._zoomSession||{}),startedAt:this._zoomSession?.startedAt||performance.now(),moved:false,multi:true,distance:Math.max(1,distance(event.touches)),scale:this._zoom.scale,contentX:(localX-this._zoom.x)/this._zoom.scale,contentY:(localY+nativeScrollY-this._zoom.y)/this._zoom.scale,midX:mid.x,midY:mid.y,target:this._zoomSession?.target||event.target};
      this._cancelPendingHold(this._zoomSession.target);this._suppressClicksUntil=Date.now()+K100_CLICK_GUARD;
      if(event.cancelable)event.preventDefault();
    };
    this._touchMove=event=>{
      const session=this._zoomSession;if(!session)return;
      if(session.multi&&event.touches.length===2){
        const mid=midpoint(event.touches);const currentDistance=Math.max(1,distance(event.touches));
        const delta=Math.hypot(mid.x-session.midX,mid.y-session.midY);
        if(!session.moved&&Math.abs(currentDistance-session.distance)<K100_PAN_THRESHOLD&&delta<K100_PAN_THRESHOLD)return;
        session.moved=true;const rect=viewport.getBoundingClientRect();
        const localX=mid.x-rect.left-stage.offsetLeft;const localY=mid.y-rect.top-stage.offsetTop;
        const scale=k100Clamp(session.scale*currentDistance/session.distance,K100_SCALE_MIN,K100_SCALE_MAX);
        if(scale>1)viewport.scrollTop=0;
        this._zoom=this._clampZoom(scale,localX-session.contentX*scale,localY-session.contentY*scale);
        this._applyZoom();this._cancelPendingHold(session.target);this._suppressClicksUntil=Date.now()+K100_CLICK_GUARD;
        if(event.cancelable)event.preventDefault();return;
      }
      if(this._zoom.scale<=1||event.touches.length!==1||session.multi)return;
      const touch=event.touches[0];const dx=touch.clientX-session.startX;const dy=touch.clientY-session.startY;
      if(!session.moved&&Math.hypot(dx,dy)<K100_PAN_THRESHOLD)return;
      if(!session.moved)this._cancelPendingHold(session.target);session.moved=true;
      this._zoom=this._clampZoom(session.startState.scale,session.startState.x+dx,session.startState.y+dy);
      this._applyZoom();this._suppressClicksUntil=Date.now()+K100_CLICK_GUARD;if(event.cancelable)event.preventDefault();
    };
    this._touchEnd=(event,cancelled=false)=>{
      if(!this._zoomSession)return;
      if(cancelled)this._zoomSession.moved=true;
      if(event.touches.length)return;
      const session=this._zoomSession;const now=performance.now();
      const twoFingerTap=!cancelled&&session.multi&&!session.moved&&now-session.startedAt<=K100_TAP_DURATION;
      if(session.moved&&this._zoom.scale>=K100_SCALE_SNAP_MIN&&this._zoom.scale<=K100_SCALE_SNAP_MAX)this._resetZoom(true);
      else if(twoFingerTap){
        if(now-this._lastTwoFingerTap<=K100_DOUBLE_TAP_GAP){this._lastTwoFingerTap=0;this._resetZoom(true);}else this._lastTwoFingerTap=now;
      }else this._clampAndApplyZoom(true);
      if(session.moved||session.multi)this._suppressClicksUntil=Date.now()+K100_CLICK_GUARD;
      this._zoomSession=null;
      if(this._zoomResizePending){this._zoomResizePending=false;this._clampAndApplyZoom(true);}
    };
    this._touchCancel=event=>this._touchEnd(event,true);
    this._clickGuard=event=>this._guardActivation(event);
    viewport.addEventListener("touchstart",this._touchStart,{capture:true,passive:false});
    viewport.addEventListener("touchmove",this._touchMove,{capture:true,passive:false});
    viewport.addEventListener("touchend",this._touchEnd,{capture:true,passive:false});
    viewport.addEventListener("touchcancel",this._touchCancel,{capture:true,passive:false});
    viewport.addEventListener("click",this._clickGuard,true);
    viewport.addEventListener("contextmenu",this._clickGuard,true);
    if (typeof ResizeObserver === "function") {
      this._zoomResizeObserver = new ResizeObserver(entries => {
        const overview = entries.find(entry => entry.target === this._child);
        if (overview && overview.contentRect.width !== this._overviewWidth) {
          this._applyOverviewLayout(overview.contentRect.width);
        }
        if (this._zoomSession) {
          this._zoomResizePending = true;
          return;
        }
        this._clampAndApplyZoom(true);
      });
      this._zoomResizeObserver.observe(viewport);
      this._zoomResizeObserver.observe(stage);
      this._zoomResizeObserver.observe(this._child);
    }
    if(normalizeStoredZoom)this._resetZoom(false);else this._clampAndApplyZoom(true);
  }
  _unbind(){
    const viewport=this.shadowRoot.getElementById("k100-work");
    if(viewport&&this._zoomBound){viewport.removeEventListener("touchstart",this._touchStart,true);viewport.removeEventListener("touchmove",this._touchMove,true);viewport.removeEventListener("touchend",this._touchEnd,true);viewport.removeEventListener("touchcancel",this._touchCancel,true);viewport.removeEventListener("click",this._clickGuard,true);viewport.removeEventListener("contextmenu",this._clickGuard,true);}
    this._zoomResizeObserver?.disconnect();this._zoomResizeObserver=null;this._zoomBound=false;this._zoomSession=null;this._zoomResizePending=false;clearTimeout(this._scaleStatusTimer);
  }
}
k100InstallCore();if(!customElements.get("keenetic-hero-app-panel-v100"))customElements.define("keenetic-hero-app-panel-v100",KeeneticHeroAppPanelV100);
