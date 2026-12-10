const open = () => chrome.runtime.sendMessage("launch").catch(() => false);
document.querySelector("#open").addEventListener("click", open);
if (document.visibilityState === "visible") open();
else
  document.addEventListener("visibilitychange", function onVisible() {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", onVisible);
    open();
  });
