import { serializeConversation, truncateLine, truncateTail, type AgentSession } from "@earendil-works/pi-coding-agent";

export type TranscriptMessage = AgentSession["messages"][number];
type Content = Extract<TranscriptMessage, { role: "user" }>["content"];

const textOf = (content: Content) =>
  (typeof content === "string"
    ? content
    : content.map(b => (b.type === "text" ? b.text : "[image]")).filter(s => s.trim()).join("\n")).trim();

export function formatMessage(m: TranscriptMessage, size: number): string {
  switch (m.role) {
    case "assistant": {
      const visible = m.content.filter(b => b.type === "toolCall" || (b.type === "text" && b.text.trim()));
      if (visible.length) return truncateLine(serializeConversation([{ ...m, content: visible }]), size).text;
      if (m.stopReason !== "aborted") return "";
      const thinking = m.content.filter(b => b.type === "thinking").map(b => b.thinking).join("\n\n").trim();
      return thinking ? `[Thinking]: ${truncateLine(thinking, size).text}` : "";
    }
    case "user": {
      const body = textOf(m.content);
      return body ? `[User]: ${truncateLine(body, size).text}` : "";
    }
    case "compactionSummary": {
      const summary = m.summary.trim();
      return summary ? `[Compaction summary]: ${truncateLine(summary, size).text}` : "";
    }
    case "bashExecution": {
      if (m.excludeFromContext) return "";
      const status = m.cancelled ? " (cancelled)" : m.exitCode ? ` (exit ${m.exitCode})` : "";
      const out = truncateTail(m.output || "(no output)", { maxBytes: size }).content;
      return `[Bash \`${truncateLine(m.command, 200).text}\`${status}]: ${out}`;
    }
    case "toolResult":
    case "custom": {
      if (m.role === "custom" && !m.display) return "";
      // Pi's summary serializer drops log tails and treats extension messages as user input.
      const label = m.role === "custom" ? `Extension ${m.customType}` : m.toolName + (m.isError ? " (error)" : "");
      const body = textOf(m.content);
      return body ? `[${label}]: ${truncateTail(body, { maxBytes: size }).content}` : "";
    }
    default:
      return "";
  }
}
