# Local Chrome extensions

In Chrome, open `chrome://extensions`, enable **Developer mode**, and use **Load unpacked** to select the individual extension folder. Keep the folder in place while the extension is installed. After pulling code changes, use **Reload** on its extension card.

## Tab Spotlight

In `chrome://extensions/shortcuts`, assign **Open Tab Spotlight** to **⌘T** on macOS. The default shortcut is **⌘⇧K** on Mac or **Ctrl+Shift+K** on other platforms. The shortcut opens a centered search field inside the current webpage. On protected pages such as Chrome settings it opens beside the toolbar. The toolbar button and Chrome’s New Tab button also open that version.

Type to find open tabs, bookmarks, and recently visited pages. Use **↑/↓** to select, **Tab** to accept an inline completion, **Enter** to open, or **Esc** to dismiss. Matching runs locally, using Chrome’s own favicon cache and the past 90 days of history. With no matching suggestions, **Enter** searches Google for your text or opens a typed web address directly.

Right-click a result and choose **Remove from suggestions**, or press **Shift+Delete** (also **Shift+Backspace**). Spotlight remembers the exact URL locally across tabs, bookmarks, and history. **Undo removal** restores the last result while the panel is open.

## Tab Archive

Open the extension popup and enable **Auto-close inactive tabs**. Choose 12 hours, 24 hours, 7 days, or 30 days. The timer starts when enabled. Pin or group a tab to keep it. Selected, split-view, and audible tabs also stay open.

The local archive keeps page titles and URLs for 30 days. Select an entry to reopen its URL. Unsaved form edits and other in-page state can be lost when a tab closes.

## Cookie Accept

Load the `cookie-accept` folder, then open or reload a webpage. Cookie Accept clicks the visible accept-all control on supported OneTrust, Cookiebot, Didomi, Complianz and Osano banners. It also recognizes explicit English, Spanish and Catalan accept-all buttons in cookie banners and dialogs. This includes optional advertising and analytics cookies.

The extension runs locally in HTTP and HTTPS pages and frames. It has no cookie-store, history or network API integration. Use Chrome’s **Extensions → Cookie Accept → Details → Site access** to restrict where it runs.

## Instant Imgur Paster

Load the `imgur-paster` folder, then open or reload a webpage. Paste a copied image on the page background. The extension forwards it to the real Imgur upload form in a background tab and opens a local preview with a **Copy link** button. It uses your current Imgur session and requires no API key. Anyone with the resulting link can view the image.

Editors, text fields, image file pickers, and pages that consume the paste keep their normal behavior. For Chrome’s address bar, internal pages, or embedded frames, click the extension toolbar button and paste on its page. Only images from an actual paste are handled. If Imgur needs attention, the result page lets you inspect the upload and check again without resubmitting.
