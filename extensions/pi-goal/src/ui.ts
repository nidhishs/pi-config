import type { EntryRenderer, Theme } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences, Text, truncateToWidth, type TUI } from "@earendil-works/pi-tui";
import { activityLabel, activityWidget, expandHint, formatElapsed } from "pi-shared-utils/ui";
import type { Goal } from "./model.ts";

const preview = (s: string) => stripTerminalSequences(truncateToWidth(s.replace(/\s+/g, " ").trim(), 96, "…"));

export type Activity =
  | { state: "queued" }
  | { state: "running"; goal: Goal }
  | { state: "waiting"; goal: Goal; wakeAt: number }
  | { state: "paused"; goal: Goal; pausedAt: number };

function describe(activity: Activity, spinner = "") {
  if (activity.state === "queued") return { icon: "◷", text: "queued", interval: 0 };
  const elapsed = formatElapsed(activity.goal.startedAt, activity.state === "paused" ? activity.pausedAt : undefined);
  if (activity.state === "paused") return { icon: "⏸", text: `${elapsed} • paused`, interval: 0 };
  if (activity.state === "waiting") {
    return { icon: "◷", text: `${elapsed} • resumes in ${formatElapsed(Date.now(), activity.wakeAt)}`, interval: 1000 };
  }
  return { icon: spinner, text: elapsed, interval: undefined };
}

export function goalStatus(activity?: Activity) {
  if (!activity) return "goal • none";
  const head = `goal • ${describe(activity).text}`;
  return activity.state === "queued" ? head : `${head}\n⎿  ${preview(activity.goal.summary || activity.goal.objective)}`;
}

export function goalWidget(activity: Activity) {
  return (tui: TUI, theme: Theme) => activityWidget(tui, (width, spinner) => {
    const { icon, text } = describe(activity, spinner);
    return [truncateToWidth(activityLabel(theme, icon, "goal", text), width)];
  }, describe(activity).interval);
}

type Card = { state: "start" | "done" | "paused" | "unset"; startedAt?: number; detail?: string };

export function goalCard({ objective, startedAt }: Goal, state: Card["state"], summary = ""): Card {
  const text = state === "start" ? objective : summary;
  const head = text.slice(0, 1600).split("\n", 16).join("\n");
  const detail = (head === text ? head : head + "…") || undefined;
  return { state, startedAt: state === "start" ? undefined : startedAt, detail };
}

export const renderGoal: EntryRenderer<Card> = ({ data, timestamp }, options, theme) => {
  if (!data) return;
  const sep = theme.fg("muted", " • ");
  const [icon, label] = {
    start: [theme.fg("accent", "▶"), "started"], done: [theme.fg("success", "✓"), "done"],
    paused: [theme.fg("warning", "⏸"), "paused"], unset: [theme.fg("error", "✗"), "unset"],
  }[data.state];
  const elapsed = data.startedAt !== undefined ? theme.fg("muted", formatElapsed(data.startedAt, Date.parse(timestamp))) : "";
  const detail = data.detail ? stripTerminalSequences(data.detail) : "";
  const head = [`${icon} ${theme.fg("toolTitle", theme.bold("goal"))}`, label, elapsed,
    detail && !options.expanded && expandHint(theme, options.keyText)].filter(Boolean).join(sep);
  return new Text(options.expanded && detail ? `${head}\n\n${detail}` : head, 1, 1, s => theme.bg("customMessageBg", s));
};
