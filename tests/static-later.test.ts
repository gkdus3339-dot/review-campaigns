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

test("steps are tidied, ticked one by one, and the shortest next step comes first", async () => {
  const cloud = server();
  const phone = device(cloud);
  await phone.sync.connect("");
  const mac = device(cloud);
  await mac.sync.connect(phone.code());

  const { item: big } = phone.Later.saveItem(item({
    text: "가게 열기",
    steps: [{ text: "  팔 물건  5개 적기 ", minutes: 20, done: false }, { text: " ", minutes: 5 }, { text: "이름 짓기", minutes: 7 }],
  }));
  assert.deepEqual(phone.list()[0].steps, [
    { text: "팔 물건 5개 적기", minutes: 20, done: false }, { text: "이름 짓기", minutes: 0, done: false },
  ]);
  const { item: small } = phone.Later.saveItem(item({ text: "강의", steps: [{ text: "몇 강인지 세기", minutes: 5 }] }));
  const { item: plain } = phone.Later.saveItem(item({ text: "걸음 없는 일" }));
  assert.equal("steps" in plain, false);
  const order = () => Array.from(phone.Later.queue(phone.Later.list()), (row: any) => row.id);
  assert.deepEqual(order(), [small.id, big.id]);

  assert.equal(phone.Later.nextStep(phone.Later.toggleStep(big.id, 0)), 1);
  assert.equal(phone.Later.nextStep(phone.Later.toggleStep(small.id, 0)), -1);
  assert.deepEqual(order(), [big.id]);
  assert.equal(phone.Later.toggleStep(big.id, 9), null);

  // Edits that do not mention steps leave them alone, and ticks reach the other device.
  phone.Later.saveItem(item({ text: "작은 가게 열기" }), big.id);
  await phone.sync.syncLater();
  await mac.sync.syncLater();
  assert.deepEqual(mac.list(), phone.list());
  assert.deepEqual(mac.list().find((row) => row.id === big.id).steps.map((step: any) => step.done), [true, false]);

  phone.Later.saveItem(item({ text: "작은 가게 열기", steps: [] }), big.id);
  assert.equal("steps" in phone.list().find((row) => row.id === big.id), false);

  const before = JSON.stringify(phone.Later.read());
  const steps = (count: number, text = "가") => Array.from({ length: count }, () => ({ text, minutes: 0 }));
  assert.throws(() => phone.Later.saveItem(item({ text: "가", steps: steps(11) })), /10개/);
  assert.throws(() => phone.Later.saveItem(item({ text: "가", steps: steps(1, "가".repeat(61)) })), /60자/);
  assert.equal(JSON.stringify(phone.Later.read()), before);
});

test("a step can be added on its own, without touching the rest of the item", async () => {
  const phone = device(server());
  await phone.sync.connect("");
  const { item: saved } = phone.Later.saveItem(item({ text: "강의", note: "밤에", links: ["https://example.com/a"] }));
  phone.Later.addStep(saved.id, "  몇 강인지  세기 ", 5);
  phone.Later.toggleStep(saved.id, 0);
  const added = phone.Later.addStep(saved.id, "1강 듣기");
  assert.deepEqual(JSON.parse(JSON.stringify(added)), {
    ...JSON.parse(JSON.stringify(saved)), updatedAt: added.updatedAt,
    steps: [{ text: "몇 강인지 세기", minutes: 5, done: true }, { text: "1강 듣기", minutes: 0, done: false }],
  });
  assert.ok(added.updatedAt > saved.updatedAt);
  for (let count = 2; count < 10; count += 1) phone.Later.addStep(saved.id, "가");
  assert.throws(() => phone.Later.addStep(saved.id, "가"), /10개/);
  assert.throws(() => phone.Later.addStep("none", "가"), /찾지 못했어요/);
});
