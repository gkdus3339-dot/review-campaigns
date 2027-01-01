import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const scripts = ["lib.js", "todo.js", "diary.js", "sync.js"].map((name) =>
  readFileSync(new URL("../docs/" + name, import.meta.url), "utf8"));

function server() {
  const rows = new Map<string, { revision: number; snapshot: string }>();
  let writes = 0;
  return {
    rows,
    writes: () => writes,
    fetch: async (_url: string, options: RequestInit) => {
      const { p_key: key, p_revision: revision, p_snapshot: snapshot } = JSON.parse(String(options.body));
      assert.match(key, /^[0-9a-f]{64}$/);
      assert.ok(snapshot === null || (snapshot.length >= 40 && snapshot.length <= 6000000));
      const current = rows.get(key);
      if (snapshot && (current?.revision ?? 0) === revision) {
        writes += 1;
        rows.set(key, { revision: revision + 1, snapshot });
        return Response.json({ revision: revision + 1, saved: true });
      }
      return Response.json(!current ? null : !snapshot && revision === current.revision ? { revision } : current);
    },
  };
}

// IndexedDB and canvas need a browser, so the photo files are kept in a Map here.
function device(cloud: ReturnType<typeof server>) {
  const values = new Map<string, string>();
  const scope = vm.createContext({
    window: { ReviewNotesSyncConfig: { url: "https://example.invalid", key: "public-test-key" } },
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
    fetch: cloud.fetch, crypto, btoa, atob, TextEncoder, TextDecoder, AbortController, setTimeout, clearTimeout, DOMException,
  });
  scripts.forEach((script) => vm.runInContext(script, scope));
  const { RN, ReviewNotesSync: sync, ReviewNotesDiary: Diary } = scope.window;
  RN.todayISO = () => "2027-01-10";
  const files = new Map<string, Uint8Array>();
  const meta = new Map<string, any>();
  Object.assign(Diary.photos, {
    meta: async () => [...meta.values()],
    file: async (id: string) => files.has(id) ? { full: files.get(id) } : undefined,
    store: async (id: string, full: ArrayBuffer, sentTo: string) => { files.set(id, new Uint8Array(full)); meta.set(id, { id, sentTo }); },
    markSent: async (id: string, sentTo: string) => { meta.set(id, { ...meta.get(id), sentTo }); },
    forget: async (id: string) => { files.delete(id); meta.delete(id); },
  });
  return {
    Diary, sync, files, meta,
    code: (): string => RN.loadLocal().sync.code,
    take: (id: string, bytes: number[]) => { files.set(id, Uint8Array.from(bytes)); meta.set(id, { id, sentTo: "" }); },
    drop: (id: string) => { files.delete(id); meta.set(id, { id, removed: true }); },
    list: (): any[] => JSON.parse(JSON.stringify(Diary.list())),
  };
}

const entry = (date: string, more = {}) => ({ date, text: "", moods: [], photos: [], special: false, ...more });

test("an entry keeps its text, two moods, three photos, and special mark within the limits", () => {
  const { Diary, list } = device(server());
  const text = "가".repeat(3000);
  Diary.saveEntry(entry("2027-01-01", { text, moods: ["happy", "tired"], photos: ["a", "b", "c"], special: true }));
  const [saved] = list();
  assert.equal(saved.text.length, 3000);
  assert.deepEqual([saved.moods, saved.photos, saved.special], [["happy", "tired"], ["a", "b", "c"], true]);

  const before = JSON.stringify(Diary.read());
  for (const [fields, message] of [
    [{ text: text + "나" }, /3,000자/],
    [{ moods: ["happy", "tired", "sad"] }, /2개/],
    [{ photos: ["a", "b", "c", "d"] }, /3장/],
    [{}, /하나는/],
  ] as const) assert.throws(() => Diary.saveEntry(entry("2027-01-02", fields)), message);
  assert.throws(() => Diary.saveEntry(entry("2027-01-11", { text: "내일" })), /오늘까지/);
  assert.throws(() => Diary.saveEntry(entry("2027-01-01", { text: "또" })), /이미 있어요/);
  assert.equal(JSON.stringify(Diary.read()), before);
});

test("changing the date moves the same entry and never overwrites another day", () => {
  const { Diary, list } = device(server());
  const { entry: first } = Diary.saveEntry(entry("2027-01-01", { text: "첫날", photos: ["a", "b"] }));
  Diary.saveEntry(entry("2027-01-03", { text: "셋째 날" }));
  const moved = Diary.saveEntry({ ...first, date: "2027-01-02", photos: ["b"] }, first.id);
  assert.deepEqual(Array.from(moved.removedPhotos), ["a"]);
  assert.deepEqual(list().map((item) => [item.date, item.text]), [["2027-01-02", "첫날"], ["2027-01-03", "셋째 날"]]);
  assert.throws(() => Diary.saveEntry({ ...first, date: "2027-01-03" }, first.id), /이미 있어요/);
});

