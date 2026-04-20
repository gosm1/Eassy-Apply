// background.js
// Responsibilities: context menu setup, command handling, message routing.
// No DOM access here — runs as a service worker.

// ─── Context Menu ─────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {

  // Parent
  chrome.contextMenus.create({
    id: "easyapply-root",
    title: "EasyApply",
    contexts: ["editable", "page"],
  });

  // Individual fields — only on editable inputs
  chrome.contextMenus.create({
    id: "paste-github",
    parentId: "easyapply-root",
    title: "Paste GitHub",
    contexts: ["editable"],
  });

  chrome.contextMenus.create({
    id: "paste-linkedin",
    parentId: "easyapply-root",
    title: "Paste LinkedIn",
    contexts: ["editable"],
  });

  chrome.contextMenus.create({
    id: "paste-website",
    parentId: "easyapply-root",
    title: "Paste Portfolio",
    contexts: ["editable"],
  });

  // Separator
  chrome.contextMenus.create({
    id: "separator",
    parentId: "easyapply-root",
    type: "separator",
    contexts: ["editable", "page"],
  });

  // Fill whole page — available anywhere on the page
  chrome.contextMenus.create({
    id: "fill-all",
    parentId: "easyapply-root",
    title: "Fill whole page",
    contexts: ["editable", "page"],
  });

});

// ─── Context Menu Click Handler ───────────────────────────────────────────────

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;

  if (info.menuItemId === "fill-all") {
    chrome.tabs.sendMessage(tab.id, { type: "FILL_ALL" });
    return;
  }

  const fieldMap = {
    "paste-github": "github",
    "paste-linkedin": "linkedin",
    "paste-website": "website",
  };

  const field = fieldMap[info.menuItemId];
  if (field) {
    chrome.tabs.sendMessage(tab.id, { type: "PASTE_FIELD", field });
  }
});

// ─── Keyboard Shortcuts ───────────────────────────────────────────────────────
// Declared in manifest.json under "commands"

chrome.commands.onCommand.addListener((command, tab) => {
  if (!tab?.id) return;

  const commandMap = {
    "paste-github": "github",
    "paste-linkedin": "linkedin",
    "paste-website": "website",
  };

  const field = commandMap[command];
  if (field) {
    chrome.tabs.sendMessage(tab.id, { type: "PASTE_FIELD", field });
  }
});