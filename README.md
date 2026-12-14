# Chrome Tab Suspender

![Manifest V3](https://shields.io)
![License: MIT](https://shields.io)

A lightweight Manifest V3 Chrome extension built with vanilla JavaScript to view and suspend inactive browser tabs, helping reduce memory usage and keep your workspace clean.

---

## Features

- **Tab Overview:** Lists all currently opened tabs across all active Chrome windows along with a live tab count.
- **Manifest V3 Ready:** Built on Chrome's modern extension architecture with minimal required permissions (`tabs`).
- **Lightweight & Fast:** Zero external dependencies—uses clean HTML, CSS, and vanilla JavaScript.

---

## Project Structure

```text
Chrome-Tab-Suspender/
├── manifest.json   # Extension configuration and permissions (Manifest V3)
├── popup.html      # Extension popup UI
├── popup.js        # Logic to query and display open tabs
├── LICENSE         # MIT License
└── README.md       # Project documentation
```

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
5. Pin **Chrome Tab Suspender** to your toolbar and click its icon to view all open tabs.

---

## Roadmap

- [ ] One-click tab suspension via `chrome.tabs.discard()`
- [ ] Automatic background suspension timer using `chrome.alarms`
- [ ] Whitelist support for pinned or audio-playing tabs

---

## Contributing

Contributions, issues, and feature requests are welcome. Feel free to open an issue or submit a pull request.

---

## License

This project is licensed under the [MIT License](LICENSE).
