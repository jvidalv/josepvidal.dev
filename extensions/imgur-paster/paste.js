// A late bubble listener lets editors and page-level uploaders handle their own paste.
window.addEventListener("paste", (event) => {
  if (!event.isTrusted || event.defaultPrevented || document.designMode === "on") return;
  const editable = 'input,textarea,[role="textbox"],[role="searchbox"],canvas';
  if (
    event
      .composedPath()
      .some(
        (node) =>
          node instanceof Element &&
          (node.matches(editable) || node.isContentEditable || node.onpaste),
      )
  )
    return;

  const images = Array.from(event.clipboardData?.files ?? []).filter((file) =>
    file.type.startsWith("image/"),
  );
  if (!images.length) return;
  // Uploaders often hide their file picker behind a drop zone or an attachment button.
  const pickers = Array.from(document.querySelectorAll('input[type="file"]:not(:disabled)'));
  if (
    pickers.some(
      (picker) =>
        !picker.accept ||
        /image\/|\.(png|jpe?g|gif|webp|bmp|tiff?|avif|heic|svg)\b|\*\/\*/i.test(picker.accept),
    )
  )
    return;

  // Clipboard files must be captured synchronously, but a later listener can still cancel the event.
  setTimeout(async () => {
    if (event.defaultPrevented) return;
    for (const file of images) {
      if (file.size > 20 * 1024 * 1024) {
        await chrome.runtime.sendMessage({ type: "too-large" });
        continue;
      }
      const reader = new FileReader();
      const data = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      await chrome.runtime.sendMessage({ type: "paste", data });
    }
  }, 0);
});
