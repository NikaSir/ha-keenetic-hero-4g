# Keenetic Hero 4G+ native panel

Panel metadata version: **1.0.20**

Owner: **ha-keenetic-hero-4g**  
Stable route: **`/dashboard-keenetic`**  
Parent route: **`/home/overview`**

## Purpose

The integration owns a dedicated mobile-first Network Control Center for the Keenetic Hero 4G+ (KN-2311). The primary target is the Home Assistant iOS application on an iPhone Pro Max in portrait orientation; tablet and desktop are secondary adaptations.

The first screen must answer, without opening Keenetic Web UI:

1. Is Internet access available?
2. Which transport is active: Ethernet or LTE?
3. Is the primary Ethernet WAN healthy?
4. Is LTE ready/healthy as reserve transport?
5. Was there a recent failover, and what factual reason is known?
6. Is the displayed router telemetry trustworthy and fresh?

## Home Assistant NikaS app shell

The current panel follows **NikaS Specialized Panel UI Standard v2.2**, **Navigation Contract v1.3**, **Refresh Action Contract v1.3** and host-bound **Shell v2.1** from the canonical `ha-contract-generated-ui` repository.

The shell and first work view are mounted once. Other views are created on first visit and retained in a stable DOM cache. Home Assistant state cycles are coalesced through `requestAnimationFrame` and patch only changed text, classes and attributes. The header, primary navigation, zoom viewport and visited tab containers keep their identity. View selection uses `hidden` and `inert`.

The fixed header shows local router reachability and data freshness on every tab. Reachability uses a green filled cloud, an orange crossed-out cloud, or a gray cloud with a question mark. Freshness uses a green circled check, an orange clock with an alert mark, or a gray clock with a question mark. The icons have accessible names and tooltips. Diagnostics shows the same states as text. The RCI coordinator timestamps receipt of the core sample from the system, firmware and Ethernet responses. The age limit is 90 seconds or three polling intervals, whichever is longer. A confirmed failed poll marks retained data stale. A missing receipt gives the gray freshness icon.

The height-locked shell is bound to the Home Assistant panel host. Only `#k100-work` scrolls and only `#k100-stage` scales. The header and navigation stay outside this area. The runtime uses no viewport units or fixed-position host override. Panel readings and their labels use a semantic hierarchy within 12–25 px. Each compact layout control pairs its icon with a text label and a 44 px touch target.

The production shell is mounted directly. At 100% its surface remains in normal document flow, so the browser owns vertical scrolling. A transform surface and custom one-finger pan exist only after scale moves away from 100% and above 100% respectively.

### Header

