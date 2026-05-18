// content.js
// Responsibilities: detect input fields, fill values, paste into focused element, track applications.
// All DOM interaction lives here, never in background.js.

// ─── Field Definitions ────────────────────────────────────────────────────────

const FIELD_DEFS = [
  { key: "github", label: "GitHub", patterns: [/git\s*hub/i] },
  { key: "linkedin", label: "LinkedIn", patterns: [/linked\s*in/i] },
  // "url" and "link" intentionally excluded. Too broad, matches "GitHub URL" labels.
  { key: "website", label: "Portfolio", patterns: [/website|portfolio|personal\s*site|homepage|personal\s*website/i] },
];

// ─── State ────────────────────────────────────────────────────────────────────

const state = { values: {} };

// Tracks which fields have been individually pasted on this page session.
// When all 3 are pasted, an application entry is logged.
const pastedThisPage = new Set();

// Load saved URLs from sync storage. Resolves when state.values is populated.
// Message handlers must await this. Otherwise, on tabs where content.js was
// just injected on demand, messages can fire before storage finishes loading.
function loadValues() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(["github", "linkedin", "website"], (data) => {
      if (chrome.runtime.lastError) {
        console.warn("[EasyApply] storage read failed:", chrome.runtime.lastError.message);
        state.values = {};
      } else {
        state.values = data || {};
      }
      resolve();
    });
  });
}

const ready = loadValues();

// Keep values fresh if user updates them in the popup without reloading the page.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  for (const key of ["github", "linkedin", "website"]) {
    if (changes[key]) state.values[key] = changes[key].newValue;
  }
});

// ─── Fill All ─────────────────────────────────────────────────────────────────

function fillAll() {
  const targets = detectTargets();
  let filled = 0;

  for (const def of FIELD_DEFS) {
    const val = state.values[def.key];
    if (!val) continue;
    for (const el of targets[def.key]) {
      if (setValue(el, val)) filled++;
    }
  }

  if (filled > 0) {
    showToast(`Filled ${filled} field${filled > 1 ? "s" : ""}`, "success");
    logApplication("fill-all");
  } else {
    const hasAnySaved = FIELD_DEFS.some((d) => state.values[d.key]);
    if (!hasAnySaved) {
      showToast("No URLs saved. Open EasyApply to add them.", "error");
    } else {
      showToast("No matching fields found on this page", "error");
    }
  }
}

// ─── Paste Into Focused ───────────────────────────────────────────────────────

function pasteIntoFocused(fieldKey) {
  const def = FIELD_DEFS.find((d) => d.key === fieldKey);
  const label = def?.label || fieldKey;

  const active = document.activeElement;
  const isEditable =
    active &&
    (active.tagName === "INPUT" || active.tagName === "TEXTAREA") &&
    !active.disabled &&
    !active.readOnly;

  if (!isEditable) {
    showToast("Click an input field first", "error");
    return;
  }

  const val = state.values[fieldKey];
  if (!val) {
    showToast(`No ${label} URL saved`, "error");
    return;
  }

  if (setValue(active, val)) {
    showToast(`${label} pasted`, "success");

    // Track this field as pasted on this page
    pastedThisPage.add(fieldKey);

    // If all 3 fields have been individually pasted, log the application
    if (FIELD_DEFS.every((d) => pastedThisPage.has(d.key))) {
      logApplication("individual");
    }
  } else {
    showToast(`${label} already filled`, "info");
  }
}

// ─── Application Tracker ─────────────────────────────────────────────────────

function logApplication(method) {
  const url = window.location.href;
  const title = document.title || "Unknown position";
  const company = parseCompany(url);

  const entry = {
    url,
    title,
    company,
    method,   // "fill-all" or "individual"
    timestamp: Date.now(),
  };

  chrome.storage.local.get("appHistory", (data) => {
    const history = data.appHistory || [];

    // Avoid duplicate entries for the same URL within the last 30 minutes
    const thirtyMin = 30 * 60 * 1000;
    const isDuplicate = history.some(
      (e) => e.url === url && Date.now() - e.timestamp < thirtyMin
    );

    if (isDuplicate) return;

    history.push(entry);

    // Keep last 100 entries
    if (history.length > 100) history.splice(0, history.length - 100);

    chrome.storage.local.set({ appHistory: history });
  });
}

