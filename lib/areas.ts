import type { Catalog, Item, Task } from "./model";

export function areaTasks(catalog: Catalog, source: string) {
  return catalog.allTasks.filter((t) => t.area === source && !t.trashed);
}

// A batch is committed in one IndexedDB transaction. Keep tasks already in the
// bin independent, even if a clock is frozen or has moved backwards.
function batchTime(catalog: Catalog, source: string, now: number) {
  const used = new Set(catalog.allTasks.filter((t) => t.area === source).map((t) => t.trashed));
  let at = Math.max(1, now);
  while (used.has(at)) at++;
  return at;
}

export function moveAreaTasks(
  catalog: Catalog,
  source: string,
  destination: string | null,
  selected: ReadonlySet<string>,
  merge = false,
  now = Date.now(),
): Item[] {
  const area = catalog.areaMap.get(source);
  if (
    !area ||
    source === destination ||
    (destination !== null && !catalog.areas.some((a) => a.id === destination))
  )
    return [];
  const tasks = areaTasks(catalog, source);
  const moving = tasks.filter((t) => selected.has(t.id));
  if (!moving.length || moving.length !== selected.size || (merge && moving.length !== tasks.length))
    return [];
  const items: Item[] = moving.map((t) => ({ ...t, area: destination }));
  if (merge) {
    // A merge also combines historical focus totals, without changing duration.
    const logs = catalog.logs.filter((l) => l.area === source);
    items.push(...logs.map((l) => ({ ...l, area: destination })));
    items.push({ ...area, trashed: batchTime(catalog, source, now) });
  }
  return items;
}

export function removeArea(catalog: Catalog, source: string, withTasks: boolean, now = Date.now()): Item[] {
  const area = catalog.areaMap.get(source);
  if (!area) return [];
  const trashed = batchTime(catalog, source, now);
  return [
    { ...area, trashed },
    ...areaTasks(catalog, source).map((t) => (withTasks ? { ...t, trashed } : { ...t, area: null })),
  ];
}

export function trashContents(catalog: Catalog) {
  const groups = catalog.deletedAreas.map((area) => ({ area, tasks: [] as Task[] }));
  const byArea = new Map(groups.map((g) => [g.area.id, g]));
  const individual: Task[] = [];
  for (const t of catalog.allTasks) {
    if (!t.trashed) continue;
    const group = t.area && byArea.get(t.area);
    if (group && group.area.trashed === t.trashed) group.tasks.push(t);
    else individual.push(t);
  }
  individual.sort((a, b) => b.trashed! - a.trashed!);
  return { groups, individual };
}

type Group = ReturnType<typeof trashContents>["groups"][number];

export function restoreArea(catalog: Catalog, { area, tasks }: Group): Item[] {
  const names = new Set(catalog.allAreas.map((a) => a.name));
  let name = area.name;
  for (let i = 1; names.has(name); i++) {
    const suffix = i === 1 ? "（恢复）" : "（恢复" + i + "）";
    let prefix = area.name.slice(0, 24 - suffix.length);
    if (/[\uD800-\uDBFF]$/.test(prefix)) prefix = prefix.slice(0, -1);
    name = prefix + suffix;
  }
  return [{ ...area, name, archived: false, trashed: null }, ...tasks.map((t) => ({ ...t, trashed: null }))];
}

export function purgeArea({ area, tasks }: Group): Item[] {
  return [area, ...tasks].map(({ id }) => ({ kind: "gone", id }));
}
