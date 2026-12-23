import { formatSize, truncateHead, truncateTail } from "@earendil-works/pi-coding-agent";

export function formatToolResultText(
  value: unknown, kind: "success" | "error", fullOutputPath?: string,
): string {
  const text = kind === "error" ? formatErrorValue(value) : formatToolResultValue(value);
  const result = kind === "error" ? truncateTail(text) : truncateHead(text);
  if (!result.truncated) return text;

  const warning = result.truncatedBy === "lines"
    ? `Truncated: showing ${result.outputLines} of ${result.totalLines} lines`
    : `Truncated: ${result.outputLines} lines shown (${formatSize(result.maxBytes)} limit)`;
  const fullOutput = fullOutputPath ? `. Full output: ${fullOutputPath}` : "";
  return `${result.content}\n\n[${warning}${fullOutput}]`;
}

export function formatToolResultValue(value: unknown): string {
  if (typeof value === "string") return value;
  try { return JSON.stringify(value, null, 2) ?? ""; }
  catch { return String(value);}
}

function formatErrorValue(value: unknown): string {
  const text = value instanceof Error ? `${value.name}: ${value.message}` : String(value);
  return /^(?:Error|\w+Error):\s/.test(text) ? text : `Error: ${text}`;
}
