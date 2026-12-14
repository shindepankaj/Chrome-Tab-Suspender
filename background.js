const ALARM_NAME = "checkInactiveTabs";
const DEFAULT_TIMEOUT_MINUTES = 10 / 60; // 10 seconds for testing
const CHECK_INTERVAL_MINUTES = 1 / 60;   // Check every 1 second for accurate 5s countdown
const WARNING_THRESHOLD_MS = 5000;       // 5-second countdown window
const WARNING_ICON = "⏳";
const SUSPENDED_PREFIX = "💤 ";

// Sync hover tooltip immediately every time the service worker wakes up
syncActionTooltip();

chrome.runtime.onInstalled.addListener(initialize);
chrome.runtime.onStartup.addListener(initialize);

async function syncActionTooltip() {
  const { suspendAfterMinutes } = await chrome.storage.local.get("suspendAfterMinutes");
  const activeTimeout = suspendAfterMinutes ?? DEFAULT_TIMEOUT_MINUTES;
  await updateActionTooltip(activeTimeout);
}

async function initialize() {
  const { suspendAfterMinutes, whitelistedDomains } = await chrome.storage.local.get([
    "suspendAfterMinutes",
    "whitelistedDomains"
  ]);

  const activeTimeout = suspendAfterMinutes ?? DEFAULT_TIMEOUT_MINUTES;
  if (suspendAfterMinutes === undefined) {
    await chrome.storage.local.set({ suspendAfterMinutes: activeTimeout });
  }
  if (whitelistedDomains === undefined) {
    await chrome.storage.local.set({ whitelistedDomains: new Array() });
  }

  await updateActionTooltip(activeTimeout);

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

function formatHoverTime(minutes) {
  if (!minutes || minutes <= 0) return "OFF";
  if (minutes < 1) {
    const secs = Math.round(minutes * 60);
    return `${secs} ${secs === 1 ? "second" : "seconds"}`;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    const hrs = minutes / 60;
    return `${hrs} ${hrs === 1 ? "hour" : "hours"}`;
  }
  const mins = Math.round(minutes);
  return `${mins} ${mins === 1 ? "minute" : "minutes"}`;
}

async function updateActionTooltip(minutes) {
  const label = formatHoverTime(minutes);
  const isOff = label === "OFF";

  await chrome.action.setBadgeText({ text: "" });
  await chrome.action.setTitle({
    title: isOff
      ? "Chrome Tab Suspender — Auto-suspend: OFF"
      : `Chrome Tab Suspender — Auto-suspend after ${label}`
  });
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.suspendAfterMinutes) {
    updateActionTooltip(changes.suspendAfterMinutes.newValue);
  }
});

// Reset timer and clear any countdown or suspended prefix when switching back to a tab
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

// Listen for manual suspend requests from popup.js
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

// Strip any existing "⏳ Xs " or "💤 " prefix and apply the new prefix (or restore clean title)
async function setTabTitlePrefix(tabId, activePrefix) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (prefix, warnIcon, suspPrefix) => {
        const countdownRegex = new RegExp(`^${warnIcon}\\s*\\d+s\\s+`);
        const cleanTitle = document.title
          .replace(countdownRegex, "")
          .replace(suspPrefix, "");

        document.title = prefix ? prefix + cleanTitle : cleanTitle;
      },
      args: [activePrefix, WARNING_ICON, SUSPENDED_PREFIX]
    });
  } catch {
    // Ignore restricted pages (chrome://, Chrome Web Store, PDF viewer)
  }
}

async function suspendTabWithIndicator(tabId) {
  await setTabTitlePrefix(tabId, SUSPENDED_PREFIX);
  await chrome.tabs.discard(tabId);
}

// Periodic inactivity check with 5-second title countdown
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;

  const {
    suspendAfterMinutes = DEFAULT_TIMEOUT_MINUTES,
    tabLastActive = {},
    whitelistedDomains = new Array()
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
    if (!tab.url || (!tab.url.startsWith("http://") && !tab.url.startsWith("https://"))) {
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
      const secsLeft = Math.max(1, Math.ceil(remainingMs / 1000));
      const countdownPrefix = `${WARNING_ICON} ${secsLeft}s `;

      if (!tab.title?.startsWith(countdownPrefix)) {
        await setTabTitlePrefix(tab.id, countdownPrefix);
      }
    }
  }
});
