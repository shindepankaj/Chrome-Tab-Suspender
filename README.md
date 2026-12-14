# Chrome Tab Suspender

![Manifest V3](https://shields.io)
![License: MIT](https://shields.io)

A lightweight Manifest V3 Chrome extension built with vanilla JavaScript to view, manage, and automatically suspend inactive browser tabs, reducing memory usage while keeping your workspace organized.

---

## Features

- **Tab Overview:** Lists all currently opened tabs across every active Chrome window with a live tab count and status badges (`Active`, `Suspended`, `Whitelisted`, `Protected`).
- **One-Click & Bulk Suspension:** Suspend individual tabs or click **Suspend All Inactive** to immediately free RAM using Chrome's native `chrome.tabs.discard()` API without closing tabs or losing their position.
- **Automatic Inactivity Timer:** Uses a Manifest V3 background service worker (`background.js`) and `chrome.alarms` to automatically suspend background tabs after a configurable period of inactivity (including a 10-second test option, 5 mins, 15 mins, 30 mins, 1 hour, 2 hours, or Never).
- **Domain Whitelist:** Prevent specific domains and their subdomains (e.g., `github.com`, `https://google.com`) from ever being suspended—either by typing a domain or clicking **+ Current** to whitelist the active tab.
- **Built-in Safeguards:** Automatically skips the currently active tab, pinned tabs, tabs playing audio (`audible`), already discarded tabs, and internal `chrome://` pages.

---

## Project Structure

```text
Chrome-Tab-Suspender/
├── manifest.json   # Extension configuration and permissions (Manifest V3)
├── background.js   # Service worker tracking tab activity and auto-suspension alarms
├── popup.html      # Extension popup UI, timer selector, and whitelist manager
├── popup.js        # Logic for rendering tabs, manual suspension, and whitelist storage
├── LICENSE         # MIT License
└── README.md       # Project documentation
```

---

## Permissions Explained

| Permission | Purpose |
| :--- | :--- |
| `tabs` | Query open tabs across windows and unload inactive tabs via `chrome.tabs.discard()`. |
| `alarms` | Wake the background service worker periodically to check for inactive tabs. |
| `storage` | Persist user timeout preferences, whitelisted domains, and tab last-active timestamps in `chrome.storage.local`. |

---

## Installation (Developer Mode)

1. **Clone or download** this repository:
   ```bash
   git clone https://github.com
   ```
   *(Or download the latest release `.zip` from the [Releases](https://github.com) page and extract it.)*
2. Open Chrome and navigate to `chrome://extensions/`.
3. Toggle on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `Chrome-Tab-Suspender` folder.
5. Pin **Chrome Tab Suspender** to your toolbar and click its icon to configure your inactivity timer, manage whitelisted domains, and suspend tabs.

---

## Usage

- **Configure Auto-Suspend:** Open the extension popup and select your preferred inactivity timeout from the dropdown menu.
- **Whitelist a Site:** Enter a domain (such as `github.com`) and click **Add**, or click **+ Current** to immediately protect the currently active website.
- **Manual Suspend:** Click **Suspend** next to any eligible tab, or click **Suspend All Inactive** in the top-right header. Clicking a suspended tab later automatically reloads it.

---

## Contributing

Contributions, issues, and feature requests are welcome. Feel free to open an issue or submit a pull request.

---

## License

This project is licensed under the [MIT License](LICENSE).
