const K100_VERSION = "1.0.17";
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
function k100ViewFromLocation(){const value=(location.hash||"").slice(1).toLowerCase();return K100_VIEW_IDS.has(value)?value:"overview";}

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
  if (key === panel._k100TelemetryKey) return;
  panel._k100TelemetryKey = key;
  panel.dispatchEvent(new CustomEvent("keenetic-telemetry-status", {
    detail: { reachability, connectionLabel, freshness, freshnessLabel },
  }));
}
function k100Reserve(panel,active){
  if(active==="lte")return ["reserve","mdi:check-circle","Работа через резерв","Основной Ethernet недоступен."];
  const role=active==="ethernet"?"lte":null;
  const c=role?panel._connection(`${role}_connected`):{state:"unknown"};
  const name=role==="lte"?"4G LTE":role==="ethernet"?"Ethernet":"Резерв";
  if(c.state==="up")return ["reserve","mdi:check-circle","Резерв готов",`${name} подключён и готов к работе.`];
  if(c.state==="down")return ["unavailable","mdi:alert-circle-outline","Резерв недоступен",`${name} сейчас недоступен.`];
  return ["unknown","mdi:help-circle-outline","Нет данных о резерве","Готовность резервного канала не подтверждена."];
}
function k100Metric(panel,role,icon,label,value,wide=""){const id=role?panel._entityId?.(role):null;return `<div class="k100-metric ${wide}"${id?` data-entity="${k100Esc(id)}" tabindex="0"`:""}><ha-icon icon="${icon}"></ha-icon><div><span>${k100Esc(label)}</span><strong>${k100Esc(value)}</strong></div></div>`;}
function k100Overview(panel){
  const internet=panel._internet();const telemetry=panel._telemetry();const active=panel._activeWan();
  const activeName=active==="ethernet"?"Ethernet":active==="lte"?"4G LTE":"Канал не определён";
  const heroTitle=internet.online===true?"Интернет работает":internet.online===false?"Нет подключения":"Состояние неизвестно";
  const reserve=k100Reserve(panel,active);
  const eth=panel._connection("ethernet_connected");const lte=panel._connection("lte_connected");
  const channelState=(role,c)=>active===role?"active":c.state==="up"?"standby":c.state==="down"?"down":"unknown";
  const channelCaption=(role,c)=>active===role?(role==="ethernet"?"Основной канал":"Активный канал"):c.state==="up"?(role==="lte"?"Резерв готов":"Канал доступен"):c.state==="down"?"Недоступен":"Нет данных";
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
    <article class="k100-hero">
      <div class="k100-copy">
        <h1>${k100Esc(heroTitle)}</h1>
        <p>Keenetic Hero 4G+ · ${k100Esc(activeName)}</p>
      </div>
      <div class="k100-scene">
        <div class="k100-scene-room">
          <img class="k100-router" src="/keenetic_hero_4g_static/assets/keenetic-hero-router-v086.webp?v=1.0.17" alt="Keenetic Hero 4G+">
        </div>
        <div class="k100-scene-channels">
          <div class="k100-channel k100-eth ${channelState("ethernet",eth)}"><ha-icon icon="mdi:ethernet" aria-hidden="true"></ha-icon><div><strong>Кабель</strong><span>${channelCaption("ethernet",eth)}</span></div></div>
          <div class="k100-channel k100-lte ${channelState("lte",lte)}"><ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon><div><strong>4G LTE</strong><span>${channelCaption("lte",lte)}</span></div></div>
          <div class="k100-channel k100-lan active"><ha-icon icon="mdi:lan" aria-hidden="true"></ha-icon><div><strong>LAN</strong><span>Локальная сеть</span></div></div>
        </div>
      </div>
    </article>
    <div class="k100-reserve ${reserve[0]}"><ha-icon icon="${reserve[1]}"></ha-icon><div><strong>${reserve[2]}</strong><span>${reserve[3]}</span></div></div>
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
    <div class="k100-alert ${telemetry.trusted?"hidden":telemetry.tone}"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><div><strong>${k100Esc(telemetry.label)}</strong><span>${k100Esc(telemetry.detail)}</span></div></div>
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
      k100DispatchTelemetry(this);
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
.k100-hero,.k100-active-card,.k100-reserve,.k100-alert{min-width:0;border:1px solid var(--divider-color);border-radius:16px;background:var(--card-background-color)}
.k100-hero{grid-area:hero;padding:12px;background:var(--k100-warm);border-color:var(--k100-warm-border)}
.k100-copy{padding:2px 4px 12px}
.k100-copy h1{margin:0;font-size:25px;line-height:1.15}
.k100-copy p{margin:3px 0 0;font-size:14px;line-height:1.3;font-weight:600;color:var(--secondary-text-color)}

.k100-scene{position:relative;container:k100-scene / inline-size;border:1px solid var(--divider-color);border-radius:12px;overflow:hidden;background:var(--card-background-color)}
.k100-scene-room{position:relative;block-size:300px;background:url('/keenetic_hero_4g_static/assets/keenetic-hero-room-v064.webp?v=1.0.17') center/cover no-repeat}
.k100-router{position:absolute;inset-inline-start:50%;inset-block-end:8px;transform:translateX(-50%);inline-size:min(42%,270px);block-size:69%;object-fit:contain;object-position:center bottom;filter:drop-shadow(0 6px 6px rgba(65,45,30,.18));pointer-events:none}
.k100-scene-channels{display:contents}
.k100-channel{position:absolute;display:flex;align-items:center;gap:8px;box-sizing:border-box;inline-size:132px;padding:8px 10px;border:1px solid var(--divider-color);border-radius:12px;background:var(--card-background-color);box-shadow:0 3px 12px rgba(23,45,76,.12)}
.k100-channel>ha-icon{--mdc-icon-size:22px;flex:none}
.k100-channel strong,.k100-channel span{display:block}
.k100-channel strong{font-size:14px}
.k100-channel span{font-size:12px;line-height:1.25;margin-top:3px;color:var(--secondary-text-color)}
.k100-channel.active,.k100-active-head .ok{color:light-dark(#236340,#8bd1a6)}
.k100-channel.active{background:light-dark(#eaf6ed,#213a2d);border-color:light-dark(#a3cbb0,#3e674d)}
.k100-channel.standby,.k100-reserve.reserve{color:light-dark(#1d617a,#92cbe0);background:light-dark(#eaf4f8,#203743);border-color:light-dark(#a4c7d6,#3d6477)}
.k100-channel.down,.k100-reserve.unavailable,.k100-alert.warn{color:light-dark(#85520c,#f4c178);background:light-dark(#fff3de,#3d3021);border-color:light-dark(#dbbd89,#795d35)}
.k100-channel.unknown,.k100-reserve.unknown,.k100-alert.unknown,.k100-active-head .unknown{color:var(--secondary-text-color)}
.k100-alert.bad{color:light-dark(#9e3239,#ffadb0);background:light-dark(#fff0f0,#43292e);border-color:light-dark(#e5b3b5,#865155)}
.k100-lte{inset-inline-start:50%;inset-block-start:12px;transform:translateX(-50%)}
.k100-eth,.k100-lan{inset-block-end:14px}
.k100-eth{inset-inline-start:12px}
.k100-lan{inset-inline-end:12px}

.k100-reserve,.k100-alert{display:flex;align-items:center;gap:10px;padding:10px 12px}
.k100-reserve{grid-area:reserve}
.k100-alert{grid-area:alert}
.k100-reserve>ha-icon,.k100-alert>ha-icon{--mdc-icon-size:25px;flex:none}
.k100-reserve strong,.k100-reserve span,.k100-alert strong,.k100-alert span{display:block}
.k100-reserve strong,.k100-alert strong{font-size:15px}
.k100-reserve span,.k100-alert span{font-size:13px;line-height:1.25;margin-top:2px;color:var(--secondary-text-color)}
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

.k100-overview{grid-template-areas:"hero" "reserve" "active" "alert"}
@container k100-overview (min-width:850px){
  .k100-overview{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);grid-template-areas:"hero reserve" "hero active" "alert alert";grid-template-rows:auto 1fr}
  .k100-active-card{align-self:start}
}
@container k100-overview (max-width:380px){
  .k100-overview{gap:8px}
  .k100-hero{padding:9px}
  .k100-copy{padding-block-end:9px}
  .k100-copy h1{font-size:23px}
  .k100-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .k100-metric.wide{grid-column:auto}
}
@container k100-scene (max-width:499px){
  .k100-scene-room{block-size:clamp(162px,54cqi,220px);background-position:center 55%}
  .k100-router{inline-size:min(48%,235px);block-size:76%}
  .k100-scene-channels{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;padding:6px;border-top:1px solid var(--divider-color)}
  .k100-channel{position:static;transform:none;inline-size:auto;min-width:0;box-shadow:none;padding:6px;align-items:flex-start;flex-direction:column;gap:3px}
  .k100-channel div{min-width:0;overflow-wrap:anywhere}
  .k100-channel>ha-icon{--mdc-icon-size:19px}
}
`;
  root.append(style);
}

class KeeneticHeroAppPanelV100 extends HTMLElement{
  constructor(){super();this.attachShadow({mode:"open"});this._hass=null;this._panel=null;this._route=null;this._child=null;this._view=k100ViewFromLocation();this._zoom={scale:1,x:0,y:0};this._zoomSession=null;this._lastTwoFingerTap=0;this._suppressClicksUntil=0;this._returnRoute=null;this._sentPanel=null;this._sentRoute=null;this._sentHass=null;this._refreshRequest=null;this._hashHandler=()=>{const view=k100ViewFromLocation();if(view!==this._view)this._setView(view,false);};}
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
.k100-shell--wide .k100-header-frame{grid-template-columns:232px minmax(0,1fr) 44px 44px;gap:12px}
.k100-shell--wide .k100-title{grid-column:1;inline-size:100%}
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
        <span class="k100-title-line">
          <strong>Роутер</strong>
          <span class="k100-status-icons">
            ${k100StatusIcon("connection", K100_CONNECTION_ICONS.unknown, "Связь с роутером неизвестна")}
            ${k100StatusIcon("freshness", K100_FRESHNESS_ICONS.unknown, "Нет данных")}
          </span>
        </span>
        <small id="k100-version">UI v${K100_VERSION} / —</small>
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
    if (wide) {
      frame.insertBefore(title, menu);
      frame.insertBefore(nav, menu);
    } else {
      frame.insertBefore(menu, title);
      shell.insertBefore(nav, status);
    }
    if (focused && focused !== root.activeElement) focused.focus({preventScroll: true});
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
      stage.append(this._child);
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
    if(typeof ResizeObserver==="function"){this._zoomResizeObserver=new ResizeObserver(()=>{if(this._zoomSession){this._zoomResizePending=true;return;}this._clampAndApplyZoom(true);});this._zoomResizeObserver.observe(viewport);this._zoomResizeObserver.observe(stage);}
    if(normalizeStoredZoom)this._resetZoom(false);else this._clampAndApplyZoom(true);
  }
  _unbind(){
    const viewport=this.shadowRoot.getElementById("k100-work");
    if(viewport&&this._zoomBound){viewport.removeEventListener("touchstart",this._touchStart,true);viewport.removeEventListener("touchmove",this._touchMove,true);viewport.removeEventListener("touchend",this._touchEnd,true);viewport.removeEventListener("touchcancel",this._touchCancel,true);viewport.removeEventListener("click",this._clickGuard,true);viewport.removeEventListener("contextmenu",this._clickGuard,true);}
    this._zoomResizeObserver?.disconnect();this._zoomResizeObserver=null;this._zoomBound=false;this._zoomSession=null;this._zoomResizePending=false;clearTimeout(this._scaleStatusTimer);
  }
}
k100InstallCore();if(!customElements.get("keenetic-hero-app-panel-v100"))customElements.define("keenetic-hero-app-panel-v100",KeeneticHeroAppPanelV100);
