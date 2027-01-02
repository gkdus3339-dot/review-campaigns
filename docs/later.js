/* Later: things to do or try someday, with small steps, links and photos. Photo files are kept by diary.js. */
(function () {
  "use strict";

  const storageKey = "review-notes.later.v1";
  const MAX_TEXT = 200;
  const MAX_NOTE = 1000;
  const MAX_LINKS = 3;
  const MAX_PHOTOS = 3;
  const MAX_STEPS = 10;
  const MAX_STEP = 60;
  const MINUTES = [5, 10, 20, 30];
  const validId = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);
  const validLink = (value) => typeof value === "string" && value.length <= 2000 && /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(value);

  // minutes is 0 until someone says how long the step takes.
  const validStep = (step) => step && typeof step.text === "string" && step.text.length > 0 && step.text.length <= MAX_STEP
    && (step.minutes === 0 || MINUTES.includes(step.minutes)) && typeof step.done === "boolean";

  function normalize(data) {
    const items = Array.isArray(data?.items) ? data.items.filter((row) =>
      row && validId(row.id) && Number.isSafeInteger(row.updatedAt) && (
        row.deleted === true || (typeof row.text === "string" && row.text.length <= MAX_TEXT
          && typeof row.note === "string" && row.note.length <= MAX_NOTE
          && Array.isArray(row.links) && row.links.length <= MAX_LINKS && row.links.every(validLink)
          && Array.isArray(row.photos) && row.photos.length <= MAX_PHOTOS && row.photos.every(validId)
          && (row.steps === undefined || (Array.isArray(row.steps) && row.steps.length <= MAX_STEPS && row.steps.every(validStep)))
          && typeof row.done === "boolean" && Number.isSafeInteger(row.createdAt))
      )
    ) : [];
    return { items };
  }

  function read() {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { items: [] };
    const saved = JSON.parse(raw);
    return { ...normalize(saved), sync: saved.sync };
  }

  function write(data) {
    localStorage.setItem(storageKey, JSON.stringify(data));
  }

  function merge(local, remote) {
    const records = new Map();
    for (const row of local.items.concat(remote.items)) {
      const other = records.get(row.id);
      if (!other || row.updatedAt > other.updatedAt
        || (row.updatedAt === other.updatedAt && JSON.stringify(row) > JSON.stringify(other))) records.set(row.id, row);
    }
    return { items: [...records.values()].sort((a, b) => a.id.localeCompare(b.id)) };
  }

  const snapshot = ({ items }) => ({ items });

  // Newest first, so what was just written down is at the top.
  function list() {
    return read().items.filter((item) => !item.deleted)
      .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  }

  function replace(data, item) {
    write({ ...merge({ items: data.items.filter((row) => row.id !== item.id) }, { items: [item] }), sync: { ...data.sync, pending: true } });
  }

  const nextTime = (previous) => Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);

  function cleanLink(value) {
    const link = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    if (!validLink(link)) throw new Error("링크 주소를 확인해 주세요.");
    return link;
  }

  function saveItem(fields, itemId) {
    const data = read();
    const previous = itemId ? data.items.find((item) => item.id === itemId && !item.deleted) : null;
    if (itemId && !previous) throw new Error("적어 둔 일을 찾지 못했어요.");
    const links = [...new Set(fields.links.map((link) => link.trim()).filter(Boolean).map(cleanLink))];
    // An address pasted into the title becomes a link you can tap.
    const text = String(fields.text ?? "").replace(/https?:\/\/[^\s<>"']+/gi, (url) => {
      if (!validLink(url) || (!links.includes(url) && links.length >= MAX_LINKS)) return url;
      if (!links.includes(url)) links.push(url);
      return "";
    }).replace(/\s+/g, " ").trim();
    const note = String(fields.note ?? "").trim();
    const photos = [...new Set(fields.photos)];
    const steps = (fields.steps ?? previous?.steps ?? []).map((step) => ({
      text: String(step.text ?? "").replace(/\s+/g, " ").trim(),
      minutes: MINUTES.includes(Number(step.minutes)) ? Number(step.minutes) : 0,
      done: step.done === true,
    })).filter((step) => step.text);
    if (steps.length > MAX_STEPS) throw new Error(`걸음은 ${MAX_STEPS}개까지 넣을 수 있어요.`);
    if (steps.some((step) => step.text.length > MAX_STEP)) throw new Error(`걸음 하나는 ${MAX_STEP}자까지 쓸 수 있어요.`);
    if (text.length > MAX_TEXT) throw new Error(`할 일은 ${MAX_TEXT}자까지 쓸 수 있어요.`);
    if (note.length > MAX_NOTE) throw new Error(`메모는 ${MAX_NOTE.toLocaleString("ko-KR")}자까지 쓸 수 있어요.`);
    if (links.length > MAX_LINKS) throw new Error(`링크는 ${MAX_LINKS}개까지 넣을 수 있어요.`);
    if (photos.length > MAX_PHOTOS) throw new Error(`사진은 ${MAX_PHOTOS}장까지 넣을 수 있어요.`);
    if (!text && !note && !links.length && !photos.length) throw new Error("할 일, 링크, 사진 중 하나는 넣어 주세요.");
    const item = {
      id: previous?.id ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join(""),
      text, note, links, photos,
      ...(steps.length ? { steps } : {}),
      done: previous?.done ?? false,
      createdAt: previous?.createdAt ?? Date.now(),
      updatedAt: nextTime(previous),
    };
    replace(data, item);
    return { item, removedPhotos: (previous?.photos ?? []).filter((id) => !photos.includes(id)) };
  }

  function addStep(itemId, text, minutes = 0) {
    const item = list().find((row) => row.id === itemId);
    if (!item) throw new Error("적어 둔 일을 찾지 못했어요.");
    return saveItem({ ...item, steps: [...(item.steps ?? []), { text, minutes, done: false }] }, itemId).item;
  }

  function toggleItem(itemId) {
    const data = read();
    const item = data.items.find((row) => row.id === itemId && !row.deleted);
    if (!item) return null;
    const next = { ...item, done: !item.done, updatedAt: nextTime(item) };
    replace(data, next);
    return next;
  }

  function toggleStep(itemId, index) {
    const data = read();
    const item = data.items.find((row) => row.id === itemId && !row.deleted);
    if (!item?.steps?.[index]) return null;
    const steps = item.steps.map((step, at) => at === index ? { ...step, done: !step.done } : step);
    const next = { ...item, steps, updatedAt: nextTime(item) };
    replace(data, next);
    return next;
  }

  // The step to do now: the first one that is not done yet, or -1.
  const nextStep = (item) => (item.steps ?? []).findIndex((step) => !step.done);

  // What can be started today, shortest step first. Steps without a time come last.
  function queue(items) {
    const minutes = (item) => item.steps[nextStep(item)].minutes || Infinity;
    return items.filter((item) => !item.done && nextStep(item) >= 0).sort((a, b) =>
      (minutes(a) === minutes(b) ? 0 : minutes(a) - minutes(b)) || b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  }

  function deleteItem(itemId) {
    const data = read();
    const item = data.items.find((row) => row.id === itemId && !row.deleted);
    if (!item) return [];
    replace(data, { id: item.id, deleted: true, updatedAt: nextTime(item) });
    return item.photos;
  }

  const linkName = (link) => link.replace(/^https?:\/\/(www\.)?/i, "").split(/[/?#]/)[0];
  const title = (item) => item.text || item.note.split("\n")[0] || (item.links[0] ? linkName(item.links[0]) : "사진");

  window.ReviewNotesLater = {
    storageKey, MAX_TEXT, MAX_NOTE, MAX_LINKS, MAX_PHOTOS, MAX_STEPS, MAX_STEP, MINUTES,
    read, write, normalize, merge, snapshot, list, saveItem, addStep, toggleItem, toggleStep, nextStep, queue, deleteItem, linkName, title,
  };
})();
