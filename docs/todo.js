/* Personal tasks and their local persistence. */
(function () {
  "use strict";

  const RN = window.RN;
  const storageKey = "review-notes.todos.v1";
  const colors = ["#ab5107", "#7842be", "#bd3761", "#087da5", "#28715b"];
  const defaults = [
    { id: "catch", name: "Catch", color: "#ff9500" },
    { id: "design", name: "시안 제출", color: "#b85cf3" },
    { id: "work", name: "기타 업무", color: "#ff2396" },
    { id: "life", name: "일상", color: "#15a9e7" },
  ];
  const validId = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);
  const empty = () => ({ tasks: [], categories: [] });

  function normalize(data) {
    const tasks = Array.isArray(data?.tasks) ? data.tasks.filter((row) =>
      row && validId(row.id) && Number.isSafeInteger(row.updatedAt) && (
        row.deleted === true || (validId(row.categoryId) && typeof row.title === "string"
          && row.title.length > 0 && row.title.length <= 200 && RN.isValidISO(row.workDate)
          && (!row.deadline || RN.isValidISO(row.deadline)) && typeof row.done === "boolean"
          && Number.isSafeInteger(row.createdAt))
      )
    ) : [];
    const categories = Array.isArray(data?.categories) ? data.categories.filter((row) =>
      row && validId(row.id) && typeof row.name === "string" && row.name.length > 0 && row.name.length <= 30
      && colors.includes(row.color) && Number.isSafeInteger(row.updatedAt)
    ) : [];
    return { tasks, categories };
  }

  function read() {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return empty();
    const saved = JSON.parse(raw);
    return { ...normalize(saved), sync: saved.sync };
  }

  function write(data) {
    localStorage.setItem(storageKey, JSON.stringify(data));
  }

  function id() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function patch(records, row) {
    return records.filter((other) => other.id !== row.id).concat(row).sort((a, b) => a.id.localeCompare(b.id));
  }

  function categories(data) {
    return defaults.concat(data.categories.slice().sort((a, b) => a.updatedAt - b.updatedAt));
  }

  function sameTaskGroup(a, b) {
    return a && b && !a.deleted && !b.deleted && a.workDate === b.workDate
      && a.categoryId === b.categoryId && a.done === b.done;
  }

  function taskOrder(task) {
    const order = task.order;
    return Number.isSafeInteger(order?.rank) && order.rank >= 0 && Number.isSafeInteger(order.updatedAt) ? order : undefined;
  }

  function compareTaskOrder(a, b) {
    const aRank = taskOrder(a)?.rank ?? Number.MAX_SAFE_INTEGER;
    const bRank = taskOrder(b)?.rank ?? Number.MAX_SAFE_INTEGER;
    return aRank - bRank || a.createdAt - b.createdAt || a.id.localeCompare(b.id);
  }

  function addCategory(name) {
    const data = read();
    const value = String(name ?? "").trim();
    if (!value || value.length > 30) throw new Error("카테고리 이름을 1~30자로 입력해 주세요.");
    if (categories(data).some((category) => category.name.toLowerCase() === value.toLowerCase())) {
      throw new Error("이미 있는 카테고리예요.");
    }
    const category = { id: id(), name: value, color: colors[(data.categories.length + 4) % colors.length], updatedAt: Date.now() };
    write({ ...data, categories: patch(data.categories, category), sync: { ...data.sync, pending: true } });
    return category;
  }

  function saveTask(fields, taskId) {
    const data = read();
    const previous = taskId ? data.tasks.find((task) => task.id === taskId && !task.deleted) : null;
    if (taskId && !previous) throw new Error("이 할 일을 찾지 못했어요.");
    const current = { ...previous, ...fields };
    const title = String(current.title ?? "").trim();
    if (!title || title.length > 200) throw new Error("할 일을 1~200자로 입력해 주세요.");
    if (!RN.isValidISO(current.workDate) || (current.deadline && !RN.isValidISO(current.deadline))) {
      throw new Error("날짜를 확인해 주세요.");
    }
    if (!categories(data).some((category) => category.id === current.categoryId)) throw new Error("카테고리를 선택해 주세요.");
    const task = {
      id: previous?.id ?? id(),
      title,
      categoryId: current.categoryId,
      workDate: current.workDate,
      deadline: current.deadline || null,
      done: current.done === true,
      createdAt: previous?.createdAt ?? Date.now(),
      updatedAt: Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1),
    };
    if (sameTaskGroup(previous, task) && taskOrder(previous)) task.order = previous.order;
    write({ ...data, tasks: patch(data.tasks, task), sync: { ...data.sync, pending: true } });
    return task;
  }

  function reorderTask(sourceId, targetId, after) {
    const data = read();
    const source = data.tasks.find((task) => task.id === sourceId);
    const target = data.tasks.find((task) => task.id === targetId);
    if (sourceId === targetId || !sameTaskGroup(source, target)) return false;

    const group = data.tasks.filter((task) => sameTaskGroup(task, source)).sort(compareTaskOrder);
    const from = group.indexOf(source);
    group.splice(from, 1);
    const to = group.indexOf(target) + Number(after);
    if (from === to) return false;
    group.splice(to, 0, source);

    writeOrder(data, group);
    return true;
  }

  function writeOrder(data, group) {
    const updatedAt = group.reduce((latest, task) => Math.max(latest, (taskOrder(task)?.updatedAt ?? 0) + 1), Date.now());
    const ordered = new Map(group.map((task, rank) => [task.id, { ...task, order: { rank, updatedAt } }]));
    const tasks = data.tasks.map((task) => ordered.get(task.id) ?? task);
    write({ ...data, tasks, sync: { ...data.sync, pending: true } });
  }

  // Without a target in the new category, the task goes to the end of its list.
  function moveTask(sourceId, categoryId, targetId, after) {
    const data = read();
    const source = data.tasks.find((task) => task.id === sourceId && !task.deleted);
    if (!source) throw new Error("이 할 일을 찾지 못했어요.");
    if (!categories(data).some((category) => category.id === categoryId)) throw new Error("카테고리를 선택해 주세요.");
    if (source.categoryId === categoryId) return false;

    const moved = { ...source, categoryId, updatedAt: Math.max(Date.now(), source.updatedAt + 1) };
    const group = data.tasks.filter((task) => sameTaskGroup(task, moved)).sort(compareTaskOrder);
    const target = group.findIndex((task) => task.id === targetId);
    group.splice(target < 0 ? group.length : target + Number(after), 0, moved);
    writeOrder(data, group);
    return true;
  }

  function deleteTask(taskId) {
    const data = read();
    const task = data.tasks.find((row) => row.id === taskId && !row.deleted);
    if (!task) return;
    const deleted = { id: task.id, deleted: true, updatedAt: Math.max(Date.now(), task.updatedAt + 1) };
    write({ ...data, tasks: patch(data.tasks, deleted), sync: { ...data.sync, pending: true } });
  }

  function mergeRecords(local, remote, mergeOrder = false) {
    const records = new Map();
    for (const row of local.concat(remote)) {
      const existing = records.get(row.id);
      if (!existing) {
        records.set(row.id, row);
        continue;
      }
      const rowWins = row.updatedAt > existing.updatedAt
        || (row.updatedAt === existing.updatedAt && JSON.stringify(row) > JSON.stringify(existing));
      const winner = rowWins ? row : existing;
      const other = rowWins ? existing : row;
      const order = mergeOrder && sameTaskGroup(winner, other) ? taskOrder(other) : undefined;
      const winningOrder = mergeOrder ? taskOrder(winner) : undefined;
      const useOtherOrder = order && (!winningOrder || order.updatedAt > winningOrder.updatedAt
        || (order.updatedAt === winningOrder.updatedAt && order.rank > winningOrder.rank));
      records.set(row.id, useOtherOrder ? { ...winner, order } : winner);
    }
    return [...records.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  function merge(local, remote) {
    return {
      tasks: mergeRecords(local.tasks, remote.tasks, true),
      categories: mergeRecords(local.categories, remote.categories),
    };
  }

  const snapshot = ({ tasks, categories }) => ({ tasks, categories });

  window.ReviewNotesTodo = { storageKey, read, write, normalize, merge, snapshot, categories, addCategory, saveTask, deleteTask, compareTaskOrder, reorderTask, moveTask };
})();
