import assert from "node:assert/strict";
import test from "node:test";
import { initialAreas, newTask, taskSchema } from "../lib/model";
import { parseBatch, parseLine } from "../lib/quick";

const today = "2026-12-30"; // Wednesday in Shanghai
const nextTuesday = "2027-01-05";
const grading = "整理课程第 8 周的周二及周五练习";
const parse = (text: string) => parseLine(text, newTask(today), initialAreas, today).task;

test("an assignment that mentions weekdays stays intact on the selected day or in the inbox", () => {
  for (const day of [today, "2027-01-08", null]) {
    const base = newTask(day, "a_campus");
    assert.deepEqual(parseLine(grading, base, initialAreas, today), {
      task: { ...base, title: grading },
      matches: [],
    });
  }
});

test("references inside titles, even spaced ones, are not scheduling instructions", () => {
  const base = newTask(today, "a_thesis");
  for (const text of [
    "整理第 8 周的 周二 及 周五 课堂笔记",
    "准备明天的汇报",
    "准备 明天 的汇报",
    "回顾上周五发布的版本",
    "核对 12月31日 15:00 的会议纪要",
    "周五的周报",
    "周二及周五作业",
    "周二、周五 补交作业",
    "周二 和 周五 作业",
    "周二 以及周五的作业",
    "周二 跟 星期五的课堂笔记",
    "周二 & 周五 的课程",
    "周二 周五的练习",
    "周二 至 周五 的安排",
    "周二 周五 补交作业",
    "明天 的安排",
    "会议纪要 周五",
    "三点建议",
    "每周二和周五都要完成的作业",
    "写工作日报和每月小结",
    "阅读《每天读书30分钟》",
    "复核 3/4 的比例和 1-2 题",
    "3/4 的证明",
    "1-2 章复习",
    "还剩30分钟就截止了",
    "查询 https://example.org/2026-12-31/1#实习",
    "参考 #实习 的记录",
    "了解今天截止的申请",
    "核对 ddl 周五 的邮件",
    "周五前后天气",
    "阅读 12:30-13:30 的记录",
    "09:30 - 10:30 会议录像",
    "周二 及周五作业",
    "每周二 及周五课程",
    "明天 25:88 开会",
    "明天 09:30-10:30 的记录",
    "明天 12:3 开会",
    "周五 下午25点 带教",
    "周二 10:00 至 11:00 的学生名单",
    "2026-02-31 15:00 提交",
    "12月32日 交作业",
    "明天 后天 交作业",
    "查资料 截止周二 截止周五",
    "周五 10:00",
  ]) {
    assert.deepEqual(
      parseLine(text, base, initialAreas, today),
      { task: { ...base, title: text }, matches: [] },
      text,
    );
  }
});

test("explicit edge commands keep the rest of the title verbatim", () => {
  const title = "整理   周二及周五的 15:00 作业";
  const t = parse("下周四15:00 " + title + " #实习 45分钟 ! 截止下周五16:00");
  assert.equal(t.plan, "2027-01-07");
  assert.equal(t.anchor, 7);
  assert.equal(t.title, title);
  assert.equal(t.time, "15:00");
  assert.equal(t.due, "2027-01-08");
  assert.equal(t.dueTime, "16:00");
  assert.equal(t.area, "a_work");
  assert.equal(t.estimate, 45);
  assert.equal(t.star, true);
  assert.equal(parse("周二 " + grading).plan, nextTuesday);
  assert.equal(parse("周二 " + grading).title, grading);
  assert.equal(parse("周五前 " + grading).plan, today);
  assert.equal(parse(grading + " 周五前").due, "2027-01-01");
  assert.equal(parse("明天 10:00 准备周五的演讲 DDL： 17:00").due, "2026-12-31");
  assert.equal(parse("明晚八点 社团例会 #学校 半小时").time, "20:00");
  assert.equal(parse("每周二 09:30 例会").repeat, "weekly");
  assert.equal(parse("12月31日　复习").plan, "2026-12-31");
  assert.equal(parse("2027-01-02 核对 1/2 的推导").plan, "2027-01-02");
  assert.equal(parse("交稿 截止1/2").due, "2027-01-02");
  assert.equal(parse("计划1/2 复习").plan, "2027-01-02");
  assert.equal(parse("12.30 版本记录").plan, today);
  assert.equal(parse("计划12.31 复习").plan, "2026-12-31");
  assert.equal(parse("需要顺延 今天截止").due, today);
  assert.equal(parse("交作业 #毕设").area, "a_thesis");
  assert.equal(parse("批改周五作业 30分钟").plan, today);
  assert.equal(parse("批改周五作业 30分钟").estimate, 30);
  assert(taskSchema.safeParse(t).success);
});

