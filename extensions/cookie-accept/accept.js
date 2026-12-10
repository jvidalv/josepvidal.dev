(() => {
  // Vendor-specific controls work independently of the banner's language.
  const vendorControls = [
    "#onetrust-banner-sdk #onetrust-accept-btn-handler",
    "#CybotCookiebotDialog #CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll",
    "#didomi-notice #didomi-notice-agree-button",
    ".cmplz-cookiebanner .cmplz-btn.cmplz-accept",
    ".osano-cm-dialog .osano-cm-dialog__button--accept-all",
  ].join(", ");
  const banner = [
    "#onetrust-banner-sdk",
    "#CybotCookiebotDialog",
    "#didomi-notice",
    ".cmplz-cookiebanner",
    ".osano-cm-dialog",
    "#cookie-banner",
    ".cookie-banner",
    "#cookie-consent",
    ".cookie-consent",
    "#cookie-notice",
    ".cookie-notice",
    "[role=dialog]",
    "[role=alertdialog]",
    "dialog[open]",
  ].join(", ");
  const cookieWords = /\b(cookies?|galetes|galletas)\b/i;
  const acceptAll =
    /^(?:accept all(?: cookies)?|allow all(?: cookies)?|aceptar (?:todo|todas(?: las (?:cookies|galletas))?)|accept(?:a|ar) (?:tot|totes(?: les (?:cookies|galetes))?))$/i;
  const clicked = new WeakSet();
  const candidates = new Set();
  let timer;

  function accept(container) {
    if (!container.isConnected) return;
    for (const control of container.querySelectorAll(
      "button, [role=button], input[type=button], input[type=submit], a[id]",
    )) {
      if (
        clicked.has(control) ||
        control.closest("[inert], [hidden], [aria-hidden=true], [aria-disabled=true]") ||
        control.matches(":disabled")
      )
        continue;
      if (!control.matches(vendorControls)) {
        const label = (control.getAttribute("aria-label") || control.value || control.textContent)
          .trim()
          .replace(/\s+/g, " ");
        if (!acceptAll.test(label) || !cookieWords.test(container.innerText)) continue;
        // Generic matches must be plain buttons, never links or form submissions.
        if (control.closest("a, form") || control.form || control.matches("input[type=submit]"))
          continue;
        // Mixed-purpose dialogs can also mention cookies. Require a cookie-specific
        // heading, accessible name, button label or banner identifier.
        const heading = container.querySelector("h1,h2,h3,[role=heading]")?.textContent || "";
        const context = [
          container.id,
          container.className,
          container.getAttribute("aria-label"),
          heading,
          label,
        ].join(" ");
        if (!cookieWords.test(context.replace(/[-_]/g, " "))) continue;
      }
      if (
        !control.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
        !control.getBoundingClientRect().width
      )
        continue;
      clicked.add(control);
      control.click();
      return;
    }
  }

  function flush() {
    timer = undefined;
    const containers = new Set();
    for (const root of candidates) {
      if (!root.isConnected) continue;
      const parent = root.closest(banner);
      if (parent) containers.add(parent);
      for (const nested of root.querySelectorAll(banner)) containers.add(nested);
    }
    candidates.clear();
    containers.forEach(accept);
  }

  function queue(element) {
    if (!element) return;
    candidates.add(element);
    timer ??= setTimeout(flush, 150);
  }

  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") queue(record.target);
      else {
        for (const node of record.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) queue(node);
          else if (node.nodeType === Node.TEXT_NODE) queue(node.parentElement?.closest(banner));
        }
      }
    }
  }).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      "id",
      "class",
      "style",
      "role",
      "aria-label",
      "open",
      "hidden",
      "aria-hidden",
      "disabled",
      "aria-disabled",
      "inert",
    ],
  });
  queue(document.documentElement);
})();
