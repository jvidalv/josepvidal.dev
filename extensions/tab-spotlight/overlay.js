// Runs in Chrome's isolated world only when the user invokes Spotlight.
export function showOverlay(panelUrl) {
  if (globalThis.focusSpotlight?.()) return true;
  const previous = document.activeElement;
  const host = document.createElement("div");
  host.style.setProperty("all", "initial", "important");
  const shadow = host.attachShadow({ mode: "closed" });
  const css = document.createElement("style");
  css.textContent = `
    dialog { position:fixed; inset:min(16dvh,100px) 0 auto; margin:0 auto; padding:0; width:min(760px,92vw);
      height:375px; max-width:none; max-height:78dvh; overflow:hidden;
      border:1px solid #554d56; border-radius:14px; background:#1b191e;
      box-shadow:0 20px 80px #0007; color-scheme:dark; }
    dialog::backdrop { background:rgba(12,10,14,.18); }
    iframe { display:block; width:100%; height:100%; border:0; }
  `;
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "Tab Spotlight");
  const frame = document.createElement("iframe");
  frame.title = "Tab Spotlight";
  frame.src = panelUrl;
  dialog.append(frame);
  shadow.append(css, dialog);
  document.documentElement.append(host);
  const ownOrigin = new URL(panelUrl).origin;
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      close();
      resolve(false);
    }, 1400);
    function close() {
      clearTimeout(timeout);
      window.removeEventListener("message", received);
      window.removeEventListener("pagehide", close);
      if (dialog.open) dialog.close();
      host.remove();
      delete globalThis.focusSpotlight;
      if (previous?.isConnected) previous.focus?.({ preventScroll: true });
    }
    function received(event) {
      if (event.source !== frame.contentWindow || event.origin !== ownOrigin) return;
      if (event.data?.type === "spotlight-size" && Number.isFinite(event.data.height)) {
        dialog.style.height = Math.min(600, Math.max(100, event.data.height)) + "px";
        return;
      }
      if (event.data === "spotlight-dismiss") close();
      if (event.data !== "spotlight-ready" || dialog.open || !host.isConnected) return;
      clearTimeout(timeout);
      dialog.showModal();
      frame.focus();
      frame.contentWindow.postMessage("spotlight-focus", ownOrigin);
      globalThis.focusSpotlight = () => {
        if (!dialog.open || !host.isConnected) {
          close();
          return false;
        }
        frame.focus();
        frame.contentWindow.postMessage("spotlight-focus", ownOrigin);
        return true;
      };
      resolve(true);
    }
    dialog.addEventListener("cancel", close);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close();
    });
    window.addEventListener("message", received);
    window.addEventListener("pagehide", close, { once: true });
  });
}
