const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("imgur-paster-history", 1);
  request.onupgradeneeded = () => {
    const uploads = request.result.createObjectStore("uploads", { keyPath: "token" });
    uploads.createIndex("created", "created");
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function saveUpload(record) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("uploads", "readwrite");
    tx.objectStore("uploads").put(record);
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
}

export async function readHistory() {
  const db = await database;
  const records = await new Promise((resolve, reject) => {
    const request = db.transaction("uploads").objectStore("uploads").index("created").getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return records.reverse();
}

export async function thumbnail(blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, 120 / bitmap.width, 100 / bitmap.height);
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
    );
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: "image/webp", quality: 0.8 });
  } finally {
    bitmap.close();
  }
}
