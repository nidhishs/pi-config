import type { AssistantMessage, Usage } from "@earendil-works/pi-ai";
import {
  createAgentSession, createCodemodeExtension, createMcpExtension, createToolSearchExtension,
  DefaultResourceLoader, getAgentDir, SessionManager,
  type AgentSession, type AgentSessionEvent, type InlineExtension,
} from "@earendil-works/pi-coding-agent";
import { formatMessage, type TranscriptMessage } from "pi-shared-utils/transcript";
import type { AgentSpec } from "./agents.ts";

// SDK sessions don't load the CLI's built-in extensions automatically.
const BUILTIN_EXTENSIONS: InlineExtension[] = [
  { name: "codemode", factory: createCodemodeExtension(), replaceable: true, builtin: true },
  { name: "tool-search", factory: createToolSearchExtension(), replaceable: true, builtin: true },
  { name: "mcp", factory: createMcpExtension(), replaceable: true, builtin: true },
];

const MAX_ENTRY_BYTES = 4000;

export interface Run {
  info: { id: string; task: string; agent: string; sessionPath: string; startedAt: number };
  signal: AbortSignal;
  session?: AgentSession;
  activity: string;
  usage: Usage;
  lastAssistant?: AssistantMessage;
  abort(reason?: string): void;
}

export function createRun(info: Run["info"], parent?: AbortSignal): Run {
  const controller = new AbortController();
  return {
    info, activity: "",
    signal: parent ? AbortSignal.any([parent, controller.signal]) : controller.signal,
    abort: reason => controller.abort(reason),
    usage: {
      input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
  };
}

export async function execute(run: Run, cwd: string, prompt: string, spec: AgentSpec) {
  const { signal } = run;
  signal.throwIfAborted();
  const session = await openSession(run, cwd, spec);
  const abort = () => session.abort();
  run.session = session;
  try {
    signal.throwIfAborted();
    signal.addEventListener("abort", abort, { once: true });
    session.subscribe(event => {
      observe(run, event);
      if (event.type === "agent_start" && signal.aborted) void session.abort();
    });
    await session.prompt(prompt, { expandPromptTemplates: false });
  } finally {
    signal.removeEventListener("abort", abort);
    await closeSession(session);
  }
  if (signal.aborted) return cancelled(signal, session.messages);
  return answer(run.lastAssistant);
}

function assistantText(message: AssistantMessage) {
  return message.content.filter(block => block.type === "text").map(block => block.text).join("").trim();
}

function answer(last?: AssistantMessage) {
  if (!last) throw new Error("Agent returned no response.");
  if (last.stopReason === "error") throw new Error(last.errorMessage || "Model request failed.");
  if (last.stopReason !== "stop" && last.stopReason !== "length") {
    throw new Error(last.errorMessage || `Agent stopped: ${last.stopReason}`);
  }
  const output = assistantText(last);
  if (last.stopReason === "length") return { output, error: "Output limit reached. Response is incomplete." };
  if (!output) throw new Error("Agent returned no text.");
  return { output };
}

function cancelled(signal: AbortSignal, messages: readonly TranscriptMessage[]) {
  const start = messages.findIndex(m => m.role !== "system");
  const rest = start < 0 ? [] : messages.slice(messages[start].role === "user" ? start + 1 : start);
  const output = rest.map(m => formatMessage(m, MAX_ENTRY_BYTES)).filter(Boolean).join("\n\n");
  if (!output) signal.throwIfAborted();
  return { output, error: typeof signal.reason === "string" ? signal.reason : "Cancelled." };
}

async function openSession(run: Run, cwd: string, spec: AgentSpec) {
  const { signal, info } = run;
  const { model, tools, thinkingLevel, systemPrompt } = spec;
  const agentDir = getAgentDir();
  const resourceLoader = new DefaultResourceLoader({
    cwd, agentDir,
    appendSystemPrompt: systemPrompt ? [systemPrompt] : [],
    extensionFactories: tools?.length === 0 ? [] : BUILTIN_EXTENSIONS,
  });
  await resourceLoader.reload();
  signal.throwIfAborted();

  const { session } = await createAgentSession({
    cwd, agentDir, resourceLoader,
    model, tools, thinkingLevel,
    excludeTools: ["dispatch"],
    sessionManager: SessionManager.open(info.sessionPath, undefined, cwd),
  });

  try {
    signal.throwIfAborted();
    await session.bindExtensions({ mode: "print" });
    return session;
  } catch (error) {
    session.dispose();
    throw error;
  }
}

async function closeSession(session: AgentSession) {
  try {
    await session.extensionRunner.emit({ type: "session_shutdown", reason: "quit" });
  } finally {
    session.dispose();
  }
}

const preview = (text: string) => text.slice(0, 80);

export async function steer(run: Run, message: string) {
  const { session, signal } = run;
  if (signal.aborted) return "cancelled";
  if (!session) return "still starting; retry shortly";
  if (!session.isStreaming) return "already finished";

  try {
    await session.sendUserMessage(message, { deliverAs: "steer", expandPromptTemplates: false });
    run.activity = preview(`↪ ${message}`);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function observe(run: Run, event: AgentSessionEvent) {
  if (event.type === "tool_execution_start") {
    run.activity = preview(`${event.toolName}(${JSON.stringify(event.args) ?? ""})`);
  }
  if (event.type === "message_update" && event.message.role === "assistant") {
    const text = assistantText(event.message);
    if (text) run.activity = preview(text);
  }
  if (event.type !== "message_end") return;

  const { message } = event;
  if (message.role !== "assistant" && message.role !== "toolResult") return;
  if (message.usage) addUsage(run.usage, message.usage);
  if (message.role === "assistant") run.lastAssistant = message;
}

function addUsage(total: Usage, usage: Usage) {
  for (const key of ["input", "output", "cacheRead", "cacheWrite"] as const) {
    total[key] += usage[key];
    total.cost[key] += usage.cost[key];
  }
  for (const key of ["cacheWrite1h", "reasoning"] as const) {
    if (usage[key] !== undefined) total[key] = (total[key] ?? 0) + usage[key];
  }
  total.totalTokens += usage.totalTokens;
  total.cost.total += usage.cost.total;
}
