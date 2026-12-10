// These functions execute in the isolated world of our own Imgur tab.
export function inspectUpload() {
  if (location.origin !== "https://imgur.com") return {};
  const picker = document.querySelector('input#file-input[type="file"]');
  const media = document.querySelectorAll(
    '.PostContent img, .PostContent video, .PostContent source, .imageContainer img, [class*="PostImage"] img, [class*="ImageContainer"] img, [class*="Upload"] img, [class*="PostContent"] img',
  );
  for (const item of media) {
    const src = item.currentSrc || item.src;
    if (
      src &&
      /^https:\/\/i\.imgur\.com\/[a-z\d]+\.(?:png|jpe?g|gif|webp|apng|bmp|tiff?)(?:\?.*)?$/i.test(
        src,
      )
    ) {
      return { link: src.split("?")[0] };
    }
  }
  return { ready: location.pathname === "/upload" && !!picker };
}

export function submitImage(data) {
  const picker = document.querySelector('input#file-input[type="file"]');
  if (location.origin !== "https://imgur.com" || location.pathname !== "/upload" || !picker)
    return false;
  const [header, encoded] = data.split(",");
  const type = header.slice(5, -7);
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const file = new File([bytes], "paste." + type.split("/")[1].replace("jpeg", "jpg"), { type });
  const transfer = new DataTransfer();
  transfer.items.add(file);
  picker.files = transfer.files;
  picker.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}
