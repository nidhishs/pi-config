import type { AgentToolResult, MessageRenderer, Theme } from "@earendil-works/pi-coding-agent";
import { MouseRegion, Text, stripTerminalSequences, truncateToWidth, visibleWidth, type TUI } from "@earendil-works/pi-tui";
import { activityLabel, activityWidget, expandHint, formatElapsed } from "pi-shared-utils/ui";
import type { Run } from "./runner.ts";

type Details = Run["info"] & {
  status: "running" | "completed" | "failed" | "cancelled";
  finishedAt?: number;
  usage?: Run["usage"];
  report?: string;
  error?: string; // Older transcripts
};

interface View {
  expanded: boolean;
  keyText?(key: "app.tools.expand"): string;
}

const MAX_ROWS = 6;
const MIN_ACTIVITY_WIDTH = 8;

// The widget must never wrap a run onto a second terminal line.
const oneLine = (s: string) => stripTerminalSequences(s).replace(/\s+/g, " ").trim();

function formatUsage(usage: Run["usage"]): string {
  const count = (n: number) => n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n);
  const input = usage.input + usage.cacheRead + usage.cacheWrite;
  const tokens = [input && `↑${count(input)}`, usage.output && `↓${count(usage.output)}`].filter(Boolean).join(" ");
  const cost = usage.cost.total >= 0.01 && `$${usage.cost.total.toFixed(2)}`;
  return [tokens, cost].filter(Boolean).join(" • ");
}

function title(args: { task?: unknown; agent?: unknown }, theme: Theme) {
  const agent = typeof args.agent === "string" && args.agent !== "agent" ? oneLine(args.agent) : "";
  const task = typeof args.task === "string" ? oneLine(args.task) : "";
  const label = [agent && theme.fg("accent", agent), task && theme.fg("text", task)].filter(Boolean);
  const name = theme.fg("toolTitle", theme.bold("dispatch"));
  return label.length ? name + "  " + label.join(theme.fg("dim", " • ")) : name;
}

// The transcript already stores the report in the model-facing envelope.
function childOutput(text: string) {
  const body = text.match(/<child_output>\n([\s\S]*?)\n<\/child_output>/)?.[1];
  if (!body) return text;
  return body.replaceAll("&lt;", "<").replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&amp;", "&");
}

function summary(run: Details, report: string, view: View, theme: Theme) {
  const prefix = theme.fg("muted", "⎿  ");
  const id = theme.fg("accent", run.id);
  if (!run.finishedAt) {
    const line = prefix + id + theme.fg("muted", " • started in background");
    return view.expanded ? line : line + " " + expandHint(theme, view.keyText);
  }

  const elapsed = formatElapsed(run.startedAt, run.finishedAt);
  const stats = [elapsed, run.usage && formatUsage(run.usage)].filter(Boolean).join(" • ");
  const tail = id + theme.fg("muted", " • " + stats);
  const failed = run.status === "failed" || Boolean(run.error);
  const icon = failed ? theme.fg("error", "✗") : theme.fg("success", "✓");
  const line = run.status === "cancelled"
    ? prefix + tail + theme.fg("warning", " • cancelled")
    : prefix + icon + " " + tail;

  if (!report) return line;
  if (view.expanded) return `${line}\n\n${report}`;
  const reason = failed ? theme.fg("error", " • " + oneLine(truncateToWidth(report.split("\n", 1)[0], 72, "…"))) : "";
  return line + reason + " " + expandHint(theme, view.keyText);
}

export function renderDispatchCall(
  args: { task?: unknown; agent?: unknown; prompt?: unknown }, theme: Theme, context?: { expanded?: boolean },
) {
  const header = title(args, theme);
  const prompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
  const text = context?.expanded && prompt ? `${header}\n\n${theme.fg("muted", prompt)}\n` : header;
  return new Text(text, 0, 0);
}

export function renderDispatchResult(result: AgentToolResult<Details>, options: View, theme: Theme, context: View = options) {
  const text = result.content.filter((block) => block.type === "text").map((block) => block.text).join("\n");
  const run = result.details;
  if (!run) return new Text(text, 0, 0);
  const report = run.report ?? run.error ?? childOutput(text);
  return new Text(summary(run, report, { expanded: options.expanded, keyText: context.keyText }, theme), 0, 0);
}

export const renderDispatchCompletion: MessageRenderer<Details> = (message, options, theme) => {
  const run = message.details;
  const text = typeof message.content === "string" ? message.content : "";
  const report = run?.report ?? run?.error ?? childOutput(text);
  const view = { ...options };
  const body = () => run ? `${title(run, theme)}\n${summary(run, report, view, theme)}` : text;
  const card = new Text(body(), options.outputPad, 1, line => theme.bg("customMessageBg", line));
  if (!run?.finishedAt || !report) return card;

  return new MouseRegion(card, event => {
    if (event.type !== "click" || event.button !== "left") return;
    view.expanded = !view.expanded;
    card.setText(body());
    return { handled: true };
  });
};

function renderRows(runs: ReadonlyMap<string, Run>, theme: Theme, width: number, spinner: string) {
  const all = [...runs.values()];
  const visible = all.length > MAX_ROWS ? all.slice(-(MAX_ROWS - 1)) : all;
  const sep = theme.fg("muted", " • ");
  const sepWidth = visibleWidth(sep);
  const rows = visible.map(({ info, activity, usage }) => {
    const label = activityLabel(theme, spinner, info.id, formatElapsed(info.startedAt));
    const agent = oneLine(info.agent);
    const task = theme.fg("text", oneLine(info.task));
    const head = [label, agent && theme.fg("muted", agent), task].filter(Boolean).join(sep);
    if (visibleWidth(head) > width) return truncateToWidth(head, width, "…");

    // Priority: id/elapsed + agent + task > usage > activity (shrunk to remaining width).
    const stats = usage && formatUsage(usage);
    const suffix = stats ? sep + theme.fg("muted", stats) : "";
    if (visibleWidth(head) + visibleWidth(suffix) > width) return head;

    const action = oneLine(activity);
    const actionBudget = width - visibleWidth(head) - visibleWidth(suffix) - sepWidth;
    const middle = action && actionBudget >= MIN_ACTIVITY_WIDTH
      ? sep + theme.fg("dim", truncateToWidth(action, actionBudget, "…"))
      : "";
    return head + middle + suffix;
  });
  const hidden = all.length - visible.length;
  if (hidden) rows.unshift(truncateToWidth(theme.fg("muted", `⋮ ${hidden} more running`), width));
  return rows;
}

export function dispatchWidget(runs: ReadonlyMap<string, Run>) {
  return (tui: TUI, theme: Theme) => activityWidget(tui, (width, spinner) => renderRows(runs, theme, width, spinner));
}
