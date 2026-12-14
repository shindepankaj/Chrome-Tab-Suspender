const DEFAULT_TIMEOUT_MINUTES = 10 / 60;

const tabCountEl = document.getElementById("tab-count");
const suspendAllBtn = document.getElementById("suspend-all-btn");
const timeoutSelect = document.getElementById("timeout-select");
const notificationsToggle = document.getElementById("notifications-toggle");
const whitelistInput = document.getElementById("whitelist-input");
const addWhitelistBtn = document.getElementById("add-whitelist-btn");
const whitelistCurrentBtn = document.getElementById("whitelist-current-btn");
const whitelistTagsEl = document.getElementById("whitelist-tags");
const tabListEl = document.getElementById("tab-list");

let whitelistedDomains = [];

function normalizeDomain(input) {
  const raw = String(input || "").trim().toLowerCase();
  if (!raw) return "";
  try {
    const withProtocol = raw.includes("://") ? raw : `https://${raw}`;
    return new URL(withProtocol).hostname.replace(/^www\./, "");
  } catch {
    return raw.replace(/^www\./, "").split("/")[0];
  }
}

function isUrlWhitelisted(url, domains) {
  if (!url || !Array.isArray(domains) || domains.length === 0) return false;
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return domains.some((domain) => {
      const clean = domain.toLowerCase().trim();
      return hostname === clean || hostname.endsWith(`.${clean}`);
    });
  } catch {
    return false;
  }
}

function isSuspendableTab(tab) {
  if (!tab || !tab.id) return false;
  if (tab.active || tab.discarded || tab.audible || tab.pinned) return false;
  if (!tab.url || (!tab.url.startsWith("http://") && !tab.url.startsWith("https://"))) {
    return false;
  }
  if (isUrlWhitelisted(tab.url, whitelistedDomains)) return false;
  return true;
}

function getTabStatus(tab) {
  if (tab.discarded) return { label: "Suspended", suspendable: false };
  if (tab.active) return { label: "Active", suspendable: false };
  if (!tab.url || (!tab.url.startsWith("http://") && !tab.url.startsWith("https://"))) {
    return { label: "Protected", suspendable: false };
  }
  if (isUrlWhitelisted(tab.url, whitelistedDomains)) {
    return { label: "Whitelisted", suspendable: false };
  }
  if (tab.pinned || tab.audible) {
    return { label: "Protected", suspendable: false };
  }
  return { label: "Suspend", suspendable: true };
}

function renderWhitelistTags() {
  whitelistTagsEl.innerHTML = "";
  for (const domain of whitelistedDomains) {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = domain;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "×";
    removeBtn.title = `Remove ${domain}`;
    removeBtn.addEventListener("click", async () => {
      whitelistedDomains = whitelistedDomains.filter((d) => d !== domain);
      await chrome.storage.local.set({ whitelistedDomains });
      renderWhitelistTags();
      await renderTabs();
    });

    tag.appendChild(removeBtn);
    whitelistTagsEl.appendChild(tag);
  }
}

async function addDomainToWhitelist(rawDomain) {
  const domain = normalizeDomain(rawDomain);
  if (!domain || whitelistedDomains.includes(domain)) return;

  whitelistedDomains = [...whitelistedDomains, domain];
  await chrome.storage.local.set({ whitelistedDomains });
  renderWhitelistTags();
  await renderTabs();
}

async function requestSuspendTab(tabId) {
  return chrome.runtime.sendMessage({ type: "SUSPEND_TAB", tabId });
}

async function renderTabs() {
  const tabs = await chrome.tabs.query({});
  tabCountEl.textContent = String(tabs.length);
  tabListEl.innerHTML = "";

  let eligibleCount = 0;

  for (const tab of tabs) {
    const li = document.createElement("li");
    if (tab.discarded) li.classList.add("discarded");

    const infoDiv = document.createElement("div");
    infoDiv.className = "tab-info";

    const titleDiv = document.createElement("div");
    titleDiv.className = "tab-title";
    titleDiv.textContent = tab.title || "Untitled Page";

    const urlDiv = document.createElement("div");
    urlDiv.className = "tab-url";
    urlDiv.textContent = tab.url || "";

    infoDiv.appendChild(titleDiv);
    infoDiv.appendChild(urlDiv);

    const status = getTabStatus(tab);
    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.textContent = status.label;
    actionBtn.disabled = !status.suspendable;

    if (status.suspendable) {
      eligibleCount += 1;
      actionBtn.addEventListener("click", async () => {
        actionBtn.disabled = true;
        actionBtn.textContent = "Suspending…";
        await requestSuspendTab(tab.id);
        await renderTabs();
      });
    }

    li.appendChild(infoDiv);
    li.appendChild(actionBtn);
    tabListEl.appendChild(li);
  }

  suspendAllBtn.disabled = eligibleCount === 0;
}

async function init() {
  const {
    suspendAfterMinutes = DEFAULT_TIMEOUT_MINUTES,
    whitelistedDomains: savedDomains = [],
    notificationsEnabled = true
  } = await chrome.storage.local.get([
    "suspendAfterMinutes",
    "whitelistedDomains",
    "notificationsEnabled"
  ]);

  whitelistedDomains = Array.isArray(savedDomains) ? savedDomains : [];

  // Sync timeout dropdown
  const targetVal = String(suspendAfterMinutes);
  const matchingOption = Array.from(timeoutSelect.options).find(
    (opt) => Math.abs(Number(opt.value) - Number(targetVal)) < 0.001
  );
  if (matchingOption) {
    timeoutSelect.value = matchingOption.value;
  }

  // Sync notifications checkbox
  notificationsToggle.checked = Boolean(notificationsEnabled);

  timeoutSelect.addEventListener("change", async () => {
    const minutes = parseFloat(timeoutSelect.value);
    await chrome.storage.local.set({ suspendAfterMinutes: minutes });
  });

  notificationsToggle.addEventListener("change", async () => {
    await chrome.storage.local.set({
      notificationsEnabled: Boolean(notificationsToggle.checked)
    });
  });

  addWhitelistBtn.addEventListener("click", async () => {
    await addDomainToWhitelist(whitelistInput.value);
    whitelistInput.value = "";
  });

  whitelistInput.addEventListener("keydown", async (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      await addDomainToWhitelist(whitelistInput.value);
      whitelistInput.value = "";
    }
  });

  whitelistCurrentBtn.addEventListener("click", async () => {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (activeTab?.url) {
      await addDomainToWhitelist(activeTab.url);
    }
  });

  suspendAllBtn.addEventListener("click", async () => {
    suspendAllBtn.disabled = true;
    const tabs = await chrome.tabs.query({});
    const targets = tabs.filter(isSuspendableTab);
    for (const tab of targets) {
      await requestSuspendTab(tab.id);
    }
    await renderTabs();
  });

  renderWhitelistTags();
  await renderTabs();
}

document.addEventListener("DOMContentLoaded", init);