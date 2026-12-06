// TUI view: renders dispatch tool calls/results, background completion cards, and the live widget.

import type { Usage } from "@earendil-works/pi-ai";
import { Box, Text, truncateToWidth, type TUI } from "@earendil-works/pi-tui";
import type { AgentToolResult, ExtensionContext, MessageRenderer, Theme } from "@earendil-works/pi-coding-agent";
import { expandHint } from "pi-shared-utils/tool-results";
import type { Run, RunSummary } from "./runner.ts";

const SPINNER = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const WIDGET_KEY = "dispatch";
const MAX_VISIBLE_RUNS = 6;

const statusOf = (r: RunSummary) => !r.finishedAt ? "running" : r.error ? "failed" : "completed";

function formatElapsed(startMs: number, endMs?: number): string {
  const s = Math.max(0, Math.round(((endMs ?? Date.now()) - startMs) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m${s % 60}s`;
  return `${Math.floor(s / 3600)}h${Math.floor((s % 3600) / 60)}m`;
}

function formatUsage(u: Usage): string {
  const tk = (n: number) => n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
  const input = u.input + u.cacheRead + u.cacheWrite;
  return [input && `↑${tk(input)}`, u.output && `↓${tk(u.output)}`, u.cost.total >= 0.01 && `$${u.cost.total.toFixed(2)}`]
    .filter(Boolean).join(" ");
}

const joinLine = (theme: Theme, ...parts: Array<string | false | null | undefined>) =>
  parts.filter(Boolean).join(theme.fg("muted", " • "));

function formatSummary(d: RunSummary, expanded: boolean, hasText: boolean, theme: Theme): string {
  const status = statusOf(d);
  const hint = !expanded && hasText ? expandHint(theme) : "";
  if (status === "running") {
    return theme.fg("muted", "⎿  ") + joinLine(theme, theme.fg("accent", d.id), theme.fg("muted", "running in background")) + hint;
  }
  const icon = status === "failed" ? theme.fg("error", "✗") : theme.fg("success", "✓");
  const usage = formatUsage(d.usage);
  const err = !expanded && d.error ? truncateToWidth(d.error.split("\n", 1)[0], 80) : undefined;
  return theme.fg("muted", "⎿  ") + icon + " " + joinLine(theme,
    theme.fg("accent", d.id),
    theme.fg("muted", d.agent),
    theme.fg("syntaxNumber", formatElapsed(d.startedAt, d.finishedAt)),
    usage && theme.fg("muted", usage),
    err && theme.fg("error", err),
  ) + hint;
}

export function renderDispatchCall(args: { task?: unknown; agent?: unknown }, theme: Theme) {
  const agent = typeof args.agent === "string" && args.agent.trim() ? args.agent.trim() : undefined;
  const task = String(args.task ?? "").trim();
  const meta = joinLine(theme, agent && theme.fg("accent", agent), task && theme.fg("muted", task));
  return new Text(theme.fg("toolTitle", theme.bold("dispatch")) + (meta ? ` ${meta}` : ""), 0, 0);
}

export function renderDispatchResult(result: AgentToolResult<RunSummary>, options: { expanded?: boolean }, theme: Theme) {
  const text = result.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  const d = result.details;
  if (!d) return new Text(text, 0, 0);
  const summary = formatSummary(d, Boolean(options.expanded), Boolean(text), theme);
  return new Text(options.expanded && text ? `${summary}\n\n${text}` : summary, 0, 0);
}

export const renderDispatchCompletion: MessageRenderer<RunSummary> = (message, { expanded }, theme) => {
  const text = typeof message.content === "string" ? message.content : "";
  const d = message.details;
  if (!d) return new Text(text, 0, 0);
  const title = theme.fg("toolTitle", theme.bold("dispatch")) + " " + theme.fg("muted", d.task);
  const summary = formatSummary(d, expanded, Boolean(text), theme);
  const box = new Box(1, 1, (t) => theme.bg("customMessageBg", t));
  box.addChild(new Text(expanded && text ? `${title}\n${summary}\n\n${text}` : `${title}\n${summary}`, 0, 0));
  return box;
};

export class DispatchWidget {
  private frame = 0;
  private ui?: ExtensionContext["ui"];
  private tui?: TUI;
  private runs: Map<string, Run>;

  constructor(runs: Map<string, Run>) {
    this.runs = runs;
  }

  mount(ui: ExtensionContext["ui"]) {
    if (this.ui) return;
    this.ui = ui;
    ui.setWidget(WIDGET_KEY, (tui, theme) => {
      this.tui = tui;
      const timer = setInterval(() => {
        this.frame++;
        if (this.runs.size === 0) return this.dispose();
        this.tui?.requestRender();
      }, 80).unref();
      return { render: (w: number) => this.renderRows(theme, w), invalidate: () => {}, dispose: () => clearInterval(timer) };
    });
  }

  dispose() {
    this.ui?.setWidget(WIDGET_KEY, undefined);
    this.ui = this.tui = undefined;
  }

  // a newline in a row makes the terminal print 2 lines while pi counts 1 -> scrollback leak
  private renderRows(theme: Theme, width: number): string[] {
    const all = [...this.runs.values()];
    const visible = all.length > MAX_VISIBLE_RUNS ? all.slice(1 - MAX_VISIBLE_RUNS) : all;
    const rows: string[] = [];
    if (all.length > MAX_VISIBLE_RUNS) {
      rows.push(truncateToWidth(`${theme.fg("muted", "⋮")} ${theme.fg("muted", `(${all.length - visible.length} more running)`)}`, width));
    }
    const spin = theme.fg("accent", SPINNER[this.frame % SPINNER.length]);
    for (const r of visible) {
      const usage = formatUsage(r.usage);
      const line = spin + " " + joinLine(theme,
        theme.fg("accent", r.id), theme.fg("muted", formatElapsed(r.startedAt)),
        theme.fg("muted", r.agent), theme.fg("text", r.task),
        usage && theme.fg("muted", usage), r.activity && theme.fg("dim", r.activity),
      );
      rows.push(truncateToWidth(line.replace(/[\r\n]/g, " "), width));
    }
    return rows;
  }
}
