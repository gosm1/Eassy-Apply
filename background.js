// background.js
// Responsibilities: context menu setup, command handling, message routing.
// No DOM access here. This runs as a service worker.

// ─── Context Menu ─────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {

  // Parent
  chrome.contextMenus.create({
    id: "easyapply-root",
    title: "EasyApply",
    contexts: ["editable", "page"],
  });

  // Individual fields. Only shown on editable inputs.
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

  // Fill whole page. Available anywhere on the page.
  chrome.contextMenus.create({
    id: "fill-all",
    parentId: "easyapply-root",
    title: "Fill whole page",
    contexts: ["editable", "page"],
  });

});

// ─── Reliable messaging ───────────────────────────────────────────────────────
// Tabs opened before the extension was installed/reloaded don't have content.js
// running yet, so sendMessage throws "Receiving end does not exist". We inject
// on demand and retry. Pages like chrome://, the Web Store, and PDF viewers
// cannot host content scripts. Chrome blocks injection there entirely.

async function sendToTab(tabId, message) {
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content.js"],
      });
      await chrome.tabs.sendMessage(tabId, message);
    } catch (err) {
      console.warn("EasyApply: cannot run on this page", err?.message || err);
      flashBadge(tabId, "!", "#ef4444");
    }
  }
}

// Flash a short-lived badge on the extension icon for the given tab.
// Used as visual feedback when we can't show an in-page toast (chrome://,
// Web Store, PDF viewers, etc.) since those pages reject script injection.
function flashBadge(tabId, text, color) {
  try {
    chrome.action.setBadgeBackgroundColor({ color, tabId });
    chrome.action.setBadgeText({ text, tabId });
    setTimeout(() => {
      chrome.action.setBadgeText({ text: "", tabId }).catch(() => {});
    }, 1800);
  } catch {
    // Tab may have closed before the badge call resolved. Ignore.
  }
}

// ─── Context Menu Click Handler ───────────────────────────────────────────────

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;

  if (info.menuItemId === "fill-all") {
    sendToTab(tab.id, { type: "FILL_ALL" });
    return;
  }

  const fieldMap = {
    "paste-github": "github",
    "paste-linkedin": "linkedin",
    "paste-website": "website",
  };

  const field = fieldMap[info.menuItemId];
  if (field) {
    sendToTab(tab.id, { type: "PASTE_FIELD", field });
  }
});

// ─── Keyboard Shortcuts ───────────────────────────────────────────────────────
// Declared in manifest.json under "commands". We do the clipboard write by
// injecting a self-contained function with chrome.scripting.executeScript.
// This avoids relying on the content script being loaded or storage having
// finished loading inside the content script. Fewer moving parts, fewer bugs.

// Keys here must match the command IDs in manifest.json under "commands".
const COMMAND_TO_FIELD = {
  "paste-github":   { key: "github",   label: "GitHub" },
  "paste-linkedin": { key: "linkedin", label: "LinkedIn" },
  "paste-website":  { key: "website",  label: "Portfolio" },
};

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (!tab?.id) return;

  const cmd = COMMAND_TO_FIELD[command];
  if (!cmd) return;

  let data;
  try {
    data = await chrome.storage.sync.get(cmd.key);
  } catch (err) {
    console.warn("[EasyApply] storage read failed:", err?.message || err);
    flashBadge(tab.id, "!", "#ef4444");
    return;
  }
  const value = data[cmd.key];

  try {
    if (!value) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: easyApplyToast,
        args: [`No ${cmd.label} URL saved yet. Open EasyApply to add it.`, false],
      });
      return;
    }

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: easyApplyCopy,
      args: [value, cmd.label],
    });
  } catch (err) {
    console.warn("[EasyApply] cannot run on this page:", err?.message || err);
    flashBadge(tab.id, "!", "#ef4444");
  }
});

// ─── Injected functions ───────────────────────────────────────────────────────
// These are serialized and run inside the target page's isolated world.
// They cannot reference closures, only their `args`.

function easyApplyCopy(text, label) {
  const toast = (ok) => {
    document.getElementById("easyapply-toast")?.remove();
    const div = document.createElement("div");
    div.id = "easyapply-toast";
    div.textContent = ok ? `${label} URL copied!` : "Copy failed. Click the page and try again.";
    Object.assign(div.style, {
      position: "fixed", bottom: "24px", right: "20px",
      background: "#111827", color: "#f8fafc",
      padding: "9px 14px", borderRadius: "9px",
      fontSize: "13px", fontFamily: "system-ui, -apple-system, sans-serif",
      fontWeight: "500", lineHeight: "1.4",
      zIndex: "2147483647", maxWidth: "280px",
      border: `1.5px solid ${ok ? "#22c55e" : "#ef4444"}`,
      transition: "opacity 0.35s ease, transform 0.35s ease",
      pointerEvents: "none",
    });
    document.documentElement.appendChild(div);
    setTimeout(() => {
      div.style.opacity = "0";
      div.style.transform = "translateY(6px)";
      setTimeout(() => div.remove(), 350);
    }, 1800);
  };

  navigator.clipboard.writeText(text)
    .then(() => toast(true))
    .catch(() => {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        Object.assign(ta.style, { position: "fixed", top: "-1000px", opacity: "0" });
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        toast(ok);
      } catch {
        toast(false);
      }
    });
}

function easyApplyToast(message, ok) {
  document.getElementById("easyapply-toast")?.remove();
  const div = document.createElement("div");
  div.id = "easyapply-toast";
  div.textContent = message;
  Object.assign(div.style, {
    position: "fixed", bottom: "24px", right: "20px",
    background: "#111827", color: "#f8fafc",
    padding: "9px 14px", borderRadius: "9px",
    fontSize: "13px", fontFamily: "system-ui, -apple-system, sans-serif",
    fontWeight: "500", lineHeight: "1.4",
    zIndex: "2147483647", maxWidth: "280px",
    border: `1.5px solid ${ok ? "#22c55e" : "#ef4444"}`,
    transition: "opacity 0.35s ease, transform 0.35s ease",
    pointerEvents: "none",
  });
  document.documentElement.appendChild(div);
  setTimeout(() => {
    div.style.opacity = "0";
    div.style.transform = "translateY(6px)";
    setTimeout(() => div.remove(), 350);
  }, 1800);
}