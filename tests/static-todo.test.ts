import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const scripts = ["lib.js", "todo.js"].map((name) => readFileSync(new URL("../docs/" + name, import.meta.url), "utf8"));

function device() {
  const values = new Map<string, string>();
  const scope = vm.createContext({
    window: {},
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
    crypto,
  });
  scripts.forEach((script) => vm.runInContext(script, scope));
  const Todo = scope.window.ReviewNotesTodo;
  return {
    Todo,
    add: (title: string, categoryId: string, more = {}) =>
      Todo.saveTask({ title, categoryId, workDate: "2026-12-30", ...more }).id as string,
    titles: (categoryId: string, done = false): string[] => Array.from(
      Todo.read().tasks.filter((task: any) => !task.deleted && task.categoryId === categoryId && task.done === done)
        .sort(Todo.compareTaskOrder), (task: any) => task.title),
  };
}

test("a task moves to another category at the chosen position and keeps its other fields", () => {
  const { Todo, add, titles } = device();
  const moving = add("옮길 일", "work", { deadline: "2027-01-03" });
  const first = add("첫째", "life");
  add("둘째", "life");
  const before = Todo.read().tasks.find((task: any) => task.id === moving);

  assert.equal(Todo.moveTask(moving, "life", first, true), true);
  assert.deepEqual(titles("work"), []);
  assert.deepEqual(titles("life"), ["첫째", "옮길 일", "둘째"]);
  const after = Todo.read().tasks.find((task: any) => task.id === moving);
  assert.equal(after.deadline, "2027-01-03");
  assert.equal(after.workDate, before.workDate);
  assert.equal(after.createdAt, before.createdAt);
  assert.ok(after.updatedAt > before.updatedAt);
  assert.equal(Todo.read().sync.pending, true);
});

test("without a position a task goes last, and completed tasks stay completed", () => {
  const { Todo, add, titles } = device();
  const early = add("먼저 만든 일", "work");
  const done = add("끝낸 일", "work", { done: true });
  add("하나", "life");
  Todo.moveTask(early, "life");
  Todo.moveTask(done, "life");
  assert.deepEqual(titles("life"), ["하나", "먼저 만든 일"]);
  assert.deepEqual(titles("life", true), ["끝낸 일"]);
});

test("moving to the same, a missing category, or a deleted task changes nothing", () => {
  const { Todo, add } = device();
  const task = add("일", "work");
  const saved = JSON.stringify(Todo.read());
  assert.equal(Todo.moveTask(task, "work"), false);
  assert.throws(() => Todo.moveTask(task, "nope"), /카테고리/);
  assert.equal(JSON.stringify(Todo.read()), saved);
  Todo.deleteTask(task);
  assert.throws(() => Todo.moveTask(task, "life"), /찾지 못했어요/);
});

test("a moved task wins over the older copy on another device", () => {
  const pc = device();
  const phone = device();
  const task = pc.add("일", "work");
  phone.Todo.write(pc.Todo.read());
  pc.Todo.moveTask(task, "life");
  for (const merged of [
    pc.Todo.merge(phone.Todo.read(), pc.Todo.read()),
    pc.Todo.merge(pc.Todo.read(), phone.Todo.read()),
  ]) {
    assert.equal(merged.tasks.length, 1);
    assert.equal(merged.tasks[0].categoryId, "life");
    assert.equal(merged.tasks[0].order.rank, 0);
  }
});
