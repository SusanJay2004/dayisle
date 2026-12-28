"use client";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Inbox,
  Plus,
  RotateCcw,
  Star,
  Trash2,
} from "lucide-react";
import { areaSchema, colors, icons, uid, type Area, type Item } from "../../lib/model";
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
  const { areas, allAreas, allTasks, save, pop, open, go, selected } = useApp();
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
  const count = allTasks.filter((t) => t.area === a.id && !t.trashed).length;
  async function commit() {
    const parsed = areaSchema.safeParse(a);
    if (!parsed.success) {
      setError("领域名称需要 1 到 24 个字");
      return;
    }
    if (allAreas.some((x) => x.name === a.name.trim() && x.id !== a.id)) {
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
          await save([{ ...area, archived: !area.archived }], area.archived ? "已恢复领域" : "领域已归档")
        ) {
          pop();
          if (selected?.id === area.id) go("today");
        }
      },
    });
  }
  function remove() {
    if (!area) return;
    open({
      kind: "confirm",
      title: "删除「" + area.name + "」？",
      body: "领域将被删除，其中的任务会移到「其他」。归档中的任务也会重新出现。",
      action: "删除领域",
      danger: true,
      confirm: async () => {
        const items: Item[] = [
          { kind: "gone", id: area.id },
          ...allTasks.filter((t) => t.area === area.id).map((t) => ({ ...t, area: null })),
        ];
        if (await save(items, "已删除领域，任务已保留")) {
          pop();
          if (selected?.id === area.id) go("today");
        }
      },
    });
  }
  return (
    <Sheet
      title={area ? "编辑领域" : "新增领域"}
      footer={
        <>
          {area && (
            <div className="row">
              <button type="button" className="btn text-btn" onClick={archive}>
                {area.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}
                {area.archived ? "恢复" : "归档"}
              </button>
              <IconButton label="删除领域" icon={Trash2} className="danger" onClick={remove} />
            </div>
          )}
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
        <div className="row area-name-field">
          <AreaIcon area={a} size={24} />
          <input
            data-auto="true"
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
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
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
  return (
    <Sheet
      title="管理领域"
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
            <button className="row grow" onClick={() => open({ kind: "area", area: a })}>
              <AreaIcon area={a} />
              <span className="grow">{a.name}</span>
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
              <button key={a.id} className="menu-row" onClick={() => open({ kind: "area", area: a })}>
                <AreaIcon area={a} />
                <span className="grow">
                  {a.name}
                  <small>{allTasks.filter((t) => !t.trashed && t.area === a.id).length} 项任务</small>
                </span>
                <ArchiveRestore size={18} />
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
  const { allTasks, save, open, areaMap } = useApp();
  const list = allTasks.filter((t) => t.trashed).sort((a, b) => b.trashed! - a.trashed!);
  return (
    <Sheet title="回收站">
      {!list.length ? (
        <Empty title="回收站是空的" body="删除的任务会先放到这里。" />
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
                onClick={() => save([{ ...t, trashed: null }], "已恢复任务")}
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
