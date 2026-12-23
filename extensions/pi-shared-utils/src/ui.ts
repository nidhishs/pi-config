import { keyText, type Theme } from "@earendil-works/pi-coding-agent";

const FRAME_MS = 160;
const SPINNER = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";

export function formatElapsed(startMs: number, endMs = Date.now()) {
  const s = Math.max(0, Math.round((endMs - startMs) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m${s % 60}s`;
  return `${Math.floor(s / 3600)}h${Math.floor((s % 3600) / 60)}m`;
}

export function expandHint(theme: Pick<Theme, "fg">, binding: (key: "app.tools.expand") => string = keyText) {
  const key = theme.fg("dim", `(${binding("app.tools.expand")})`);
  return key + theme.fg("muted", " to expand");
}

export function activityLabel(theme: Pick<Theme, "fg">, icon: string, name: string, status: string) {
  return theme.fg("accent", `${icon} ${name}`) + theme.fg("muted", ` • ${status}`);
}

export function activityWidget(
  tui: { requestRender(): void }, render: (width: number, spinner: string) => string[], interval = FRAME_MS,
) {
  const timer = interval ? setInterval(() => tui.requestRender(), interval).unref() : undefined;
  return {
    render: (width: number) => render(width, SPINNER[Math.floor(Date.now() / FRAME_MS) % SPINNER.length]),
    invalidate() {},
    dispose: () => clearInterval(timer),
  };
}