test("manual choices win, conflicting text stays visible and a clock-only deadline follows the final day", () => {
  const base = newTask(today);
  const chosen = { plan: "2027-01-02", area: "a_campus", anchor: 2 };
  const t = parseLine("明天 复核 #实习 ddl 17:00", base, initialAreas, today, chosen).task;
  assert.equal(t.plan, chosen.plan);
  assert.equal(t.anchor, 2);
  assert.equal(t.due, chosen.plan);
  assert.equal(t.dueTime, "17:00");
  assert.equal(t.title, "明天 复核 #实习");
  assert.equal(t.area, chosen.area);
  assert.deepEqual(base.plan, today);
  const inbox = parseLine("每周二 复盘", base, initialAreas, today, { plan: null }).task;
  assert.equal(inbox.title, "每周二 复盘");
  assert.equal(inbox.plan, null);
  assert.equal(inbox.repeat, "none");
  const edited = parseLine("开会 周五前", base, initialAreas, today, { due: null }).task;
  assert.equal(edited.due, null);
  assert.equal(edited.title, "开会 周五前");
});

test("changing an hour preserves the date attached to it, including when a deadline has no date", () => {
  const base = newTask(today);
  const raw = "周二 09:00 交稿 截止下周五 16:00";
  const t = parseLine(raw, base, initialAreas, today, { time: "08:45", dueTime: "15:45" }).task;
  assert.equal(t.plan, nextTuesday);
  assert.equal(t.time, "08:45");
  assert.equal(t.due, "2027-01-08");
  assert.equal(t.dueTime, "15:45");
  assert.equal(t.title, "交稿");
  const noClock = parseLine(raw, base, initialAreas, today, { time: null, dueTime: null }).task;
  assert.equal(noClock.plan, nextTuesday);
  assert.equal(noClock.due, "2027-01-08");
  assert.equal(noClock.time, null);
  assert.equal(noClock.dueTime, null);
  const newDue = parseLine("开会 ddl 18:00", base, initialAreas, today, { due: nextTuesday }).task;
  assert.equal(newDue.due, nextTuesday);
  assert.equal(newDue.dueTime, "18:00");
  assert.equal(newDue.title, "开会");
  const cleared = parseLine("开会 ddl 18:00", base, initialAreas, today, { due: null, dueTime: null }).task;
  assert.equal(cleared.due, null);
  assert.equal(cleared.dueTime, null);
  assert.equal(cleared.title, "开会 ddl 18:00");
});

test("the default day and title survive repeated evaluation of the editor without changing a saved object", () => {
  const base = newTask("2027-02-28", "a_work");
  const manual = { plan: today, anchor: 30, star: true, note: "学期末", estimate: 20 };
  const snapshot = structuredClone({ base, manual });
  for (const title of [grading, "2026年12月31日发布的周报", "整理明天上午九点的材料"]) {
    const result = parseLine(title + " #毕设", base, initialAreas, today, manual);
    assert.deepEqual(result.task, { ...base, ...manual, title, area: "a_thesis" });
    assert.deepEqual({ base, manual }, snapshot);
  }
});

test("batch input follows the same rules and offers verbatim entry for every row", () => {
  const lines = ["- [ ] " + grading, "2. 周二 写课件", "• 复习 3/4 章节", "周二及周五作业 #学校"];
  const batch = (smart: boolean) =>
    parseBatch(lines.join("\r\n"), today, "a_work", initialAreas, today, smart);
  const rows = batch(true);
  assert.deepEqual(
    rows.map((t) => t.plan),
    [today, nextTuesday, today, today],
  );
  assert.deepEqual(
    rows.map((t) => t.title),
    [grading, "写课件", "复习 3/4 章节", "周二及周五作业"],
  );
  assert.equal(rows[3].area, "a_campus");
  const raw = batch(false);
  assert.deepEqual(
    raw.map((t) => t.title),
    [grading, "周二 写课件", "复习 3/4 章节", "周二及周五作业 #学校"],
  );
  assert(raw.every((t) => t.area === "a_work" && t.plan === today));
});
