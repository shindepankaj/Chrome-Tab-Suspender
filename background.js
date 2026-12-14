const ALARM_NAME = "checkInactiveTabs";
const DEFAULT_TIMEOUT_MINUTES = 10 / 60; // 10 seconds for testing
const CHECK_INTERVAL_MINUTES = 1 / 60;   // Check every 1 second for accurate 5s warning
const WARNING_THRESHOLD_MS = 5000;       // 5-second warning window
const WARNING_PREFIX = "⏳ ";
const SUSPENDED_PREFIX = "💤 ";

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

// Reset timer and clear any prefix when switching back to a tab
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  await updateTabTimestamp(tabId);
  await setTabTitlePrefix(tabId, null);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === "complete") {
    await updateTabTimestamp(tabId);
    await setTabTitlePrefix(tabId, null);
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { tabLastActive = {} } = await chrome.storage.local.get("tabLastActive");
  delete tabLastActive[tabId];
  await chrome.storage.local.set({ tabLastActive });
});

// Listen for manual suspend requests from popup.js so they also get the 💤 prefix
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "SUSPEND_TAB" && message.tabId) {
    suspendTabWithIndicator(message.tabId)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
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

// Set "⏳ ", "💤 ", or pass null to remove both prefixes
async function setTabTitlePrefix(tabId, activePrefix) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (prefix, warnPrefix, suspPrefix) => {
        let cleanTitle = document.title;
        if (cleanTitle.startsWith(warnPrefix)) {
          cleanTitle = cleanTitle.slice(warnPrefix.length);
        } else if (cleanTitle.startsWith(suspPrefix)) {
          cleanTitle = cleanTitle.slice(suspPrefix.length);
        }
        document.title = prefix ? prefix + cleanTitle : cleanTitle;
      },
      args: [activePrefix, WARNING_PREFIX, SUSPENDED_PREFIX]
    });
  } catch {
    // Ignore restricted pages (e.g., chrome://, Chrome Web Store, PDF viewer)
  }
}

// Helper: prepend "💤 " and discard the tab
async function suspendTabWithIndicator(tabId) {
  await setTabTitlePrefix(tabId, SUSPENDED_PREFIX);
  await chrome.tabs.discard(tabId);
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
    if (!tab.url || !/^https?:\/\//i.test(tab.url)) {
      continue;
    }
    if (isUrlWhitelisted(tab.url, whitelistedDomains)) {
      continue;
    }

    const lastActive = tabLastActive[tab.id] || now;
    const remainingMs = timeoutMs - (now - lastActive);

    if (remainingMs <= 0) {
      try {
        await suspendTabWithIndicator(tab.id);
      } catch (err) {
        console.error(`Auto-suspend failed for tab ${tab.id}:`, err);
      }
    } else if (remainingMs <= WARNING_THRESHOLD_MS) {
      if (!tab.title?.startsWith(WARNING_PREFIX)) {
        await setTabTitlePrefix(tab.id, WARNING_PREFIX);
      }
    }
  }
});
