# EasyApply, Job URL Autofiller

A Chrome extension that saves your GitHub, LinkedIn, and Portfolio URLs once, then autofills or quick-pastes them into any job application form.

## Features

- **Save once, reuse everywhere**: store GitHub, LinkedIn, and Portfolio URLs in the popup.
- **Fill whole page**: right-click anywhere on a job form → *EasyApply* → *Fill whole page*. The content script detects matching fields via label, placeholder, name, `aria-label`, and surrounding text.
- **Paste into a single field**: right-click an input → *EasyApply* → choose a link.
- **Keyboard shortcuts**:
  - `Alt+Shift+G` pastes GitHub into the focused field
  - `Alt+Shift+L` pastes LinkedIn
  - `Alt+Shift+K` pastes Portfolio
- **Application history**: when you fill a page (via *Fill whole page* or by pasting all three fields individually), the extension logs the company, page title, URL, and timestamp. View it under the *History* tab in the popup. Deduped within 30 minutes per URL; capped at 100 entries.

## Installation (unpacked)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. Pin the extension and open the popup to save your URLs.

## Project structure

| File | Role |
|------|------|
| [manifest.json](manifest.json) | Manifest V3 config: permissions, commands, content script, service worker. |
| [popup.html](popup.html) | Popup UI: *My Links* form and *History* tab. |
| [popup.js](popup.js) | Popup logic: loads/saves URLs to `chrome.storage.sync`, renders history. |
| [background.js](background.js) | Service worker: registers context menus, routes menu/shortcut events to the content script. No DOM access. |
| [content.js](content.js) | Runs on every page. Detects input fields, fills values, tracks applications. All DOM work lives here. |
| [icons/](icons/) | 16/48/128 px extension icons. |

## How field detection works

[content.js:7-12](content.js#L7-L12) defines three fields with regex patterns. For each unfilled `input` of type `url`, `text`, or untyped, [content.js:212-222](content.js#L212-L222) scores it by matching the label text (from `<label for>`, ancestor `<label>`, `aria-label`, `placeholder`, `name`, or `id`) plus the surrounding container text. Inputs scoring >1 are mapped to the first field whose pattern matches. The patterns deliberately exclude bare `url`/`link` to avoid false positives on labels like "GitHub URL".

## Storage

- `chrome.storage.sync` holds the three saved URLs (syncs across signed-in Chrome).
- `chrome.storage.local` holds application history (local only).

## Permissions

`storage`, `activeTab`, `scripting`, `contextMenus`, `clipboardWrite`, `tabs`, and `<all_urls>` host access (needed because job portals live on many domains).