- The title is a button that opens the declared parent `/home/overview`. The first line shows «Роутер» in the compact layout and the HA glyph with `Home Assistant NikaS` in the wide layout. The status icons sit next to the name. The second line shows `UI v1.0.20 / 1.0.0-beta075` for this candidate. The integration version comes from the loaded HA manifest.
- The Home Assistant menu dispatches `hass-toggle-menu`. The Refresh action starts an immediate RCI poll, shows at least 900 ms of busy feedback and displays the result for 1400 ms.
- The compact header keeps the menu, title and refresh controls in one row. The wide header places the Home Assistant wordmark on the left, navigation in the middle, and the menu and refresh group in a fixed 24 px gutter plus any right safe area. Sidebar changes in the wide layout resize the tabs while keeping those two actions anchored. [Heating panel reference](https://github.com/NikaSir/ha-zont/pull/74).

### Primary navigation

The five primary sections are available in both layouts.

1. `Обзор`
2. `Каналы`
3. `Failover`
4. `Трафик`
5. `Диагн.`

The compact layout uses the full-width 64 px bottom bar with the iOS safe area. When the Home Assistant panel itself reaches 944 CSS px, the header spans the panel and the same tabs stretch equally across the available header space. The work area retains a centered frame capped at 1280 px. `Система` opens from Diagnostics. [NikaS engineering knowledge base](https://github.com/NikaSir/ha-contract-generated-ui/blob/main/docs/NIKAS_ENGINEERING_KNOWLEDGE_BASE.md).

## Overview hierarchy

The compact Overview card shows the Internet status, model and active uplink beside the router thumbnail. «Трафик» opens the Traffic tab. The centered phone and monitor icons select the Overview layout and save the preference in the browser. Their accessible names and tooltips are «Телефон» and «ПК». The default uses the desktop layout when the inner panel reaches 850 CSS px. With «ПК» selected, the desktop layout appears at 760 CSS px and the compact layout fits narrower panels.

The network diagram follows the summary card. Ethernet and 4G LTE show their own receive and transmit values in Mbit/s. The neutral LAN connection represents local topology. Detailed metrics for the active channel remain available below or alongside the diagram, according to the Overview layout.

### Overview channel composition

- The active WAN is identified by the router's active route. The standby link has its own state and independent readings.
- Green marks the active WAN, blue marks a ready reserve, orange marks a confirmed outage, and gray marks unknown status.
- A measured zero is displayed as zero. Missing or stale rates show `—`. LAN has no rate because the panel has no separate LAN throughput source.
- Each newly received nonzero rate may briefly animate its direction. The diagram honors the browser's reduced-motion preference.
- One active-channel card contains Ping, loss, telemetry age, Link/signal, RX, TX, WAN IP and uptime. Entity-backed metrics retain native Home Assistant more-info on hold.

## WAN / LTE

The detailed channel screen also uses a contextual `Провод | LTE` selector and shows only one transport detail at a time. This is internal screen context, not primary app navigation.

## Failover

Shows last switch, direction, factual reason, switches today and LTE time today. Recorder history may provide factual Active-WAN transitions. Historical causes are not reconstructed if the integration did not store them.

## Traffic

Shows current/daily/monthly counters. Recorder history and its period selector remain temporarily disabled in the current stabilization line.

## Diagnostics

Technical source view for RCI/SNMP/template/utility-meter/external-probe provenance, state age, unknown/unavailable states and telemetry trust.

## Reliability semantics

`unknown` / `unavailable` is never treated as healthy. Missing ping/loss is never rendered as zero. Loss of communication with Keenetic is not proof of Ethernet WAN failure. Failover reasons are not guessed from indirect symptoms.

## More-info and safety

Long press on factual entity-backed metrics opens native Home Assistant more-info. Header, contextual selectors and Bottom Tab Bar never execute device actions. The browser panel performs no direct RCI/SNMP writes, shell/curl calls or challenge-response authentication.

## Central UI contract

The generated Infrastructure UI should eventually keep only a compact summary (Internet, Active WAN, LTE reserve, switches today) and deep-link to `/dashboard-keenetic`; detailed WAN/LTE/radio/failover/traffic content belongs to this integration-owned panel.

## Журнал проекта

### 17.11.2026 — шапка и индикаторы связи и свежести

- **Факт.** В UI `1.0.15` / интеграции `1.0.0-beta069` обновлены заголовок и обратная связь кнопки обновления. Двухстрочную плашку из UI `1.0.14` сменили два независимых значка. Расшифровка доступна в «Диагностике».
- **Факт.** Локально прошёл 161 тест, включая пары статусов связи и свежести, успешный и неуспешный опрос, повторное нажатие и точное время обратной связи. Проверена воспроизводимость поставляемого JS.
- **План.** Проверить отрисовку в обеих темах и геометрию на целевых ширинах. После установки беты подтвердить версии в Home Assistant и проверить панель в Companion App на Keenetic Hero 4G+.
- **Источники.** Запрос от 17.11.2026, [база знаний NikaS](https://chatgpt.com/library?file_id=libfile_8ce4c1ea396481918b20dade42180c24&account_id=personal), [UI Standard v2.2](https://github.com/NikaSir/ha-contract-generated-ui/blob/main/docs/NIKAS_SPECIALIZED_PANEL_UI_STANDARD.md), [поправка к значкам](https://github.com/NikaSir/ha-contract-generated-ui/pull/195).

### 17.11.2026 — публикация беты 1.0.0-beta069

- **Факт.** В 08:37 МСК опубликован предварительный релиз Keenetic `1.0.0-beta069` с UI `1.0.15`. Тег указывает на коммит `aae0bc761b327e18bbeaa7dbc255427ef2d6fa60`. [Релиз GitHub](https://github.com/NikaSir/ha-keenetic-hero-4g/releases/tag/1.0.0-beta069), [PR #107](https://github.com/NikaSir/ha-keenetic-hero-4g/pull/107).
- **Факт.** На коммите тега прошли [Repository checks](https://github.com/NikaSir/ha-keenetic-hero-4g/actions/runs/44024437466), [Frontend bundle](https://github.com/NikaSir/ha-keenetic-hero-4g/actions/runs/44024437499), [HACS и Hassfest](https://github.com/NikaSir/ha-keenetic-hero-4g/actions/runs/44024437496).
- **План.** Установить `1.0.0-beta069` через HACS и проверить в Home Assistant Companion обе темы, индикаторы в «Обзоре» и результат ручного обновления.
