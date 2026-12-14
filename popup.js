document.addEventListener("DOMContentLoaded", async () => {
  const tabList = document.getElementById("tab-list");
  const tabCount = document.getElementById("tab-count");

  try {
    // Pass an empty object {} to retrieve all open tabs across all windows
    const tabs = await chrome.tabs.query({});
    tabCount.textContent = tabs.length;

    tabs.forEach((tab) => {
      const li = document.createElement("li");

      const title = document.createElement("div");
      title.className = "tab-title";
      title.textContent = tab.title || "Untitled Tab";

      const url = document.createElement("div");
      url.className = "tab-url";
      url.textContent = tab.url || "";

      li.appendChild(title);
      li.appendChild(url);
      tabList.appendChild(li);
    });
  } catch (error) {
    console.error("Failed to fetch open tabs:", error);
  }
});