test("entries and photos reach another device, each photo is uploaded once, and nothing is readable on the server", async () => {
  const cloud = server();
  const phone = device(cloud);
  await phone.sync.connect("");
  phone.take("photo1", [255, 216, 1, 2, 3, 4, 5]);
  phone.take("unsaved", [9, 9, 9]);
  phone.Diary.saveEntry(entry("2027-01-01", { text: "바다에 갔다", photos: ["photo1"] }));
  await phone.sync.syncDiary();
  const writes = cloud.writes();
  await phone.sync.syncDiary();
  assert.equal(cloud.writes(), writes);
  assert.equal(phone.meta.get("unsaved").sentTo, "");
  assert.ok([...cloud.rows.values()].every(({ snapshot }) => !Buffer.from(snapshot, "base64url").toString("utf8").includes("바다")));

  const mac = device(cloud);
  await mac.sync.connect(phone.code());
  assert.equal(await mac.sync.syncDiary(), true);
  assert.equal(mac.list()[0].text, "바다에 갔다");
  assert.equal(await mac.sync.fetchPhoto("photo1"), true);
  assert.deepEqual([...mac.files.get("photo1")!], [255, 216, 1, 2, 3, 4, 5]);
  await mac.sync.syncDiary();
  assert.equal(cloud.writes(), writes);
});

test("two devices writing the same day offline keep both entries", async () => {
  const cloud = server();
  const phone = device(cloud);
  await phone.sync.connect("");
  const mac = device(cloud);
  await mac.sync.connect(phone.code());
  phone.Diary.saveEntry(entry("2027-01-05", { text: "휴대폰" }));
  mac.Diary.saveEntry(entry("2027-01-05", { text: "맥" }));
  await phone.sync.syncDiary();
  await mac.sync.syncDiary();
  await phone.sync.syncDiary();
  assert.deepEqual(phone.list().map((item) => item.text).sort(), ["맥", "휴대폰"]);
  assert.deepEqual(phone.list(), mac.list());
});

test("deleting an entry erases its uploaded photo and the deletion reaches the other device", async () => {
  const cloud = server();
  const phone = device(cloud);
  await phone.sync.connect("");
  phone.take("photo1", Array(5000).fill(7));
  const { entry: saved } = phone.Diary.saveEntry(entry("2027-01-01", { photos: ["photo1"] }));
  await phone.sync.syncDiary();
  const mac = device(cloud);
  await mac.sync.connect(phone.code());
  await mac.sync.syncDiary();

  assert.ok([...cloud.rows.values()].some(({ snapshot }) => snapshot.length > 5000));
  for (const id of phone.Diary.deleteEntry(saved.id)) phone.drop(id);
  await phone.sync.syncDiary();
  assert.ok([...cloud.rows.values()].every(({ snapshot }) => snapshot.length < 5000));
  assert.equal(phone.meta.size, 0);
  await mac.sync.syncDiary();
  assert.deepEqual(mac.list(), []);
  assert.equal(await mac.sync.fetchPhoto("photo1"), false);
});

test("a long diary from another app is kept whole, while new entries keep their limits", () => {
  const { Diary, list } = device(server());
  const photos = Array.from({ length: 15 }, (_, index) => `p${index}`);
  const row = { id: "cd-1", date: "2022-01-01", text: "가".repeat(36000), moods: [], photos, special: false, createdAt: 1, updatedAt: 1 };
  assert.equal(Diary.normalize({ entries: [row] }).entries.length, 1);
  Diary.write({ entries: [row] });

  Diary.saveEntry(entry("2022-01-01", { text: "나".repeat(36000), photos: photos.slice(1) }), "cd-1");
  assert.equal(list()[0].text.length, 36000);
  assert.throws(() => Diary.saveEntry(entry("2022-01-01", { text: "나".repeat(36001) }), "cd-1"), /36,000자/);
  assert.throws(() => Diary.saveEntry(entry("2022-01-02", { text: "가".repeat(3001) })), /3,000자/);
  assert.throws(() => Diary.saveEntry(entry("2022-01-02", { photos: ["a", "b", "c", "d"] })), /3장/);
});

test("a device that read the diary with an older version reads everything again", async () => {
  const cloud = server();
  const mac = device(cloud);
  await mac.sync.connect("");
  mac.Diary.write({ entries: [{ id: "cd-1", date: "2022-01-01", text: "가".repeat(3000), moods: [], photos: [], special: false, createdAt: 1, updatedAt: 1 }], sync: { pending: true } });
  await mac.sync.syncDiary();

  const phone = device(cloud);
  await phone.sync.connect(mac.code());
  await phone.sync.syncDiary();
  // The older version dropped the long entry but remembered the same revision, without the format mark.
  const { sync } = phone.Diary.read();
  phone.Diary.write({ entries: [], sync: { ...sync, key: sync.key.split("/")[0] } });
  await phone.sync.syncDiary();
  assert.equal(phone.list()[0].text.length, 3000);
});

test("many photos are all uploaded once", async () => {
  const cloud = server();
  const mac = device(cloud);
  await mac.sync.connect("");
  const ids = Array.from({ length: 60 }, (_, index) => `many${index}`);
  ids.forEach((id, index) => mac.take(id, [255, 216, index, 1, 2, 3]));
  mac.Diary.write({ entries: [{ id: "cd-1", date: "2022-01-01", text: "", moods: [], photos: ids.slice(0, 40), special: false, createdAt: 1, updatedAt: 1 },
    { id: "cd-2", date: "2022-01-02", text: "", moods: [], photos: ids.slice(40), special: false, createdAt: 1, updatedAt: 1 }], sync: { pending: true } });
  await mac.sync.syncDiary();
  assert.equal(mac.sync.photosLeft(), 0);
  assert.ok([...mac.meta.values()].every((row) => row.sentTo));
  const writes = cloud.writes();
  await mac.sync.syncDiary();
  assert.equal(cloud.writes(), writes);
});
