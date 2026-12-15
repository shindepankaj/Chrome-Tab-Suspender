const DEFAULT_TIMEOUT_MINUTES = 10 / 60;

document.addEventListener("DOMContentLoaded", async () => {
  const toggleSuspenderBtn = document.getElementById("toggleSuspenderBtn");
  const toggleBtnText = document.getElementById("toggleBtnText");
  const tabCountEl = document.getElementById("tabCount");
  const suspendAllBtn = document.getElementById("suspendAllBtn");
  const timeoutSelect = document.getElementById("timeoutSelect");
  const notificationsToggle = document.getElementById("notificationsToggle");
  const domainInput = document.getElementById("domainInput");
  const addDomainBtn = document.getElementById("addDomainBtn");
  const addCurrentBtn = document.getElementById("addCurrentBtn");
  const whitelistTagsEl = document.getElementById("whitelistTags");
  const tabListEl = document.getElementById("tabList");

  function renderToggleButton(isEnabled) {
    if (!toggleSuspenderBtn || !toggleBtnText) return;
    toggleSuspenderBtn.classList.toggle("enabled", isEnabled);
    toggleSuspenderBtn.classList.toggle("disabled", !isEnabled);
    toggleBtnText.textContent = isEnabled ? "Auto-Suspend: ON" : "Auto-Suspend: PAUSED";
  }

  function normalizeDomain(input) {
    const trimmed = input.trim().toLowerCase();
    if (!trimmed) return "";
    try {
      const urlStr = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
      return new URL(urlStr).hostname.replace(/^www\./, "");
    } catch {
      return trimmed.replace(/^www\./, "");
    }
  }

  function isUrlWhitelisted(url, whitelistedDomains) {
    if (!url || !Array.isArray(whitelistedDomains) || whitelistedDomains.length === 0) {
      return false;
    }
    try {
      const hostname = new URL(url).hostname.toLowerCase();
      return whitelistedDomains.some((domain) => {
        const clean = domain.toLowerCase().trim();
        return hostname === clean || hostname.endsWith(`.${clean}`);
      });
    } catch {
      return false;
    }
  }

  function cleanDisplayTitle(title = "") {
    return title
      .replace(/^(?:[\u23F3]\s*\d+s\s*|[\uD83D\uDCA4]\s*)+/u, "")
      .trim() || "Untitled Page";
  }

  async function suspendTab(tabId) {
    return chrome.runtime.sendMessage({ type: "SUSPEND_TAB", tabId });
  }

  function renderWhitelist(domains) {
    whitelistTagsEl.innerHTML = "";
    for (const domain of domains) {
      const tag = document.createElement("span");
      tag.className = "domain-tag";
      tag.textContent = domain;

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.textContent = "×";
      removeBtn.title = `Remove ${domain}`;
      removeBtn.addEventListener("click", async () => {
        const { whitelistedDomains = [] } = await chrome.storage.local.get("whitelistedDomains");
        const updated = whitelistedDomains.filter((d) => d !== domain);
        await chrome.storage.local.set({ whitelistedDomains: updated });
        renderWhitelist(updated);
        await renderTabs();
      });

      tag.appendChild(removeBtn);
      whitelistTagsEl.appendChild(tag);
    }
  }

  async function addDomainToWhitelist(rawDomain) {
    const clean = normalizeDomain(rawDomain);
    if (!clean) return;

    const { whitelistedDomains = [] } = await chrome.storage.local.get("whitelistedDomains");
    if (!whitelistedDomains.includes(clean)) {
      const updated = [...whitelistedDomains, clean];
      await chrome.storage.local.set({ whitelistedDomains: updated });
      renderWhitelist(updated);
      await renderTabs();
    }
  }

  async function renderTabs() {
    const { whitelistedDomains = [] } = await chrome.storage.local.get("whitelistedDomains");
    const tabs = await chrome.tabs.query({});
    tabCountEl.textContent = String(tabs.length);
    tabListEl.innerHTML = "";

    if (tabs.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No open tabs found.";
      tabListEl.appendChild(empty);
      return;
    }

    for (const tab of tabs) {
      const item = document.createElement("div");
      item.className = "tab-item";

      const info = document.createElement("div");
      info.className = "tab-info";

      const favicon = document.createElement("img");
      favicon.className = "tab-favicon";
      favicon.src = tab.favIconUrl || "icons/icon16.png";
      favicon.onerror = () => {
        favicon.src = "icons/icon16.png";
      };

      const title = document.createElement("span");
      title.className = "tab-title";
      title.textContent = cleanDisplayTitle(tab.title);
      title.title = cleanDisplayTitle(tab.title);

      info.appendChild(favicon);
      info.appendChild(title);
      item.appendChild(info);

      const isHttp = tab.url && (tab.url.startsWith("http://") || tab.url.startsWith("https://"));

      if (tab.active) {
        const badge = document.createElement("span");
        badge.className = "badge badge-active";
        badge.textContent = "Active";
        item.appendChild(badge);
      } else if (tab.discarded) {
        const badge = document.createElement("span");
        badge.className = "badge badge-suspended";
        badge.textContent = "Suspended";
        item.appendChild(badge);
      } else if (isUrlWhitelisted(tab.url, whitelistedDomains)) {
        const badge = document.createElement("span");
        badge.className = "badge badge-whitelisted";
        badge.textContent = "Whitelisted";
        item.appendChild(badge);
      } else if (!isHttp || tab.pinned || tab.audible) {
        const badge = document.createElement("span");
        badge.className = "badge badge-protected";
        badge.textContent = "Protected";
        item.appendChild(badge);
      } else {
        const suspendBtn = document.createElement("button");
        suspendBtn.type = "button";
        suspendBtn.className = "btn-suspend-single";
        suspendBtn.textContent = "Suspend";
        suspendBtn.addEventListener("click", async () => {
          suspendBtn.disabled = true;
          suspendBtn.textContent = "...";
          await suspendTab(tab.id);
          await renderTabs();
        });
        item.appendChild(suspendBtn);
      }

      tabListEl.appendChild(item);
    }
  }

  // Load initial settings
  const {
    extensionEnabled = true,
    suspendAfterMinutes = DEFAULT_TIMEOUT_MINUTES,
    notificationsEnabled = true,
    whitelistedDomains = []
  } = await chrome.storage.local.get([
    "extensionEnabled",
    "suspendAfterMinutes",
    "notificationsEnabled",
    "whitelistedDomains"
  ]);

  renderToggleButton(Boolean(extensionEnabled));
  notificationsToggle.checked = Boolean(notificationsEnabled);

  // Match closest option in timeoutSelect
  const options = Array.from(timeoutSelect.options);
  const bestOption = options.reduce((prev, curr) =>
    Math.abs(Number(curr.value) - Number(suspendAfterMinutes)) <
    Math.abs(Number(prev.value) - Number(suspendAfterMinutes))
      ? curr
      : prev
  );
  if (bestOption) {
    timeoutSelect.value = bestOption.value;
  }

  renderWhitelist(whitelistedDomains);
  await renderTabs();

  // Master Enable / Disable toggle button
  toggleSuspenderBtn.addEventListener("click", async () => {
    const { extensionEnabled: current = true } = await chrome.storage.local.get("extensionEnabled");
    const nextState = !current;
    await chrome.storage.local.set({ extensionEnabled: nextState });
    renderToggleButton(nextState);
  });

  // Timeout dropdown change
  timeoutSelect.addEventListener("change", async () => {
    await chrome.storage.local.set({
      suspendAfterMinutes: Number(timeoutSelect.value)
    });
  });

  // Desktop notifications toggle
  notificationsToggle.addEventListener("change", async () => {
    await chrome.storage.local.set({
      notificationsEnabled: notificationsToggle.checked
    });
  });

  // Add domain from input
  addDomainBtn.addEventListener("click", async () => {
    await addDomainToWhitelist(domainInput.value);
    domainInput.value = "";
  });

  domainInput.addEventListener("keydown", async (e) => {
    if (e.key === "Enter") {
      await addDomainToWhitelist(domainInput.value);
      domainInput.value = "";
    }
  });

  // Add current active tab's domain
  addCurrentBtn.addEventListener("click", async () => {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (activeTab?.url && (activeTab.url.startsWith("http://") || activeTab.url.startsWith("https://"))) {
      await addDomainToWhitelist(activeTab.url);
    }
  });

  // Suspend all eligible inactive tabs
  suspendAllBtn.addEventListener("click", async () => {
    const { whitelistedDomains: currentWhitelist = [] } = await chrome.storage.local.get("whitelistedDomains");
    const tabs = await chrome.tabs.query({});

    for (const tab of tabs) {
      if (!tab.id || tab.active || tab.discarded || tab.audible || tab.pinned) continue;
      if (!tab.url || (!tab.url.startsWith("http://") && !tab.url.startsWith("https://"))) continue;
      if (isUrlWhitelisted(tab.url, currentWhitelist)) continue;

      await suspendTab(tab.id);
    }

    await renderTabs();
  });
});
