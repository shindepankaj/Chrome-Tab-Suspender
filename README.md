# Chrome Tab Suspender

![GitHub Release](https://img.shields.io/github/v/release/shindepankaj/Chrome-Tab-Suspender)
![GitHub Downloads (all assets, all releases)](https://img.shields.io/github/downloads/shindepankaj/Chrome-Tab-Suspender/total)
![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
![GitHub Repo stars](https://img.shields.io/github/stars/shindepankaj/Chrome-Tab-Suspender)

A lightweight Manifest V3 Chrome extension built with vanilla JavaScript to view, manage, and automatically suspend inactive browser tabs, reducing memory usage while keeping your workspace organized.

---

## Features

- **Master Enable / Disable Toggle:** Quickly pause or resume automatic tab suspension anytime from the top of the popup (**Auto-Suspend: ON** / **Auto-Suspend: PAUSED**). Pausing clears active `⏳` countdowns and displays an `OFF` badge on the toolbar icon without losing your saved timeout or whitelist settings.
- **Tab Overview:** Lists all currently opened tabs across every active Chrome window with a live tab count and status badges (`Active`, `Suspended`, `Whitelisted`, `Protected`).
- **One-Click & Bulk Suspension:** Suspend individual tabs or click **Suspend All Inactive** to immediately free RAM using Chrome's native `chrome.tabs.discard()` API without closing tabs or losing their position.
- **Automatic Inactivity Timer & Hover Tooltip:** Uses a Manifest V3 background service worker (`background.js`) and `chrome.alarms` to automatically suspend background tabs after a configurable period of inactivity (5 mins, 15 mins, 30 mins default, 1 hour, 2 hours, or Never). Hovering over the extension icon in the toolbar displays the active auto-suspend status (`Auto-suspend after 30 minutes`, `PAUSED`, or `OFF`).
- **Tab Title Countdown & Status Indicators (`⏳ 5s → 1s` & `💤`):**
  - **`⏳ 5s → 1s` Live Countdown:** Prepends a live countdown prefix (`⏳ 5s`, `⏳ 4s`, `⏳ 3s`, `⏳ 2s`, `⏳ 1s`) directly to the browser tab's title during the final 5 seconds before suspension. Switching back to the tab cancels suspension and restores the original title.
  - **`💤` Suspended State:** Replaces the countdown with a `💤` prefix on the browser tab title (for both automatic and manual suspensions) so suspended tabs are easy to spot in Chrome's tab bar. Clicking the tab reloads it and automatically restores its original title.
- **Configurable Desktop Suspension Alerts:** Displays a clean desktop notification whenever a tab is suspended—featuring the website's rasterized favicon, a `Suspended • <domain>` header, and a two-line page title summary truncated with an ellipsis (`…`)—and can be toggled on or off anytime via the **Desktop notifications on suspend** checkbox in the popup (enabled by default).
- **Domain Whitelist:** Prevent specific domains and their subdomains (e.g., `github.com`, `https://google.com`) from ever being suspended—either by typing a domain or clicking **+ Current** to whitelist the active tab.
- **Built-in Safeguards:** Automatically skips the currently active tab, pinned tabs, tabs playing audio (`audible`), already discarded tabs, and internal `chrome://` pages.

---

## Project Structure

```text
Chrome-Tab-Suspender/
├── icons/
│   ├── icon16.png      # Toolbar & favicon size icon (16x16)
│   ├── icon48.png      # Extensions management page icon (48x48)
│   └── icon128.png     # Chrome Web Store & install dialog icon (128x128)
├── manifest.json       # Extension configuration, icons, and permissions (Manifest V3)
├── background.js       # Service worker tracking tab activity, hover tooltip, ⏳/💤 indicators, notifications, and auto-suspension
├── popup.html          # Extension popup UI, master toggle, timer selector, notifications toggle, and whitelist manager
├── popup.js            # Logic for master toggle, rendering tabs, manual suspension, settings persistence, and whitelist storage
├── LICENSE             # MIT License
└── README.md           # Project documentation
```

---

## Permissions Explained

| Permission | Purpose |
| :--- | :--- |
| `tabs` | Query open tabs across windows and unload inactive tabs via `chrome.tabs.discard()`. |
| `alarms` | Wake the background service worker periodically to check for inactive tabs. |
| `storage` | Persist master toggle state, user timeout preferences, notification toggle state, whitelisted domains, and tab last-active timestamps in `chrome.storage.local`. |
| `scripting` | Inject lightweight scripts to update the `⏳ 5s → 1s` countdown and `💤` suspended indicators on tab titles (`<all_urls>`). |
| `notifications` | Display two-line desktop alerts with the tab's favicon and domain whenever a tab is suspended (when enabled in the popup). |
| `favicon` | Access Chrome's internal rasterized `_favicon/` cache so modern `.svg` site favicons (such as GitHub) render cleanly in desktop notifications. |

---

## Installation (Developer Mode)

1. **Clone or download** this repository:
   ```bash
   git clone https://github.com/shindepankaj/Chrome-Tab-Suspender.git
   ```
   *(Or download the latest release `.zip` from the [Releases](https://github.com/shindepankaj/Chrome-Tab-Suspender/releases/latest) page and extract it.)*
2. Open Chrome and navigate to `chrome://extensions/`.
3. Toggle on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `Chrome-Tab-Suspender` folder.
5. Pin **Chrome Tab Suspender** to your toolbar and hover over its icon anytime to check the active auto-suspend status.

---

## Usage

- **Pause / Resume Extension:** Click the **Auto-Suspend: ON / PAUSED** button at the top of the popup to temporarily pause or resume background tab suspension without losing your settings.
- **Configure Auto-Suspend:** Open the extension popup and select your preferred inactivity timeout from the dropdown menu (defaults to **30 mins**). Hover over the toolbar icon to verify the active timeout (`Auto-suspend after 30 minutes`, `Auto-suspend: PAUSED`, `Auto-suspend: OFF`, etc.).
- **Toggle Desktop Notifications:** In the popup, check or uncheck **Desktop notifications on suspend** to enable or silence desktop banners when tabs are suspended. Your preference is saved automatically in `chrome.storage.local`.
- **Track Tab States in the Tab Bar:**
  - `⏳ 5s Page Title` → `⏳ 1s Page Title` — Tab will suspend within 5 seconds. Click the tab to cancel suspension and reset its timer.
  - `💤 Page Title` — Tab is currently suspended and unloaded from memory. Click the tab to reload it and clear the indicator.
- **Desktop Alerts:** Whenever a tab suspends automatically or manually (and notifications are enabled), a desktop banner displays the site's favicon, domain, and a two-line page title preview.
- **Whitelist a Site:** Enter a domain (such as `github.com`) and click **Add**, or click **+ Current** to immediately protect the currently active website.
- **Manual Suspend:** Click **Suspend** next to any eligible tab, or click **Suspend All Inactive** in the header.

---

## Contributing

Contributions, issues, and feature requests are welcome. Feel free to open an issue or submit a pull request.

---

## License

This project is licensed under the [MIT License](LICENSE).
