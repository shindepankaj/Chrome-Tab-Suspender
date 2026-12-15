const ALARM_NAME = "checkInactiveTabs";
const DEFAULT_TIMEOUT_MINUTES = 10 / 60; // 10 seconds for testing
const CHECK_INTERVAL_MINUTES = 1 / 60;   // Check every 1 second for accurate 5s countdown
const WARNING_THRESHOLD_MS = 5000;       // 5-second countdown window
const WARNING_ICON = "\u23F3";          // ⏳ (ASCII-safe escape)
const SUSPENDED_PREFIX = "\uD83D\uDCA4 "; // 💤 (ASCII-safe surrogate pair escape)

let cachedNotificationIcon = null;

// Serialize read-modify-write operations on tabLastActive within this service worker lifetime
let tabLastActiveQueue = Promise.resolve();

function enqueueTabLastActiveUpdate(mutator) {
  const next = tabLastActiveQueue.then(async () => {
    const { tabLastActive = {} } = await chrome.storage.local.get("tabLastActive");
    const nextMap = (tabLastActive && typeof tabLastActive === "object") ? { ...tabLastActive } : {};
    const changed = await mutator(nextMap);
    if (changed) {
      await chrome.storage.local.set({ tabLastActive: nextMap });
    }
    return nextMap;
  });

  // Keep the queue chain alive even if a single task rejects
  tabLastActiveQueue = next.catch(() => {});
  return next;
}

// Sync hover tooltip and badge immediately every time the service worker wakes up
syncActionTooltip();

chrome.runtime.onInstalled.addListener(initialize);
chrome.runtime.onStartup.addListener(initialize);

async function syncActionTooltip() {
  const {
    suspendAfterMinutes,
    extensionEnabled = true
  } = await chrome.storage.local.get(["suspendAfterMinutes", "extensionEnabled"]);

  const activeTimeout = suspendAfterMinutes ?? DEFAULT_TIMEOUT_MINUTES;
  await updateActionTooltip(activeTimeout, extensionEnabled);
}

