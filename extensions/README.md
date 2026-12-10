# Local Chrome extensions

In Chrome, open `chrome://extensions`, enable **Developer mode**, and use **Load unpacked** to select the individual extension folder. Keep the folder in place while the extension is installed. After pulling code changes, use **Reload** on its extension card.

## Tab Spotlight

Press **⌘T** on macOS, use Chrome’s New Tab button, or click the extension in the toolbar. A floating launcher opens over the browser. Type to find open tabs, bookmarks, and recently visited pages. Use **↑/↓** to select, **Tab** to accept an inline completion, **Enter** to open, or **Esc** to dismiss. Selecting a web search uses Chrome’s configured search engine.

Chrome creates a temporary New Tab before showing the floating window. The launcher removes that temporary tab when the window has another tab. The first tab of an empty window stays available. Matching runs locally, using Chrome’s own favicon cache and the past 90 days of history.

## Tab Archive

Open the extension popup and enable **Auto-close inactive tabs**. Choose 12 hours, 24 hours, 7 days, or 30 days. The timer starts when enabled. Pin or group a tab to keep it. Selected, split-view, and audible tabs also stay open.

The local archive keeps page titles and URLs for 30 days. Select an entry to reopen its URL. Unsaved form edits and other in-page state can be lost when a tab closes.
