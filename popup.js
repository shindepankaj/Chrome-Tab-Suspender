document.addEventListener("DOMContentLoaded", async () => {
  const tabList = document.getElementById("tab-list");
  const tabCount = document.getElementById("tab-count");
  const suspendAllBtn = document.getElementById("suspend-all-btn");
  const timeoutSelect = document.getElementById("timeout-select");
  const whitelistInput = document.getElementById("whitelist-input");
  const addWhitelistBtn = document.getElementById("add-whitelist-btn");
  const whitelistCurrentBtn = document.getElementById("whitelist-current-btn");
  const whitelistTags = document.getElementById("whitelist-tags");

  let whitelistedDomains = [];

  // Load initial settings
  const stored = await chrome.storage.local.get([
    "suspendAfterMinutes",
    "whitelistedDomains"
  ]);
  timeoutSelect.value = String(stored.suspendAfterMinutes ?? 0.1667);
  whitelistedDomains = Array.isArray(stored.whitelistedDomains)
    ? stored.whitelistedDomains
    : [];

  timeoutSelect.addEventListener("change", async (e) => {
    const minutes = Number(e.target.value);
    await chrome.storage.local.set({ suspendAfterMinutes: minutes });
  });

  // Normalize user input or URL to a clean root hostname
  function normalizeDomain(raw) {
    let value = raw.trim().toLowerCase();
    if (!value) return null;
    try {
      if (!value.startsWith("http://") && !value.startsWith("https://")) {
        value = `https://${value}`;
      }
      const hostname = new URL(value).hostname.replace(/^www\./, "");
      return hostname || null;
    } catch {
      return null;
    }
  }

  function isUrlWhitelisted(url) {
    if (!url || whitelistedDomains.length === 0) return false;
    try {
      const hostname = new URL(url).hostname.toLowerCase();
      return whitelistedDomains.some(
        (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
      );
    } catch {
      return false;
    }
  }

  async function saveWhitelist(updatedList) {
    whitelistedDomains = updatedList;
    await chrome.storage.local.set({ whitelistedDomains });
    renderWhitelist();
    renderTabs();
  }

  async function addDomain(rawDomain) {
    const domain = normalizeDomain(rawDomain);
    if (!domain || whitelistedDomains.includes(domain)) return;
    await saveWhitelist([...whitelistedDomains, domain]);
    whitelistInput.value = "";
  }

  function renderWhitelist() {
    whitelistTags.innerHTML = "";
    whitelistedDomains.forEach((domain) => {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = domain;

      const removeBtn = document.createElement("button");
      removeBtn.textContent = "×";
      removeBtn.title = `Remove ${domain}`;
      removeBtn.addEventListener("click", () => {
        saveWhitelist(whitelistedDomains.filter((d) => d !== domain));
      });

      tag.appendChild(removeBtn);
      whitelistTags.appendChild(tag);
    });
  }

  addWhitelistBtn.addEventListener("click", () => addDomain(whitelistInput.value));
  whitelistInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addDomain(whitelistInput.value);
  });

  whitelistCurrentBtn.addEventListener("click", async () => {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (activeTab?.url) {
      await addDomain(activeTab.url);
    }
  });

  function canSuspend(tab) {
    if (!tab.id || tab.active || tab.discarded || tab.audible || tab.pinned) {
      return false;
    }
    if (!tab.url || tab.url.startsWith("chrome://") || tab.url.startsWith("edge://")) {
      return false;
    }
    if (isUrlWhitelisted(tab.url)) {
      return false;
    }
    return true;
  }

  async function suspendTab(tab, li, btn) {
    try {
      await chrome.runtime.sendMessage({ type: "SUSPEND_TAB", tabId: tab.id });
      li.classList.remove("about-to-suspend");
      li.classList.add("discarded");
      btn.textContent = "Suspended";
      btn.disabled = true;
    } catch (error) {
      console.error(`Failed to suspend tab ${tab.id}:`, error);
    }
  }


  async function renderTabs() {
    tabList.innerHTML = "";
    const tabs = await chrome.tabs.query({});
    tabCount.textContent = tabs.length;

    tabs.forEach((tab) => {
      const li = document.createElement("li");
      if (tab.discarded) li.classList.add("discarded");

      const info = document.createElement("div");
      info.className = "tab-info";

      const title = document.createElement("div");
      title.className = "tab-title";
      title.textContent = tab.title || "Untitled Tab";

      const url = document.createElement("div");
      url.className = "tab-url";
      url.textContent = tab.url || "";

      info.appendChild(title);
      info.appendChild(url);

      const actionBtn = document.createElement("button");

      if (tab.active) {
        actionBtn.textContent = "Active";
        actionBtn.disabled = true;
      } else if (tab.discarded) {
        actionBtn.textContent = "Suspended";
        actionBtn.disabled = true;
      } else if (isUrlWhitelisted(tab.url)) {
        actionBtn.textContent = "Whitelisted";
        actionBtn.disabled = true;
      } else if (!canSuspend(tab)) {
        actionBtn.textContent = "Protected";
        actionBtn.disabled = true;
      } else {
        actionBtn.textContent = "Suspend";
        actionBtn.addEventListener("click", () => suspendTab(tab, li, actionBtn));
      }

      li.appendChild(info);
      li.appendChild(actionBtn);
      tabList.appendChild(li);
    });
  }

  suspendAllBtn.addEventListener("click", async () => {
    const tabs = await chrome.tabs.query({});
    const suspendableTabs = tabs.filter(canSuspend);

    await Promise.all(
      suspendableTabs.map((tab) =>
        chrome.runtime
          .sendMessage({ type: "SUSPEND_TAB", tabId: tab.id })
          .catch((err) => console.error(err))
      )
    );

    renderTabs();
  });

  renderWhitelist();
  renderTabs();
});
