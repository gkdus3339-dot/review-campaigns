/* Diary entries, mood faces, unsaved drafts, and the photos kept on this device. */
(function () {
  "use strict";

  const RN = window.RN;
  const storageKey = "review-notes.diary.v1";
  const draftKey = "review-notes.diary-drafts.v1";
  const MAX_TEXT = 3000;
  const MAX_PHOTOS = 3;
  const MAX_MOODS = 2;
  // Diaries brought in from another app can be longer than what is written here.
  const MAX_STORED_TEXT = 50000;
  const MAX_STORED_PHOTOS = 40;
  const validId = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);

  const eye = (x, y = 23) => `<ellipse cx="${x}" cy="${y}" rx="2.5" ry="3.7" fill="#2b2b2d"/>`;
  const line = (d, width = 2.4) => `<path d="${d}" fill="none" stroke="#2b2b2d" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const cheeks = (color) => `<ellipse cx="11.5" cy="29.5" rx="3.4" ry="2.1" fill="${color}"/><ellipse cx="36.5" cy="29.5" rx="3.4" ry="2.1" fill="${color}"/>`;
  const moods = [
    { id: "happy", name: "기뻐요", color: "#ffd75e", face: cheeks("#ffb347") + line("M13 24q3.2-4.6 6.4 0M28.6 24q3.2-4.6 6.4 0") + '<path d="M17.5 29h13q-.8 7-6.5 7t-6.5-7z" fill="#2b2b2d"/><path d="M20.6 34.6q3.4-2.6 6.8 0-1.3 1.4-3.4 1.4t-3.4-1.4z" fill="#ff6f8b"/>' },
    { id: "flutter", name: "설레요", color: "#ffb3cb", face: cheeks("#ff7fa6") + eye(16.5) + eye(31.5) + line("M19.5 30q4.5 4.6 9 0") + '<path d="M38.5 15.8c-5.6-3.7-6.6-6.3-5.3-8.6 1.3-2.2 4.2-1.9 5.3.5 1.1-2.4 4-2.7 5.3-.5 1.3 2.3.3 4.9-5.3 8.6z" fill="#f5307d"/>' },
    { id: "proud", name: "뿌듯해요", color: "#ffc08a", face: cheeks("#ff9157") + eye(16.5) + line("M28.3 23.5q3.2-3.8 6.4 0") + line("M18.5 29.5q6 6.5 11.5-.8") + '<path d="M39 4l1.7 4.3L45 10l-4.3 1.7L39 16l-1.7-4.3L33 10l4.3-1.7z" fill="#ff8a1f"/>' },
    { id: "calm", name: "평온해요", color: "#b5e6cb", face: cheeks("#86cfa8") + line("M13 22.5q3.2 3.8 6.4 0M28.6 22.5q3.2 3.8 6.4 0") + line("M20 31q4 3 8 0") },
    { id: "soso", name: "그냥 그래요", color: "#dfe1e6", face: eye(16.5) + eye(31.5) + line("M19 32h10") },
    { id: "tired", name: "피곤해요", color: "#c3cbf2", face: '<path d="M12.8 23.5h7.4q-.3 4.3-3.7 4.3t-3.7-4.3zM27.8 23.5h7.4q-.3 4.3-3.7 4.3t-3.7-4.3z" fill="#2b2b2d"/>' + line("M12 22.5h9M27 22.5h9") + line("M20.5 34q3.5-2.4 7 0") + line("M36 6h6l-6 6.5h6", 2.2) },
    { id: "sick", name: "아파요", color: "#d9e8a4", face: cheeks("#f3a08c") + line("M13.8 20.8l5.4 4.8M19.2 20.8l-5.4 4.8M28.8 20.8l5.4 4.8M34.2 20.8l-5.4 4.8") + line("M17.5 33q2.2-2.6 4.3 0t4.3 0 4.4 0") },
    { id: "sad", name: "슬퍼요", color: "#a9d3f7", face: eye(16.5, 24) + eye(31.5, 24) + line("M12.5 17.8l5.5-2M35.5 17.8l-5.5-2", 2) + line("M19.5 34q4.5-4.6 9 0") + '<path d="M35 28.5c2.3 3.1 3 4.3 3 5.7a3 3 0 0 1-6 0c0-1.4.7-2.6 3-5.7z" fill="#3b93e8"/>' },
    { id: "anxious", name: "불안해요", color: "#f2e2b8", face: eye(16.5, 24) + eye(31.5, 24) + line("M12.8 17q2.5-2.3 5.2-.8M35.2 17q-2.5-2.3-5.2-.8", 2) + line("M17.5 33q2.2-3 4.3-.5t4.3 0 4.4-.5") + '<path d="M40 6.5c2.3 3.1 3 4.3 3 5.7a3 3 0 0 1-6 0c0-1.4.7-2.6 3-5.7z" fill="#58aef0"/>' },
    { id: "angry", name: "화나요", color: "#ff9d8f", face: cheeks("#f5665a") + eye(16.5, 24.5) + eye(31.5, 24.5) + line("M12.3 17l7 3M35.7 17l-7 3") + line("M19.5 34q4.5-4.2 9 0") },
  ];
  const moodById = new Map(moods.map((mood) => [mood.id, mood]));

  function moodFace(id, size) {
    const mood = moodById.get(id);
    return mood ? `<svg class="mood-face" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="25" r="21" fill="${mood.color}"/>${mood.face}</svg>` : "";
  }

  function newId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  /* Entries */

  function normalize(data) {
    const entries = Array.isArray(data?.entries) ? data.entries.filter((row) =>
      row && validId(row.id) && Number.isSafeInteger(row.updatedAt) && (
        row.deleted === true || (RN.isValidISO(row.date) && typeof row.text === "string" && row.text.length <= MAX_STORED_TEXT
          && Array.isArray(row.moods) && row.moods.length <= MAX_MOODS && row.moods.every(validId)
          && Array.isArray(row.photos) && row.photos.length <= MAX_STORED_PHOTOS && row.photos.every(validId)
          && typeof row.special === "boolean" && Number.isSafeInteger(row.createdAt))
      )
    ) : [];
    return { entries };
  }

  function read() {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { entries: [] };
    const saved = JSON.parse(raw);
    return { ...normalize(saved), sync: saved.sync };
  }

  function write(data) {
    localStorage.setItem(storageKey, JSON.stringify(data));
  }

  function merge(local, remote) {
    const records = new Map();
    for (const row of local.entries.concat(remote.entries)) {
      const other = records.get(row.id);
      if (!other || row.updatedAt > other.updatedAt
        || (row.updatedAt === other.updatedAt && JSON.stringify(row) > JSON.stringify(other))) records.set(row.id, row);
    }
    return { entries: [...records.values()].sort((a, b) => a.id.localeCompare(b.id)) };
  }

  const snapshot = ({ entries }) => ({ entries });

  function list() {
    return read().entries.filter((entry) => !entry.deleted)
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  function replace(data, entry) {
    write({ ...merge({ entries: data.entries.filter((row) => row.id !== entry.id) }, { entries: [entry] }), sync: { ...data.sync, pending: true } });
  }

  // A longer entry keeps its own length when it is edited.
  const limits = (entry) => ({
    text: Math.max(MAX_TEXT, entry?.text.length ?? 0),
    photos: Math.max(MAX_PHOTOS, entry?.photos.length ?? 0),
  });

  function saveEntry(fields, entryId) {
    const data = read();
    const previous = entryId ? data.entries.find((entry) => entry.id === entryId && !entry.deleted) : null;
    if (entryId && !previous) throw new Error("이 일기를 찾지 못했어요.");
    const text = String(fields.text ?? "").trim();
    const selected = [...new Set(fields.moods)];
    const pictures = [...new Set(fields.photos)];
    if (!RN.isValidISO(fields.date)) throw new Error("날짜를 확인해 주세요.");
    if (fields.date > RN.todayISO()) throw new Error("일기는 오늘까지의 날짜로 쓸 수 있어요.");
    const limit = limits(previous);
    if (text.length > limit.text) throw new Error(`일기는 ${limit.text.toLocaleString("ko-KR")}자까지 쓸 수 있어요.`);
    if (selected.length > MAX_MOODS) throw new Error(`감정은 ${MAX_MOODS}개까지 고를 수 있어요.`);
    if (pictures.length > limit.photos) throw new Error(`사진은 ${limit.photos}장까지 넣을 수 있어요.`);
    if (!text && !selected.length && !pictures.length) throw new Error("글, 감정, 사진 중 하나는 넣어 주세요.");
    if (data.entries.some((entry) => !entry.deleted && entry.date === fields.date && entry.id !== entryId)) {
      throw new Error("그날 일기가 이미 있어요.");
    }
    const entry = {
      id: previous?.id ?? newId(),
      date: fields.date,
      text,
      moods: selected,
      photos: pictures,
      special: fields.special === true,
      createdAt: previous?.createdAt ?? Date.now(),
      updatedAt: Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1),
    };
    replace(data, entry);
    return { entry, removedPhotos: (previous?.photos ?? []).filter((id) => !pictures.includes(id)) };
  }

  function deleteEntry(entryId) {
    const data = read();
    const entry = data.entries.find((row) => row.id === entryId && !row.deleted);
    if (!entry) return [];
    replace(data, { id: entry.id, deleted: true, updatedAt: Math.max(Date.now(), entry.updatedAt + 1) });
    return entry.photos;
  }

  /* Drafts stay on this device until the entry is saved. */

  function readDrafts() {
    try {
      return JSON.parse(localStorage.getItem(draftKey)) ?? {};
    } catch {
      return {};
    }
  }

  function writeDraft(key, draft) {
    const drafts = readDrafts();
    if (draft) drafts[key] = draft;
    else delete drafts[key];
    localStorage.setItem(draftKey, JSON.stringify(drafts));
  }

  /* Photos: the files live in IndexedDB; "meta" stays small so sync can scan it often. */

  let database;
  function open() {
    database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("review-notes-diary", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("files", { keyPath: "id" });
        request.result.createObjectStore("meta", { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      database = undefined;
      throw error;
    });
    return database;
  }

  async function transact(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["files", "meta"], mode);
      const request = work(transaction.objectStore("files"), transaction.objectStore("meta"));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  }

  function loadImage(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const image = new Image();
      image.onload = () => resolve({ image, close: () => URL.revokeObjectURL(url) });
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("이 사진은 열 수 없어요. JPG나 PNG로 다시 골라 주세요."));
      };
      image.src = url;
    });
  }

  async function draw(image, box, quality) {
    const canvas = document.createElement("canvas");
    canvas.width = box.width;
    canvas.height = box.height;
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "#fff";
    context.fillRect(0, 0, box.width, box.height);
    context.drawImage(image, box.x, box.y, box.w, box.h);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("사진을 줄이지 못했어요. 다른 사진으로 시도해 주세요.");
    return blob.arrayBuffer();
  }

  function fit(image, limit) {
    const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    return { width, height, x: 0, y: 0, w: width, h: height };
  }

  function thumbnail(image) {
    const size = 240;
    const scale = size / Math.min(image.naturalWidth, image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    return draw(image, { width: size, height: size, x: (size - w) / 2, y: (size - h) / 2, w, h }, 0.78);
  }

  // Redrawing also drops the location and camera details stored in the original file.
  async function addPhoto(file) {
    const { image, close } = await loadImage(file);
    try {
      const full = await draw(image, fit(image, 1280), 0.76);
      const thumb = await thumbnail(image);
      const id = newId();
      await transact("readwrite", (files, meta) => {
        files.put({ id, full, thumb });
        meta.put({ id, addedAt: Date.now(), sentTo: "" });
      });
      void navigator.storage?.persist?.().catch(() => {});
      return id;
    } finally {
      close();
    }
  }

  async function storePhoto(id, full, sentTo) {
    const { image, close } = await loadImage(new Blob([full], { type: "image/jpeg" }));
    try {
      const thumb = await thumbnail(image);
      await transact("readwrite", (files, meta) => {
        files.put({ id, full, thumb });
        meta.put({ id, addedAt: Date.now(), sentTo });
      });
    } finally {
      close();
    }
  }

  const photoFile = (id) => transact("readonly", (files) => files.get(id));
  const photoMeta = () => transact("readonly", (files, meta) => meta.getAll());

  function markSent(id, sentTo) {
    return transact("readwrite", (files, meta) => {
      const request = meta.get(id);
      request.onsuccess = () => {
        if (request.result && !request.result.removed) meta.put({ ...request.result, sentTo });
      };
    });
  }

  function forgetPhoto(id) {
    return transact("readwrite", (files, meta) => {
      files.delete(id);
      meta.delete(id);
    });
  }

  // The Later list keeps its photos here too. Its storage is read directly so that they
  // are never cleaned away when later.js could not be loaded.
  function savedPhotos() {
    const later = JSON.parse(localStorage.getItem("review-notes.later.v1") ?? "{}").items ?? [];
    return new Set(list().concat(later.filter((item) => !item.deleted)).flatMap((item) => item.photos ?? []));
  }

  function referencedPhotos() {
    return new Set([...savedPhotos(), ...Object.values(readDrafts()).flatMap((item) => item.photos ?? [])]);
  }

  // The file goes now; the marker stays until sync has erased the uploaded copy.
  async function removePhotos(ids) {
    const used = referencedPhotos();
    const gone = ids.filter((id) => !used.has(id));
    if (!gone.length) return;
    await transact("readwrite", (files, meta) => {
      for (const id of gone) {
        files.delete(id);
        meta.put({ id, addedAt: Date.now(), removed: true });
      }
    });
  }

  async function cleanPhotos() {
    const dayAgo = Date.now() - 86400000;
    const stale = (await photoMeta()).filter((row) => !row.removed && row.addedAt < dayAgo);
    const used = referencedPhotos();
    for (const { id } of stale) {
      if (!used.has(id)) await forgetPhoto(id);
    }
  }

  window.ReviewNotesDiary = {
    // Raise this when older versions of the app would drop entries: each device then reads everything once more.
    format: 2,
    storageKey, draftKey, MAX_TEXT, MAX_PHOTOS, MAX_MOODS, limits, moods, moodById, moodFace,
    read, write, normalize, merge, snapshot, list, saveEntry, deleteEntry, readDrafts, writeDraft,
    photos: {
      add: addPhoto, store: storePhoto, file: photoFile, meta: photoMeta, markSent, forget: forgetPhoto,
      remove: removePhotos, clean: cleanPhotos, saved: savedPhotos,
    },
  };
})();