async function initialize() {
  const {
    suspendAfterMinutes,
    whitelistedDomains,
    notificationsEnabled,
    extensionEnabled
  } = await chrome.storage.local.get([
    "suspendAfterMinutes",
    "whitelistedDomains",
    "notificationsEnabled",
    "extensionEnabled"
  ]);

  const activeTimeout = suspendAfterMinutes ?? DEFAULT_TIMEOUT_MINUTES;
  const isEnabled = extensionEnabled ?? true;

  if (suspendAfterMinutes === undefined) {
    await chrome.storage.local.set({ suspendAfterMinutes: activeTimeout });
  }
  if (whitelistedDomains === undefined) {
    await chrome.storage.local.set({ whitelistedDomains: [] });
  }
  if (notificationsEnabled === undefined) {
    await chrome.storage.local.set({ notificationsEnabled: true });
  }
  if (extensionEnabled === undefined) {
    await chrome.storage.local.set({ extensionEnabled: true });
  }

  await updateActionTooltip(activeTimeout, isEnabled);

  const tabs = await chrome.tabs.query({});
  const now = Date.now();

  await enqueueTabLastActiveUpdate((tabLastActive) => {
    let changed = false;
    for (const tab of tabs) {
      if (tab.id && !tabLastActive[tab.id]) {
        tabLastActive[tab.id] = now;
        changed = true;
      }
    }
    return changed;
  });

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

async function updateActionTooltip(minutes, isEnabled = true) {
  const label = formatHoverTime(minutes);
  const isPaused = !isEnabled;
  const isOff = isPaused || label === "OFF";

  await chrome.action.setBadgeText({ text: isPaused ? "OFF" : "" });
  if (isPaused) {
    await chrome.action.setBadgeBackgroundColor({ color: "#5f6368" });
  }

  let title;
  if (isPaused) {
    title = "Chrome Tab Suspender — Auto-suspend: PAUSED";
  } else if (isOff) {
    title = "Chrome Tab Suspender — Auto-suspend: OFF";
  } else {
    title = `Chrome Tab Suspender — Auto-suspend after ${label}`;
  }

  await chrome.action.setTitle({ title });
}

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== "local") return;

  if (changes.suspendAfterMinutes || changes.extensionEnabled) {
    const {
      suspendAfterMinutes = DEFAULT_TIMEOUT_MINUTES,
      extensionEnabled = true
    } = await chrome.storage.local.get(["suspendAfterMinutes", "extensionEnabled"]);

    await updateActionTooltip(suspendAfterMinutes, extensionEnabled);

    if (changes.extensionEnabled) {
      const tabs = await chrome.tabs.query({});
      if (!extensionEnabled) {
        // Clear any active countdown prefixes when paused (keep 💤 on already discarded tabs)
        for (const tab of tabs) {
          if (tab.id && !tab.discarded) {
            await setTabTitlePrefix(tab.id, null);
          }
        }
      } else {
        // Reset tab activity timestamps when re-enabled so tabs get a fresh inactivity window
        const now = Date.now();
        await enqueueTabLastActiveUpdate((tabLastActive) => {
          for (const tab of tabs) {
            if (tab.id) {
              tabLastActive[tab.id] = now;
            }
          }
          return true;
        });
      }
    }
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
  await enqueueTabLastActiveUpdate((tabLastActive) => {
    if (!(tabId in tabLastActive)) return false;
    delete tabLastActive[tabId];
    return true;
  });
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
  if (!tabId) return;
  await enqueueTabLastActiveUpdate((tabLastActive) => {
    tabLastActive[tabId] = Date.now();
    return true;
  });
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

// Store clean original title per page window, guard against SPA/dynamic title overwrites via MutationObserver,
// and apply or clear the prefix cleanly without stacking
async function setTabTitlePrefix(tabId, activePrefix) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (prefix) => {
        const stripPrefixes = (str) => {
          let s = String(str || "");
          let changed = true;
          while (changed) {
            changed = false;
            const trimmed = s.replace(/^[\s\uFE0F]+/, "");
            if (trimmed !== s) {
              s = trimmed;
              changed = true;
            }
            // Strip hourglass countdown prefix (⏳ + optional variation selector + optional space + digits + "s")
            if (s.startsWith("\u23F3")) {
              s = s.slice(1).replace(/^[\uFE0F\s]*\d+s\s*/i, "");
              changed = true;
            }
            // Strip sleeping emoji prefix (💤 + optional variation selector + optional space)
            if (s.startsWith("\uD83D\uDCA4")) {
              s = s.slice(2).replace(/^[\uFE0F\s]*/, "");
              changed = true;
            }
          }
          return s;
        };

        const applyGuardedTitle = () => {
          const pfx = window.__ctsActivePrefix;
          const base = window.__ctsCleanTitle || stripPrefixes(document.title) || "Untitled Page";
          const desired = pfx ? `${pfx}${base}` : base;

          if (document.title !== desired) {
            window.__ctsInternalWrite = true;
            document.title = desired;
            window.__ctsInternalWrite = false;
          }
        };

        // Initialize one-time MutationObserver to intercept dynamic SPA title updates (e.g., YouTube, Gmail)
        if (!window.__ctsTitleObserver) {
          const handleTitleMutation = () => {
            if (window.__ctsInternalWrite) return;

            const current = document.title || "";
            const hasOurPrefix =
              current.startsWith("\u23F3") || current.startsWith("\uD83D\uDCA4");

            // Capture the site's updated underlying title without losing our active prefix
            const stripped = stripPrefixes(current);
            if (stripped.length > 0) {
              window.__ctsCleanTitle = stripped;
            }

            if (window.__ctsActivePrefix && !hasOurPrefix) {
              applyGuardedTitle();
            }
          };

          const observer = new MutationObserver(handleTitleMutation);
          const titleEl = document.querySelector("title");

          if (titleEl) {
            observer.observe(titleEl, {
              childList: true,
              characterData: true,
              subtree: true
            });
          } else if (document.head) {
            observer.observe(document.head, {
              childList: true,
              subtree: true
            });
          }

          window.__ctsTitleObserver = observer;
        }

        // Capture initial clean title if not yet stored
        if (!window.__ctsCleanTitle) {
          window.__ctsCleanTitle = stripPrefixes(document.title);
        }

        // Update active prefix state ("⏳ 4s ", "💤 ", or null when restoring)
        window.__ctsActivePrefix = prefix || null;

        // Disconnect observer when prefix is cleared (user returned to tab or page reloaded)
        if (!window.__ctsActivePrefix && window.__ctsTitleObserver) {
          window.__ctsTitleObserver.disconnect();
          window.__ctsTitleObserver = null;
        }

        applyGuardedTitle();
      },
      args: [activePrefix]
    });
  } catch {
    // Ignore restricted pages (chrome://, Chrome Web Store, PDF viewer)
  }
}

