"use client";
import { useState } from "react";
import { ArrowRight, Check, Circle, CircleCheck, FolderMinus, Plus, Trash2 } from "lucide-react";
import type { Area } from "../../lib/model";
import { areaTasks, moveAreaTasks, removeArea } from "../../lib/areas";
import { AreaIcon, Sheet, Switch, useApp } from "./common";

export function AreaActions({
  source,
  mode,
  back,
}: {
  source: string;
  mode: "move" | "remove";
  back: () => void;
}) {
  const app = useApp();
  const area = app.areaMap.get(source);
  const tasks = areaTasks(app, source).sort((a, b) => Number(!!a.done) - Number(!!b.done));
  const pending = tasks.filter((t) => !t.done);
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const [chosen, select] = useState(() => new Set(tasks.map((t) => t.id)));
  const [merge, setMerge] = useState(false);
  const [together, setTogether] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const moving = mode === "move";
  const destinations = app.areas.filter((a) => a.id !== source);
  const selected = new Set(tasks.filter((t) => chosen.has(t.id)).map((t) => t.id));
  const all = tasks.length > 0 && selected.size === tasks.length;
  const dest = destinations.find((a) => a.id === target);
  const valid = target === null || !!dest;
  const destName = dest?.name || "其他";
  const combine = all && merge;
  function choose(ids: Set<string>) {
    select(ids);
    if (ids.size !== tasks.length) setMerge(false);
  }
  function destination(a: Area | null) {
    const id = a?.id ?? null;
    return (
      <button
        type="button"
        className="chip area-chip"
        key={id ?? "other"}
        data-color={a?.color || "slate"}
        aria-pressed={target === id}
        onClick={() => setTarget(id)}
      >
        <AreaIcon area={a || undefined} size={16} plain />
        <span>{a?.name || "其他"}</span>
        {target === id && <Check size={15} />}
      </button>
    );
  }
  async function commit() {
    if (!area || busy) return;
    const changes = moving
      ? target === undefined
        ? []
        : moveAreaTasks(app, source, target, selected, combine)
      : removeArea(app, source, together);
    if (!changes.length) {
      setError("领域或任务已变化，请重新选择。");
      return;
    }
    const message = moving
      ? combine
        ? "已合并领域"
        : "已移动 " + selected.size + " 项任务"
      : together && tasks.length
        ? "领域和 " + tasks.length + " 项任务已移入回收站"
        : "领域已移入回收站";
    setBusy(true);
    if (await app.save(changes, message)) {
      // The undo control belongs to the main page, outside native modal dialogs.
      if ((!moving || combine) && app.selected?.id === source) app.go("today");
      else app.close();
    } else {
      setError("未能保存，请重试。");
      setBusy(false);
    }
  }
  const action = moving
    ? combine
      ? "合并领域"
      : "移动 " + selected.size + " 项任务"
    : !tasks.length
      ? "移入回收站"
      : together
        ? "领域和任务移入回收站"
        : "只删除领域";
  return (
    <Sheet
      title={moving ? "移动任务" : "删除领域"}
      className="area-action-sheet"
      onClose={back}
      footer={
        <>
          <button type="button" className="btn muted" onClick={back} disabled={busy}>
            取消
          </button>
          <button
            type="button"
            className={"btn " + (moving ? "primary" : "negative")}
            disabled={!area || busy || (moving && (!valid || !selected.size))}
            onClick={commit}
          >
            {action}
          </button>
        </>
      }
    >
      {!area ? (
        <p role="alert">这个领域已被删除，请关闭后重试。</p>
      ) : (
        <div className="form-stack">
          <div className="area-summary">
            <AreaIcon area={area} />
            <div className="grow">
              <strong>{area.name}</strong>
              <small>
                全部日期 · {pending.length} 项待办 · {tasks.length - pending.length} 项已完成
              </small>
            </div>
          </div>
          {moving ? (
            <>
              <section>
                <h3 className="field-label">
                  <ArrowRight size={16} />
                  移到
                </h3>
                <div className="row wrap choice-areas area-targets">
                  {destinations.map(destination)}
                  {destination(null)}
                  <button
                    type="button"
                    className="chip add-destination"
                    onClick={() => app.open({ kind: "area", created: (a) => setTarget(a.id) })}
                  >
                    <Plus size={15} />
                    新建领域
                  </button>
                </div>
              </section>
              <section>
                <div className="row between wrap area-select-head">
                  <h3>
                    已选 {selected.size} / {tasks.length}
                  </h3>
                  <div className="row">
                    <button type="button" onClick={() => choose(new Set(tasks.map((t) => t.id)))}>
                      全选
                    </button>
                    <button type="button" onClick={() => choose(new Set(pending.map((t) => t.id)))}>
                      只选待办
                    </button>
                    <button type="button" onClick={() => choose(new Set())}>
                      清空
                    </button>
                  </div>
                </div>
                <div className="area-task-list">
                  {tasks.map((t) => (
                    <label key={t.id}>
                      <input
                        type="checkbox"
                        checked={selected.has(t.id)}
                        onChange={() => {
                          const next = new Set(selected);
                          if (next.has(t.id)) next.delete(t.id);
                          else next.add(t.id);
                          choose(next);
                        }}
                      />
                      <span className="grow">{t.title}</span>
                      <small>{t.done ? "已完成" : t.plan || "收集箱"}</small>
                    </label>
                  ))}
                </div>
              </section>
              {all && (
                <div className="row between area-merge">
                  <div className="grow">
                    <strong>同时移除原领域</strong>
                    <small>
                      {combine
                        ? "任务和专注记录一并移到" +
                          (valid ? "「" + destName + "」" : "目标分类") +
                          "，原领域进回收站。"
                        : "关闭时只移动任务，保留「" + area.name + "」。"}
                    </small>
                  </div>
                  <Switch label="同时移除原领域" on={merge} toggle={() => setMerge(!merge)} />
                </div>
              )}
            </>
          ) : !tasks.length ? (
            <p className="hint">该领域没有任务，移入回收站后可以恢复。专注记录和随记会保留。</p>
          ) : (
            <section>
              <h3 className="field-label">如何处理领域里的任务？</h3>
              <div className="area-delete-options">
                <button
                  type="button"
                  aria-label="保留任务"
                  aria-describedby="area-keep-detail"
                  aria-pressed={!together}
                  onClick={() => setTogether(false)}
                >
                  <FolderMinus size={20} />
                  <span className="grow">
                    <strong>保留任务</strong>
                    <small id="area-keep-detail">{tasks.length} 项任务转到「其他」，保留完成状态。</small>
                  </span>
                  {!together ? <CircleCheck size={20} /> : <Circle size={20} />}
                </button>
                <button
                  type="button"
                  aria-label="连同任务一起删除"
                  aria-describedby="area-remove-detail"
                  aria-pressed={together}
                  onClick={() => setTogether(true)}
                >
                  <Trash2 size={20} />
                  <span className="grow">
                    <strong>连同任务一起删除</strong>
                    <small id="area-remove-detail">领域和 {tasks.length} 项任务进回收站，可整组恢复。</small>
                  </span>
                  {together ? <CircleCheck size={20} /> : <Circle size={20} />}
                </button>
              </div>
              <p className="hint area-safety">保留专注记录和随记，不影响之前已删除的任务。</p>
            </section>
          )}
          {error && (
            <p className="danger" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
