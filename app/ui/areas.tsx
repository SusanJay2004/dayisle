"use client";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FolderInput,
  Inbox,
  Pencil,
  Plus,
  RotateCcw,
  Star,
  Trash2,
} from "lucide-react";
import { areaSchema, colors, icons, uid, type Area } from "../../lib/model";
import { purgeArea, restoreArea, trashContents } from "../../lib/areas";
import { AreaActions } from "./area-actions";
import { monthDay, shDay } from "../../lib/dates";
import {
  areaIcons,
  AreaIcon,
  colorNames,
  Empty,
  IconButton,
  iconNames,
  MenuRow,
  Sheet,
  useApp,
} from "./common";

export function EditArea({ area, created }: { area?: Area; created?: (area: Area) => void }) {
  const { areas, allAreas, allTasks, areaMap, save, pop, open, go, selected } = useApp();
  const [a, edit] = useState<Area>(
    () =>
      area || {
        kind: "area",
        id: uid("a"),
        name: "",
        icon: icons[areas.length % icons.length],
        color: colors[areas.length % colors.length],
        rank: Math.max(-1, ...allAreas.map((x) => x.rank)) + 1,
        archived: false,
      },
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"move" | "remove" | null>(null);
  const current = area && areaMap.get(area.id);
  const count = allTasks.filter((t) => t.area === a.id && !t.trashed).length;
  async function commit() {
    if (busy || (area && !current)) return;
    const parsed = areaSchema.safeParse(a);
    if (!parsed.success) {
      setError("领域名称需要 1 到 24 个字");
      return;
    }
    if (parsed.data.name === "其他" && area?.name !== "其他") {
      setError("「其他」已用于未分类的任务，请换个名字。");
      return;
    }
    if (allAreas.some((x) => x.name === parsed.data.name && x.id !== a.id)) {
      setError("已经有同名领域，请换一个名字或恢复已归档的领域。");
      return;
    }
    setBusy(true);
    if (
      await save(
        [parsed.data],
        area ? "领域已更新" : "已新增「" + a.name.trim() + "」",
        area ? [area] : undefined,
      )
    ) {
      if (!area) created?.(parsed.data);
      pop();
    } else setError("未能保存，请重试。");
    setBusy(false);
  }
  function archive() {
    const area = current;
    if (!area) return;
    open({
      kind: "confirm",
      title: area.archived ? "恢复这个领域？" : "归档「" + area.name + "」？",
      body: area.archived
        ? "任务会重新显示在清单中。"
        : "归档后，这个领域和 " + count + " 项任务会从清单中隐藏，随时可以在领域管理中恢复。",
      action: area.archived ? "恢复" : "归档",
      confirm: async () => {
        if (
          await save([{ ...area, archived: !area.archived }], area.archived ? "已恢复领域" : "领域已归档", [
            area,
          ])
        ) {
          pop();
          if (selected?.id === area.id) go("today");
        }
      },
    });
  }
  if (area && !current)
    return (
      <Sheet title="编辑领域">
        <p role="alert">该领域已被删除，请关闭后重试。</p>
      </Sheet>
    );
  if (area && mode) return <AreaActions source={area.id} mode={mode} back={() => setMode(null)} />;
  const dirty = area && (a.name !== area.name || a.icon !== area.icon || a.color !== area.color);
  return (
    <Sheet
      title={area ? "编辑领域" : "新增领域"}
      className="area-editor"
      footer={
        <>
          <button type="submit" form="area-form" className="btn primary" disabled={!a.name.trim() || busy}>
            <Check size={18} />
            {area ? "保存" : "新增领域"}
          </button>
        </>
      }
    >
      <form
        id="area-form"
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void commit();
        }}
      >
        <section>
          <label htmlFor="area-name" className="field-label">
            领域名称
          </label>
          <div className="row area-name-field">
            <AreaIcon area={a} size={24} />
            <input
              id="area-name"
              data-auto={!area ? "true" : undefined}
              aria-label="领域名称"
              className="text-field"
              placeholder="例如：健康运动"
              value={a.name}
              maxLength={24}
              onChange={(e) => {
                edit({ ...a, name: e.target.value });
                setError("");
              }}
            />
          </div>
          {error && (
            <p role="alert" className="danger area-safety">
              {error}
            </p>
          )}
        </section>
        {current && (
          <section>
            <div className="area-tools">
              <button type="button" onClick={archive} disabled={busy || dirty}>
                {current.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
                {current.archived ? "恢复" : "归档"}
              </button>
              <button type="button" onClick={() => setMode("move")} disabled={!count || busy || dirty}>
                <FolderInput size={18} />
                移动任务
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => setMode("remove")}
                disabled={busy || dirty}
              >
                <Trash2 size={18} />
                删除领域
              </button>
            </div>
            {dirty && <p className="hint area-safety">请先保存修改，再管理任务。</p>}
          </section>
        )}
        <section>
          <div className="field-label">颜色</div>
          <div className="color-picker">
            {colors.map((c) => (
              <button
                key={c}
                type="button"
                data-color={c}
                aria-pressed={c === a.color}
                aria-label={colorNames[c]}
                onClick={() => edit({ ...a, color: c })}
              >
                <span>{c === a.color && <Check size={16} strokeWidth={3} />}</span>
              </button>
            ))}
          </div>
        </section>
        <section>
          <div className="field-label">图标</div>
          <div className="icon-picker">
            {icons.map((icon) => {
              const Icon = areaIcons[icon];
              return (
                <button
                  key={icon}
                  type="button"
                  data-color={a.color}
                  aria-pressed={icon === a.icon}
                  aria-label={iconNames[icon]}
                  onClick={() => edit({ ...a, icon })}
                >
                  <Icon size={21} />
                </button>
              );
            })}
          </div>
        </section>
      </form>
    </Sheet>
  );
}
export function Areas() {
  const { areas, allAreas, allTasks, open, save } = useApp();
  async function reorder(index: number, delta: number) {
    const next = areas.slice();
    const a = next.splice(index, 1)[0];
    next.splice(index + delta, 0, a);
    await save(next.map((v, rank) => ({ ...v, rank })));
  }
  const archived = allAreas.filter((a) => a.archived);
  const counts = new Map<string, number>();
  for (const task of allTasks)
    if (!task.trashed && task.area) counts.set(task.area, (counts.get(task.area) || 0) + 1);
  function editLabel(a: Area) {
    return (
      <>
        <AreaIcon area={a} />
        <span className="grow">
          <span>{a.name}</span>
          <small>{counts.get(a.id) || 0} 项任务</small>
        </span>
        <span className="area-edit-label">
          <Pencil size={14} />
          编辑
        </span>
      </>
    );
  }
  return (
    <Sheet
      title="管理领域"
      className="area-manager"
      footer={
        <button type="button" className="btn primary" onClick={() => open({ kind: "area" })}>
          <Plus size={18} />
          新增领域
        </button>
      }
    >
      <div className="menu-list">
        {areas.map((a, i) => (
          <div key={a.id} className="reorder-row">
            <button
              type="button"
              className="row grow"
              aria-label={"编辑 " + a.name}
              onClick={() => open({ kind: "area", area: a })}
            >
              {editLabel(a)}
            </button>
            <IconButton
              icon={ChevronUp}
              label={"上移 " + a.name}
              disabled={i === 0}
              onClick={() => reorder(i, -1)}
            />
            <IconButton
              icon={ChevronDown}
              label={"下移 " + a.name}
              disabled={i === areas.length - 1}
              onClick={() => reorder(i, 1)}
            />
          </div>
        ))}
        {!areas.length && <p className="hint">可以新建领域，或直接使用「其他」。</p>}
      </div>
      {archived.length > 0 && (
        <>
          <div className="subheading">已归档</div>
          <div className="menu-list">
            {archived.map((a) => (
              <button
                key={a.id}
                type="button"
                className="menu-row"
                aria-label={"编辑 " + a.name}
                onClick={() => open({ kind: "area", area: a })}
              >
                {editLabel(a)}
              </button>
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}
export function MenuPanel() {
  const { areas, open, go, tasks } = useApp();
  return (
    <Sheet
      title="我的清单"
      footer={
        <button className="btn soft" type="button" onClick={() => open({ kind: "areas" })}>
          管理领域
        </button>
      }
    >
      <div className="menu-list">
        <MenuRow
          icon={Inbox}
          label="收集箱"
          desc={tasks.filter((t) => !t.done && !t.plan).length + " 项待整理"}
          onClick={() => go("inbox")}
        />
        <MenuRow icon={Star} label="重要任务" onClick={() => go("stars")} />
      </div>
      <div className="row between subheading">
        我的领域
        <IconButton icon={Plus} label="新增领域" onClick={() => open({ kind: "area" })} />
      </div>
      <div className="menu-list">
        {areas.map((a) => (
          <button key={a.id} className="menu-row" onClick={() => go("area", a.id)}>
            <AreaIcon area={a} />
            <span className="grow">{a.name}</span>
            <small>{tasks.filter((t) => !t.done && t.area === a.id).length}</small>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
      <MenuRow icon={Trash2} label="回收站" onClick={() => open({ kind: "trash" })} />
    </Sheet>
  );
}
export function Trash() {
  const app = useApp();
  const { save, open, areaMap } = app;
  const { groups, individual: list } = trashContents(app);
  return (
    <Sheet title="回收站" className="trash-sheet">
      {groups.length > 0 && (
        <>
          <div className="subheading">已删除的领域</div>
          {groups.map((group) => {
            const { area, tasks } = group;
            return (
              <section className="trash-group" key={area.id}>
                <div className="row">
                  <AreaIcon area={area} />
                  <span className="grow">
                    <strong>{area.name}</strong>
                    <small>
                      {monthDay(shDay(area.trashed!))} 移入 · {tasks.length} 项任务
                    </small>
                  </span>
                  <button
                    type="button"
                    className="btn small soft"
                    aria-label={"恢复领域 " + area.name}
                    onClick={() => save(restoreArea(app, group), "领域已恢复")}
                  >
                    {tasks.length ? "整组恢复" : "恢复"}
                  </button>
                  <IconButton
                    label={"彻底删除领域 " + area.name}
                    icon={Trash2}
                    className="danger"
                    onClick={() =>
                      open({
                        kind: "confirm",
                        title: "彻底删除这个领域？",
                        body:
                          "「" +
                          area.name +
                          "」和其中 " +
                          tasks.length +
                          " 项任务将无法恢复。专注记录和随记会保留。",
                        action: "彻底删除",
                        danger: true,
                        confirm: () => void save(purgeArea(group), "已彻底删除", undefined, false),
                      })
                    }
                  />
                </div>
                {tasks.length > 0 && (
                  <details>
                    <summary>查看任务</summary>
                    {tasks.map((t) => (
                      <p key={t.id}>
                        {t.title}
                        {t.done && " · 已完成"}
                      </p>
                    ))}
                  </details>
                )}
              </section>
            );
          })}
          {list.length > 0 && <div className="subheading">单独删除的任务</div>}
        </>
      )}
      {!list.length && !groups.length ? (
        <Empty title="回收站是空的" body="删除的领域和任务会先放到这里。" />
      ) : (
        <div className="menu-list">
          {list.map((t) => (
            <div className="menu-row" key={t.id}>
              <AreaIcon area={areaMap.get(t.area || "")} />
              <span className="grow">
                {t.title}
                <small>{monthDay(shDay(t.trashed!))} 移入</small>
              </span>
              <IconButton
                label={"恢复 " + t.title}
                icon={RotateCcw}
                onClick={() =>
                  save(
                    [{ ...t, trashed: null, area: t.area && areaMap.has(t.area) ? t.area : null }],
                    "已恢复任务",
                  )
                }
              />
              <IconButton
                label={"彻底删除 " + t.title}
                icon={Trash2}
                className="danger"
                onClick={() =>
                  open({
                    kind: "confirm",
                    title: "彻底删除这项任务？",
                    body: "「" + t.title + "」删除后无法在回收站中恢复，专注记录将保留。",
                    action: "彻底删除",
                    danger: true,
                    confirm: () => {
                      void save([{ kind: "gone", id: t.id }], "任务已彻底删除", undefined, false);
                    },
                  })
                }
              />
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