function cleanNotificationTitle(title = "") {
  let s = String(title || "");
  let changed = true;
  while (changed) {
    changed = false;
    const trimmed = s.replace(/^[\s\uFE0F]+/, "");
    if (trimmed !== s) {
      s = trimmed;
      changed = true;
    }
    if (s.startsWith("\u23F3")) {
      s = s.slice(1).replace(/^[\uFE0F\s]*\d+s\s*/i, "");
      changed = true;
    }
    if (s.startsWith("\uD83D\uDCA4")) {
      s = s.slice(2).replace(/^[\uFE0F\s]*/, "");
      changed = true;
    }
  }
  return s.trim() || "Untitled Page";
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

  const { notificationsEnabled = true } =
    await chrome.storage.local.get("notificationsEnabled");
  if (!notificationsEnabled) return;

  try {
    const iconUrl = await getTabNotificationIcon(tab);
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

// Helper to fetch an image URL and decode it into an ImageBitmap
async function fetchImageBitmap(url) {
  if (!url) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;

    const rawBlob = await response.blob();
    if (!rawBlob.size || rawBlob.type === "image/svg+xml") return null;

    return await createImageBitmap(rawBlob);
  } catch {
    return null;
  }
}

// Fetch the tab's rasterized favicon (via Chrome's _favicon API first) and render onto a 64x64 rounded card
async function getTabNotificationIcon(tab) {
  let bitmap = null;

  // 1. Try Chrome's built-in _favicon/ cache (automatically rasterizes SVG icons like GitHub into PNG)
  if (tab?.url && (tab.url.startsWith("http://") || tab.url.startsWith("https://"))) {
    const cachedFaviconUrl = new URL(chrome.runtime.getURL("/_favicon/"));
    cachedFaviconUrl.searchParams.set("pageUrl", tab.url);
    cachedFaviconUrl.searchParams.set("size", "64");
    bitmap = await fetchImageBitmap(cachedFaviconUrl.toString());
  }

  // 2. Fallback to tab.favIconUrl if _favicon/ didn't return a bitmap
  if (
    !bitmap &&
    tab?.favIconUrl &&
    (tab.favIconUrl.startsWith("http://") ||
      tab.favIconUrl.startsWith("https://") ||
      tab.favIconUrl.startsWith("data:"))
  ) {
    bitmap = await fetchImageBitmap(tab.favIconUrl);
  }

  if (!bitmap) {
    return getFallbackNotificationIcon();
  }

  try {
    const canvas = new OffscreenCanvas(64, 64);
    const ctx = canvas.getContext("2d");

    // White rounded background so transparent dark favicons (like GitHub's Octocat) remain clearly visible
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
    whitelistedDomains = [],
    extensionEnabled = true
  } = await chrome.storage.local.get([
    "suspendAfterMinutes",
    "tabLastActive",
    "whitelistedDomains",
    "extensionEnabled"
  ]);

  if (!extensionEnabled || suspendAfterMinutes <= 0) return;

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