// Extract a readable company name from the URL.
// e.g. "jobs.greenhouse.io" → "Greenhouse"
//      "amazon.jobs"        → "Amazon"
//      "careers.stripe.com" → "Stripe"
function parseCompany(url) {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    // Strip common subdomains and TLDs
    const stripped = hostname
      .replace(/^(www|jobs|careers|apply|talent|hire|boards)\./i, "")
      .replace(/\.(com|io|co|net|org|jobs|ai|dev)(\/.*)?$/, "")
      .split(".")[0];
    // Capitalise first letter
    return stripped.charAt(0).toUpperCase() + stripped.slice(1);
  } catch {
    return "Unknown company";
  }
}

// ─── Set Value ────────────────────────────────────────────────────────────────

// Frameworks like React track input values internally and overwrite naive
// `.value = ...` assignments on the next render. Calling the native setter on
// the prototype bypasses that tracking so React picks the new value up cleanly.
function setValue(el, val) {
  if (!val || el.value === val) return false;
  el.focus();

  const proto = el.tagName === "TEXTAREA"
    ? window.HTMLTextAreaElement.prototype
    : window.HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;

  try {
    if (nativeSetter) {
      nativeSetter.call(el, val);
    } else {
      el.value = val;
    }
  } catch {
    el.value = val;
  }

  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return el.value === val;
}

// ─── Field Detection ──────────────────────────────────────────────────────────

function detectTargets() {
  const inputs = Array.from(
    document.querySelectorAll('input[type="url"], input[type="text"], input:not([type])')
  );
  const targets = { github: [], linkedin: [], website: [] };

  for (const input of inputs) {
    if (input.disabled || input.readOnly) continue;
    if (scoreField(input) <= 1) continue;

    const labelText = getLabelText(input);
    for (const def of FIELD_DEFS) {
      if (def.patterns.some((p) => p.test(labelText))) {
        targets[def.key].push(input);
        break; // one input -> one field only
      }
    }
  }

  return targets;
}

function getLabelText(input) {
  if (input.id) {
    const label = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
    if (label) return label.innerText.trim();
  }
  const ancestorLabel = input.closest("label");
  if (ancestorLabel) return ancestorLabel.innerText.trim();
  return [
    input.getAttribute("aria-label"),
    input.placeholder,
    input.name,
    input.id,
  ]
    .filter(Boolean)
    .join(" ");
}

function scoreField(input) {
  const text = getLabelText(input);
  let score = 0;
  for (const def of FIELD_DEFS) {
    if (def.patterns.some((p) => p.test(text))) score += 2;
    const wrap = input.closest("div, section, td, li") || input.parentElement;
    if (wrap && def.patterns.some((p) => p.test(wrap.innerText || ""))) score += 1;
  }
  if ((input.type || "").toLowerCase() === "url") score += 1;
  return score;
}

// ─── Toast ────────────────────────────────────────────────────────────────────

function showToast(msg, type = "success") {
  document.getElementById("easyapply-toast")?.remove();

  const borderColor = {
    success: "#22c55e",
    error: "#ef4444",
    info: "#94a3b8",
  }[type] || "#94a3b8";

  const div = document.createElement("div");
  div.id = "easyapply-toast";

  Object.assign(div.style, {
    position: "fixed",
    bottom: "24px",
    right: "20px",
    background: "#111827",
    color: "#f8fafc",
    padding: "9px 14px",
    borderRadius: "9px",
    fontSize: "13px",
    fontFamily: "system-ui, -apple-system, sans-serif",
    fontWeight: "500",
    lineHeight: "1.4",
    zIndex: "2147483647",
    opacity: "1",
    border: `1.5px solid ${borderColor}`,
    transition: "opacity 0.35s ease, transform 0.35s ease",
    transform: "translateY(0)",
    pointerEvents: "none",
    maxWidth: "280px",
  });

  div.textContent = msg;
  document.documentElement.appendChild(div);

  setTimeout(() => {
    div.style.opacity = "0";
    div.style.transform = "translateY(6px)";
    setTimeout(() => div.remove(), 350);
  }, 1800);
}

// ─── Message Listener ─────────────────────────────────────────────────────────
// Keyboard shortcuts no longer route through here. They run via
// chrome.scripting.executeScript directly from background.js.

chrome.runtime.onMessage.addListener((msg) => {
  ready.then(() => {
    if (msg.type === "FILL_ALL") fillAll();
    if (msg.type === "PASTE_FIELD") pasteIntoFocused(msg.field);
  });
});

// ─── Init ─────────────────────────────────────────────────────────────────────
// loadValues() is invoked at the top of the file as `const ready = loadValues()`.