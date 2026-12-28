import { distance, range, weekday, type Day } from "./dates";
import { newTask, type Task } from "./model";

/** Estimates are editable starting points; user work is never generated silently. */
export const outlines = {
  writing: {
    label: "论文报告",
    example: "毕业论文初稿",
    steps: [
      ["确定范围与提纲", 40],
      ["整理文献和数据", 90],
      ["完成初稿", 120],
      ["校对引用、图表与格式", 50],
      ["提交并留存回执", 15],
    ],
  },
  pitch: {
    label: "汇报答辩",
    example: "中期答辩",
    steps: [
      ["确认要求与时长", 15],
      ["梳理成果和关键数据", 60],
      ["制作演示文稿", 90],
      ["计时彩排，准备问答", 45],
      ["检查设备与文件备份", 20],
      ["完成汇报", 30],
    ],
  },
  work: {
    label: "实习交付",
    example: "需求调研报告",
    steps: [
      ["确认交付标准", 20],
      ["准备材料和数据", 45],
      ["完成第一版", 90],
      ["收集反馈并修改", 45],
      ["交付并确认收到", 15],
    ],
  },
  exam: {
    label: "考试复习",
    example: "期末考试",
    steps: [
      ["划定范围，列出薄弱点", 30],
      ["复习核心知识", 90],
      ["限时练习", 90],
      ["复盘错题，准备考试用品", 45],
      ["参加考试", 120],
    ],
  },
  custom: {
    label: "自定义",
    example: "输入目标名称",
    steps: [
      ["准备", 30],
      ["执行", 60],
      ["完成", 15],
    ],
  },
} as const;
export type Outline = keyof typeof outlines;
export type Stage = { name: string; estimate: number };

// Distribute steps across available civil days. If time is short, several
// milestones share a day rather than backing up into the past. Never move DDL.
export function spread(start: Day, due: Day, stages: Stage[], weekdays: boolean, buffer: boolean) {
  const n = distance(start, due);
  if (!Number.isFinite(n) || n < 0 || n > 3660 || stages.length < 1) return [];
  let eligible = range(start, n + 1).filter((d) => !weekdays || ![0, 6].includes(weekday(d)));
  if (!eligible.length) eligible = [start];
  if (buffer && eligible.length > 1 && eligible.at(-1) === due) eligible.pop();
  const weight = stages.slice(0, -1).reduce((sum, s) => sum + (s.estimate || 30), 0);
  let passed = 0,
    previous = -1;
  const last = eligible.length - 1;
  return stages.map((step, i) => {
    // Use all available dates if the window is short. For longer windows
    // leave at least one day per step and spread extra days by effort.
    const fraction = weight ? passed / weight : 1;
    const earliest = Math.max(0, last - (stages.length - 1 - i));
    const slot =
      last >= stages.length - 1
        ? i + Math.round((last - stages.length + 1) * fraction)
        : Math.max(earliest, previous, Math.min(previous + 1, Math.round(fraction * last)));
    previous = slot;
    passed += step.estimate || 30;
    return { ...step, day: eligible[slot] };
  });
}
export type BackPlan = {
  topic: string;
  area: string | null;
  start: Day;
  due: Day;
  dueTime: string | null;
  stages: Stage[];
  weekdays: boolean;
  buffer: boolean;
};
export function stagedTasks(plan: BackPlan, at = Date.now()): Task[] {
  const { topic, area, due, dueTime, start, stages, weekdays, buffer } = plan;
  return spread(start, due, stages, weekdays, buffer).map(({ day, name, estimate }, i, list) => {
    const final = i === list.length - 1;
    return {
      ...newTask(day, area, topic.trim() + " · " + name.trim()),
      created: at + i,
      estimate,
      due: final ? due : null,
      dueTime: final ? dueTime : null,
      star: final,
      note:
        "目标：" +
        topic.trim() +
        "\n第 " +
        (i + 1) +
        " 步，共 " +
        list.length +
        " 步\n最终截止：" +
        due +
        (dueTime ? " " + dueTime : ""),
    };
  });
}
