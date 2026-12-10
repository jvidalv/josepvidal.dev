export const uploadPage = "https://imgur.com/upload";
export const receipt = chrome.runtime.getURL("result.html");
const cacheName = "pending-pastes-v1";

export async function pendingImages() {
  return caches.open(cacheName);
}

export function imageKey(token) {
  return "https://imgur.com/.paster-local-cache/" + token;
}
