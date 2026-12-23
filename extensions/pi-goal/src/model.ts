import { randomUUID } from "node:crypto";
import { clampThinkingLevel, contentText, type ImageContent, type TextContent } from "@earendil-works/pi-ai";
import {
  estimateTokens, serializeConversation, truncateLine, truncateTail,
  type AgentBeforeSettleEvent, type ExtensionAPI, type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { createPromptLoader } from "pi-shared-utils/prompting";

const prompts = createPromptLoader(import.meta.url);
const MAX_WAIT = Math.floor(2_147_483_647 / 1000); // Node overflows longer timers to 1 ms.
const judgePrompt = prompts.render("judge#system");
type Messages = AgentBeforeSettleEvent["context"]["contextMessages"];

export interface Goal {
  readonly objective: string;
  readonly startedAt: number;
  summary: string;
}

export type Verdict =
  | { status: "done" | "blocked"; summary: string }
  | { status: "continue"; summary: string; waitSeconds?: number };

export function goalTurn(goal: Goal, messages: Messages) {
  const anchored = messages.some(m => m.role === "custom" && m.customType === "goal-turn" && m.details === goal.startedAt);
  const parts = [
    anchored ? "" : prompts.render("turn#start", { objective: goal.objective }),
    goal.summary ? prompts.render("turn#assessment", { summary: goal.summary }) : "",
    anchored ? prompts.render("turn#continue") : "",
  ];
  return {
    customType: "goal-turn", display: false, details: anchored ? undefined : goal.startedAt,
    content: parts.filter(Boolean).join("\n\n"),
  };
}

async function complete(pi: ExtensionAPI, ctx: ExtensionContext, content: string, signal: AbortSignal) {
  const { model, modelRegistry, sessionManager } = ctx;
  if (!model) throw new Error("No active model");
  signal.throwIfAborted();
  const session = sessionManager.getSessionId();
  const thinking = clampThinkingLevel(model, "low");
  const messages = [{ role: "user" as const, content, timestamp: Date.now() }];
  const res = await modelRegistry.streamSimple(model, { systemPrompt: judgePrompt, messages }, {
    signal, cacheRetention: "none", sessionId: randomUUID(),
    reasoning: thinking === "off" ? undefined : thinking,
  }).result();
  if (session === sessionManager.getSessionId()) {
    pi.appendUsage({ kind: "goal_judge", provider: res.provider, model: res.model, usage: res.usage });
  }
  signal.throwIfAborted();
  if (res.stopReason !== "stop") throw new Error(res.errorMessage || `Model stopped: ${res.stopReason}`);
  return contentText(res.content).trim();
}

const textOf = (content: string | readonly (TextContent | ImageContent)[]) =>
  typeof content === "string" ? content
    : content.map(b => (b.type === "text" ? b.text : "[image]")).filter(s => s.trim()).join("\n");

function formatMessage(m: Messages[number], size: number) {
  if (m.role === "assistant") return truncateLine(serializeConversation([m]), size).text;
  if (m.role === "user") {
    const body = textOf(m.content).trim();
    return body ? `[User]: ${truncateLine(body, size).text}` : "";
  }
  if (m.role === "bashExecution" && !m.excludeFromContext) {
    const status = m.cancelled ? " (cancelled)" : m.exitCode ? ` (exit ${m.exitCode})` : "";
    const out = truncateTail(m.output || "(no output)", { maxBytes: size }).content;
    return `[Bash \`${truncateLine(m.command, 200).text}\`${status}]: ${out}`;
  }
  if (m.role === "toolResult" || (m.role === "custom" && m.display)) {
    // Pi's summary serializer drops log tails and treats extension messages as user input.
    const label = m.role === "custom" ? `Extension ${m.customType}` : m.toolName + (m.isError ? " (error)" : "");
    return `[${label}]: ${truncateTail(textOf(m.content), { maxBytes: size }).content}`;
  }
  return "";
}

function evidence(messages: Messages, goal: Goal, budget: number) {
  const recent = messages.filter(m => m.timestamp >= goal.startedAt);
  const compaction = recent.find(m => m.role === "compactionSummary")?.summary.trim();
  const summary = compaction ? `[Compaction summary]: ${truncateLine(compaction, Math.floor(budget / 4)).text}` : "";
  const prior: string[] = [];
  const fresh: string[] = [];
  let remaining = budget - summary.length;
  let target = fresh;
  for (let i = recent.length - 1; i >= 0 && remaining > 0; i--) {
    const m = recent[i];
    if (m.role === "custom" && m.customType === "goal-turn") target = prior;
    const text = formatMessage(m, Math.min(remaining, Math.floor(budget / 2)));
    if (!text) continue;
    target.push(text);
    remaining -= text.length + 1;
  }
  return { prior: [summary, ...prior.reverse()].filter(Boolean).join("\n"), fresh: fresh.reverse().join("\n") };
}

function parseVerdict(text: string): Verdict | undefined {
  try {
    const { status, summary, waitSeconds } = JSON.parse(text.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1"));
    const line = typeof summary === "string" ? summary.replace(/\s+/g, " ").trim() : "";
    if (!line || (status !== "done" && status !== "blocked" && status !== "continue")) return;
    if (waitSeconds === undefined) return { status, summary: line };
    if (status !== "continue" || !Number.isInteger(waitSeconds) || waitSeconds < 1) return;
    return { status, summary: line, waitSeconds: Math.min(waitSeconds, MAX_WAIT) };
  } catch {}
}

export async function evaluateGoal(
  pi: ExtensionAPI, ctx: ExtensionContext, goal: Goal, messages: Messages, cancel: AbortSignal,
): Promise<Verdict> {
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(5 * 60_000)]);
  const window = ctx.model?.contextWindow || ctx.getContextUsage()?.contextWindow || 8192;
  const request = prompts.render("judge#request", { objective: goal.objective, summary: goal.summary });
  const used = estimateTokens({ role: "user", content: judgePrompt + request, timestamp: goal.startedAt });
  const tokenBudget = Math.min(16_384, Math.floor(window / 4), window - used - 1024);
  if (tokenBudget <= 0) throw new Error("Objective exceeds the model's context");
  const content = request + "\n" + prompts.render("judge#evidence", evidence(messages, goal, tokenBudget * 4));
  for (const suffix of ["", "\n" + prompts.render("judge#retry")]) {
    const verdict = parseVerdict(await complete(pi, ctx, content + suffix, signal));
    if (verdict) return verdict;
    if (ctx.hasPendingMessages()) break;
  }
  throw new Error("Invalid verdict");
}
