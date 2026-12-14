const ALARM_NAME = "checkInactiveTabs";
const DEFAULT_TIMEOUT_MINUTES = 10 / 60; // 10 seconds for testing
const CHECK_INTERVAL_MINUTES = 5 / 60;   // Check every 5 seconds

chrome.runtime.onInstalled.addListener(initialize);
chrome.runtime.onStartup.addListener(initialize);

async function initialize() {
  const { suspendAfterMinutes, whitelistedDomains } = await chrome.storage.local.get([
    "suspendAfterMinutes",
    "whitelistedDomains"
  ]);

  if (suspendAfterMinutes === undefined) {
    await chrome.storage.local.set({ suspendAfterMinutes: DEFAULT_TIMEOUT_MINUTES });
  }
  if (whitelistedDomains === undefined) {
    await chrome.storage.local.set({ whitelistedDomains: [] });
  }

  const tabs = await chrome.tabs.query({});
  const now = Date.now();
  const { tabLastActive = {} } = await chrome.storage.local.get("tabLastActive");

  for (const tab of tabs) {
    if (tab.id && !tabLastActive[tab.id]) {
      tabLastActive[tab.id] = now;
    }
  }
  await chrome.storage.local.set({ tabLastActive });

  await chrome.alarms.clear(ALARM_NAME);
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: CHECK_INTERVAL_MINUTES });
}

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  await updateTabTimestamp(tabId);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === "complete") {
    await updateTabTimestamp(tabId);
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { tabLastActive = {} } = await chrome.storage.local.get("tabLastActive");
  delete tabLastActive[tabId];
  await chrome.storage.local.set({ tabLastActive });
});

async function updateTabTimestamp(tabId) {
  const { tabLastActive = {} } = await chrome.storage.local.get("tabLastActive");
  tabLastActive[tabId] = Date.now();
  await chrome.storage.local.set({ tabLastActive });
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

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;

  const {
    suspendAfterMinutes = DEFAULT_TIMEOUT_MINUTES,
    tabLastActive = {},
    whitelistedDomains = []
  } = await chrome.storage.local.get([
    "suspendAfterMinutes",
    "tabLastActive",
    "whitelistedDomains"
  ]);

  if (suspendAfterMinutes <= 0) return;

  const timeoutMs = suspendAfterMinutes * 60 * 1000;
  const now = Date.now();
  const tabs = await chrome.tabs.query({});

  for (const tab of tabs) {
    if (!tab.id || tab.active || tab.discarded || tab.audible || tab.pinned) {
      continue;
    }
    if (!tab.url || tab.url.startsWith("chrome://") || tab.url.startsWith("edge://")) {
      continue;
    }
    if (isUrlWhitelisted(tab.url, whitelistedDomains)) {
      continue;
    }

    const lastActive = tabLastActive[tab.id] || now;
    if (now - lastActive >= timeoutMs) {
      try {
        console.log(`[Test] Suspending inactive tab: ${tab.title}`);
        await chrome.tabs.discard(tab.id);
      } catch (err) {
        console.error(`Auto-suspend failed for tab ${tab.id}:`, err);
      }
    }
  }
});
