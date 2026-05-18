// popup.js

const FIELDS = ["github", "linkedin", "website"];

// ─── Tabs ─────────────────────────────────────────────────────────────────────

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(`panel-${tab.dataset.tab}`).classList.add("active");
    if (tab.dataset.tab === "history") renderHistory();
  });
});

// ─── Restore values on open ───────────────────────────────────────────────────

chrome.storage.sync.get(FIELDS, (syncData) => {
  chrome.storage.local.get(FIELDS.map((f) => `${f}Temp`), (localData) => {
    for (const field of FIELDS) {
      const savedVal = syncData[field];
      const tempVal = localData[`${field}Temp`];
      document.getElementById(field).value = savedVal || tempVal || "";
    }
  });
});

// ─── Auto-save temp while typing ─────────────────────────────────────────────

for (const field of FIELDS) {
  document.getElementById(field).addEventListener("input", (e) => {
    chrome.storage.local.set({ [`${field}Temp`]: e.target.value.trim() });
  });
}

// ─── Save button ──────────────────────────────────────────────────────────────

document.getElementById("saveBtn").addEventListener("click", () => {
  const values = {};
  const missing = [];
  const invalid = [];

  for (const field of FIELDS) {
    const val = document.getElementById(field).value.trim();
    if (!val) {
      missing.push(field);
      continue;
    }
    if (!isValidUrl(val)) {
      invalid.push(field);
      continue;
    }
    values[field] = val;
  }

  if (missing.length > 0) {
    showToast(`Fill in: ${missing.join(", ")}`, "error");
    return;
  }

  if (invalid.length > 0) {
    showToast(`Invalid URL in: ${invalid.join(", ")}`, "error");
    return;
  }

  chrome.storage.sync.set(values, () => {
    if (chrome.runtime.lastError) {
      showToast("Could not save. Try again.", "error");
      return;
    }
    chrome.storage.local.remove(FIELDS.map((f) => `${f}Temp`));
    showToast("Saved!", "success");
  });
});

function isValidUrl(str) {
  try {
    const u = new URL(str);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

// ─── History ──────────────────────────────────────────────────────────────────

function renderHistory() {
  chrome.storage.local.get("appHistory", (data) => {
    const entries = data.appHistory || [];
    const emptyEl = document.getElementById("historyEmpty");
    const listEl = document.getElementById("historyList");
    const countEl = document.getElementById("historyCount");
    const clearBtn = document.getElementById("clearBtn");

    if (entries.length === 0) {
      emptyEl.style.display = "block";
      listEl.innerHTML = "";
      countEl.textContent = "";
      clearBtn.style.display = "none";
      return;
    }

    emptyEl.style.display = "none";
    clearBtn.style.display = "block";
    countEl.textContent = `${entries.length} application${entries.length > 1 ? "s" : ""}`;
    listEl.innerHTML = "";

    // Most recent first
    [...entries].reverse().forEach((entry) => {
      const div = document.createElement("div");
      div.className = "history-entry";

      const date = new Date(entry.timestamp);
      const dateStr = date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
      const timeStr = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

      const methodLabel = entry.method === "fill-all" ? "Auto-filled" : "Manual";
      const methodClass = entry.method === "fill-all" ? "" : "individual";

      div.innerHTML = `
        <div class="history-entry-top">
          <div class="history-company">${escapeHtml(entry.company)}</div>
          <div class="history-method ${methodClass}">${methodLabel}</div>
        </div>
        <div class="history-title">${escapeHtml(entry.title)}</div>
        <div class="history-meta">${dateStr} &middot; ${timeStr}</div>
      `;

      if (entry.url) {
        div.addEventListener("click", () => chrome.tabs.create({ url: entry.url }));
      }

      listEl.appendChild(div);
    });
  });
}

// ─── Clear history ────────────────────────────────────────────────────────────

document.getElementById("clearBtn").addEventListener("click", () => {
  chrome.storage.local.remove("appHistory", () => {
    renderHistory();
    showToast("History cleared", "success");
  });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(message, type = "success") {
  const existing = document.getElementById("popup-toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.id = "popup-toast";
  toast.textContent = message;
  toast.style.background = type === "success" ? "#16a34a" : "#dc2626";

  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(-50%) translateY(-6px)";
    setTimeout(() => toast.remove(), 300);
  }, 2000);
}