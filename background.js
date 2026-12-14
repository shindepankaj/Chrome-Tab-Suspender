const ALARM_NAME = "checkInactiveTabs";
const DEFAULT_TIMEOUT_MINUTES = 10 / 60; // 10 seconds for testing
const CHECK_INTERVAL_MINUTES = 1 / 60;   // Check every 1 second for accurate 5s countdown
const WARNING_THRESHOLD_MS = 5000;       // 5-second countdown window
const WARNING_ICON = "⏳";
const SUSPENDED_PREFIX = "💤 ";

let cachedNotificationIcon = null;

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

// Generate a valid 64x64 PNG data URL so OS notification banners never reject the icon
async function getSafeNotificationIcon() {
  if (cachedNotificationIcon) return cachedNotificationIcon;

  const canvas = new OffscreenCanvas(64, 64);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#1a73e8";
  ctx.fillRect(0, 0, 64, 64);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 32px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("zZ", 32, 34);

  const blob = await canvas.convertToBlob({ type: "image/png" });
  cachedNotificationIcon = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });

  return cachedNotificationIcon;
}

function cleanNotificationTitle(title = "") {
  const countdownRegex = new RegExp(`^${WARNING_ICON}\\s*\\d+s\\s+`);
  return (
    title
      .replace(countdownRegex, "")
      .replace(SUSPENDED_PREFIX, "")
      .trim() || "Untitled Page"
  );
}

function getHostnameLabel(url = "") {
  try {
    return new URL(url).hostname;
  } catch {
    return url || "tab";
  }
}

function truncateTwoLines(text = "", maxLength = 85) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

async function notifyTabSuspended(tab) {
  if (!chrome.notifications?.create) return;

  try {
    const iconUrl = await getTabNotificationIcon(tab?.favIconUrl);
    const cleanTitle = truncateTwoLines(cleanNotificationTitle(tab?.title), 85);
    const host = getHostnameLabel(tab?.url);

    chrome.notifications.create(
      {
        type: "basic",
        iconUrl,
        title: `Suspended • ${host}`,
        message: cleanTitle
      },
      () => {
        void chrome.runtime.lastError;
      }
    );
  } catch {
    // Ignore if OS notifications are disabled
  }
}


async function getFallbackNotificationIcon() {
  if (cachedNotificationIcon) return cachedNotificationIcon;

  const canvas = new OffscreenCanvas(64, 64);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#1a73e8";
  ctx.fillRect(0, 0, 64, 64);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 32px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("zZ", 32, 34);

  const blob = await canvas.convertToBlob({ type: "image/png" });
  cachedNotificationIcon = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });

  return cachedNotificationIcon;
}

// Fetch the tab's favicon and convert it to a clean 64x64 PNG data URL
async function getTabNotificationIcon(favIconUrl) {
  if (!favIconUrl || (!favIconUrl.startsWith("http://") && !favIconUrl.startsWith("https://") && !favIconUrl.startsWith("data:"))) {
    return getFallbackNotificationIcon();
  }

  try {
    const response = await fetch(favIconUrl);
    if (!response.ok) return getFallbackNotificationIcon();

    const rawBlob = await response.blob();
    const bitmap = await createImageBitmap(rawBlob);

    const canvas = new OffscreenCanvas(64, 64);
    const ctx = canvas.getContext("2d");

    // White rounded background so transparent dark favicons remain clearly visible
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(0, 0, 64, 64, 12);
    ctx.fill();

    // Draw the website's favicon centered with padding
    ctx.drawImage(bitmap, 10, 10, 44, 44);
    bitmap.close();

    const pngBlob = await canvas.convertToBlob({ type: "image/png" });
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.readAsDataURL(pngBlob);
    });
  } catch {
    return getFallbackNotificationIcon();
  }
}


async function suspendTabWithIndicator(tabId) {
  let tabInfo = null;
  try {
    tabInfo = await chrome.tabs.get(tabId);
  } catch {
    tabInfo = null;
  }

  await setTabTitlePrefix(tabId, SUSPENDED_PREFIX);
  await chrome.tabs.discard(tabId);
  notifyTabSuspended(tabInfo);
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
