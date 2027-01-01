import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const scripts = ["lib.js", "todo.js", "diary.js", "later.js", "sync.js"].map((name) =>
  readFileSync(new URL("../docs/" + name, import.meta.url), "utf8"));

// The same rules as the real store: one row per key, and a write needs the current revision.
function server() {
  const rows = new Map<string, { revision: number; snapshot: string }>();
  return {
    rows,
    fetch: async (_url: string, options: RequestInit) => {
      const { p_key: key, p_revision: revision, p_snapshot: snapshot } = JSON.parse(String(options.body));
      const current = rows.get(key);
      if (snapshot && (current?.revision ?? 0) === revision) {
        rows.set(key, { revision: revision + 1, snapshot });
        return Response.json({ revision: revision + 1, saved: true });
      }
      return Response.json(!current ? null : !snapshot && revision === current.revision ? { revision } : current);
    },
  };
}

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
  const { RN, ReviewNotesSync: sync, ReviewNotesDiary: Diary, ReviewNotesLater: Later } = scope.window;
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
    Diary, Later, sync, files, meta,
    code: (): string => RN.loadLocal().sync.code,
    list: (): any[] => JSON.parse(JSON.stringify(Later.list())),
  };
}

const item = (more = {}) => ({ text: "", note: "", links: [], photos: [], ...more });

test("links are tidied, an address in the title becomes a link, and limits are kept", () => {
  const { Later, list } = device(server());
  Later.saveItem(item({ text: "도자기 수업 https://example.com/class 알아보기", links: [" example.org/a ", ""] }));
  const [saved] = list();
  assert.equal(saved.text, "도자기 수업 알아보기");
  assert.deepEqual(saved.links, ["https://example.org/a", "https://example.com/class"]);
  assert.equal(Later.linkName("https://www.example.com/a?b"), "example.com");

  Later.saveItem(item({ links: ["https://example.net"] }));
  assert.ok(list().some((row) => Later.title(row) === "example.net"));

  const before = JSON.stringify(Later.read());
  for (const [fields, message] of [
    [{}, /하나는/],
    [{ text: "가".repeat(201) }, /200자/],
    [{ text: "가", links: ["javascript:alert(1)"] }, /주소/],
    [{ text: "가", links: ["a.com", "b.com", "c.com", "d.com"] }, /3개/],
    [{ text: "가", photos: ["a", "b", "c", "d"] }, /3장/],
  ] as const) assert.throws(() => Later.saveItem(item(fields)), message);
  assert.equal(JSON.stringify(Later.read()), before);
  assert.equal(Later.normalize({ items: [{ ...saved, links: ["javascript:alert(1)"] }] }).items.length, 0);
});

test("finishing and editing an item keep its place, and both reach another device", async () => {
  const cloud = server();
  const phone = device(cloud);
  await phone.sync.connect("");
  const { item: saved } = phone.Later.saveItem(item({ text: "필름 카메라 배우기", note: "비밀 메모" }));
  await phone.sync.syncLater();
  assert.ok([...cloud.rows.values()].every(({ snapshot }) => !Buffer.from(snapshot, "base64url").toString("utf8").includes("카메라")));

  const mac = device(cloud);
  await mac.sync.connect(phone.code());
  assert.equal(await mac.sync.syncLater(), true);
  mac.Later.toggleItem(saved.id);
  await mac.sync.syncLater();
  await phone.sync.syncLater();
  assert.equal(phone.list()[0].done, true);
  const { item: edited } = phone.Later.saveItem(item({ text: "필름 카메라 사기" }), saved.id);
  assert.deepEqual([edited.done, edited.createdAt], [true, saved.createdAt]);
  for (const id of phone.Later.deleteItem(saved.id)) assert.fail(id);
  await phone.sync.syncLater();
  await mac.sync.syncLater();
  assert.deepEqual(mac.list(), []);
});

test("photos in the list are uploaded with the diary's photos and are never treated as unused", async () => {
  const cloud = server();
  const phone = device(cloud);
  await phone.sync.connect("");
  phone.files.set("photo1", Uint8Array.from([255, 216, 1, 2, 3, 4, 5]));
  phone.meta.set("photo1", { id: "photo1", sentTo: "" });
  const { item: saved } = phone.Later.saveItem(item({ photos: ["photo1"] }));
  assert.ok(phone.Diary.photos.saved().has("photo1"));
  await phone.sync.syncDiary();
  assert.notEqual(phone.meta.get("photo1").sentTo, "");

  const mac = device(cloud);
  await mac.sync.connect(phone.code());
  assert.equal(await mac.sync.fetchPhoto("photo1"), true);
  assert.deepEqual([...mac.files.get("photo1")!], [255, 216, 1, 2, 3, 4, 5]);

  assert.deepEqual(Array.from(phone.Later.deleteItem(saved.id)), ["photo1"]);
  assert.ok(!phone.Diary.photos.saved().has("photo1"));
});
