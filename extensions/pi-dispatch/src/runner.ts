// Child execution: runs one isolated in-process AgentSession with live telemetry, steer, and abort.

import type { Usage } from "@earendil-works/pi-ai";
import {
  createAgentSession,
  createCodemodeExtension,
  createMcpExtension,
  createToolSearchExtension,
  DefaultResourceLoader,
  getAgentDir,
  SessionManager,
  type AgentSession,
  type AgentSessionEvent,
  type ExtensionContext,
  type InlineExtension,
} from "@earendil-works/pi-coding-agent";
import { formatToolResultText } from "pi-shared-utils/tool-results";
import { resolveAgent, type AgentSpec } from "./agents.ts";

const AGENT_ROOT = getAgentDir();
const ACTIVITY_PREVIEW_CHARS = 80;

// SDK sessions don't load Pi's built-in extensions; mirror the CLI so children get MCP via codemode.
// `builtin: true` keeps `-builtin:<name>` in settings authoritative, as it is for the parent.
const BUILTIN_EXTENSIONS: InlineExtension[] = [
  { name: "codemode", factory: createCodemodeExtension(), replaceable: true, builtin: true },
  { name: "tool-search", factory: createToolSearchExtension(), replaceable: true, builtin: true },
  { name: "mcp", factory: createMcpExtension(), replaceable: true, builtin: true },
];

export interface RunOutcome {
  output?: string;
  error?: string;
}

export interface RunSummary {
  id: string;
  task: string;
  agent: string;
  startedAt: number;
  finishedAt?: number;
  error?: string;
  usage: Usage;
  sessionPath: string;
}

export interface Run extends RunSummary {
  activity?: string;
  done: Promise<RunOutcome>;
  steer: (message: string) => Promise<string | undefined>; // error reason, or undefined on success
  abort: (reason?: string) => void;
}

export interface StartRunRequest {
  id: string;
  task: string;
  prompt: string;
  agent?: string;
  sessionPath: string;
  signal?: AbortSignal; // omit for background runs so they outlive the calling turn
  ctx: ExtensionContext;
}

const head = (s: string) => s.trim().slice(0, ACTIVITY_PREVIEW_CHARS);

const emptyUsage = (): Usage => ({
  input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
});

function addUsage(acc: Usage, u: Usage): void {
  acc.input += u.input;
  acc.output += u.output;
  acc.cacheRead += u.cacheRead;
  acc.cacheWrite += u.cacheWrite;
  if (u.cacheWrite1h !== undefined) acc.cacheWrite1h = (acc.cacheWrite1h ?? 0) + u.cacheWrite1h;
  if (u.reasoning !== undefined) acc.reasoning = (acc.reasoning ?? 0) + u.reasoning;
  acc.totalTokens += u.totalTokens;
  acc.cost.input += u.cost.input;
  acc.cost.output += u.cost.output;
  acc.cost.cacheRead += u.cost.cacheRead;
  acc.cost.cacheWrite += u.cost.cacheWrite;
  acc.cost.total += u.cost.total;
}

export const snapshot = ({ done: _d, steer: _s, abort: _a, activity: _act, ...rest }: Run): RunSummary => ({
  ...rest,
  usage: { ...rest.usage, cost: { ...rest.usage.cost } },
});

async function buildSession(spec: AgentSpec, cwd: string, sessionPath: string): Promise<AgentSession> {
  const loader = new DefaultResourceLoader({
    cwd, agentDir: AGENT_ROOT,
    appendSystemPrompt: spec.systemPrompt ? [spec.systemPrompt] : [],
    // `tools: []` disables every tool, MCP included -- skip connecting servers nobody can call.
    extensionFactories: spec.tools?.length === 0 ? [] : BUILTIN_EXTENSIONS,
  });
  await loader.reload();

  const { session } = await createAgentSession({
    cwd, agentDir: AGENT_ROOT,
    model: spec.model, thinkingLevel: spec.thinkingLevel,
    tools: spec.tools,
    excludeTools: ["dispatch"], // anti-recursion
    resourceLoader: loader,
    sessionManager: SessionManager.open(sessionPath, undefined, cwd),
  });
  return session;
}

export function startRun(req: StartRunRequest): Run {
  if (req.signal?.aborted) throw new Error("Cancelled.");
  const spec = resolveAgent(req.agent, req.ctx); // fail fast before creating session or registering run

  const controller = new AbortController();
  const { signal } = controller;
  const onParentAbort = () => controller.abort(req.signal?.reason ?? "Cancelled.");
  req.signal?.addEventListener("abort", onParentAbort, { once: true });

  let session: AgentSession | undefined;
  let lastError: string | undefined;

  const cancelled = (): RunOutcome => ({
    error: formatToolResultText(typeof signal.reason === "string" ? signal.reason : "Cancelled.", "error"),
  });

  async function execute(): Promise<RunOutcome> {
    let extensionsBound = false;
    const onAbort = () => session?.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      session = await buildSession(spec, req.ctx.cwd, req.sessionPath);
      if (signal.aborted) return cancelled();

      await session.bindExtensions({ mode: "print" });
      extensionsBound = true;
      if (signal.aborted) return cancelled();

      const active = session;
      active.subscribe((ev: AgentSessionEvent) => {
        if (ev.type === "tool_execution_start") {
          run.activity = head(`${ev.toolName}(${JSON.stringify(ev.args) ?? ""})`);
        } else if (ev.type === "message_update" && ev.message.role === "assistant") {
          const text = ev.message.content.map((c) => c.type === "text" ? c.text : "").join("");
          if (text) run.activity = head(text);
        } else if (ev.type === "message_end") {
          const u = ev.message.role === "assistant" ? ev.message.usage
            : ev.message.role === "toolResult" ? ev.message.usage : undefined;
          if (ev.message.role === "assistant") {
            lastError = ev.message.stopReason === "error" ? (ev.message.errorMessage ?? "Model request failed.") : undefined;
          }
          if (u) addUsage(run.usage, u);
        }
      });

      await active.prompt(req.prompt);

      if (signal.aborted) return cancelled();
      if (lastError) return { error: formatToolResultText(lastError, "error") };
      return { output: active.getLastAssistantText() || undefined };
    } catch (err) {
      return signal.aborted ? cancelled() : { error: formatToolResultText(err, "error") };
    } finally {
      req.signal?.removeEventListener("abort", onParentAbort);
      signal.removeEventListener("abort", onAbort);
      if (session) {
        try { if (extensionsBound) await session.extensionRunner.emit({ type: "session_shutdown", reason: "quit" }); }
        finally { session.dispose(); }
      }
    }
  }

  const run: Run = {
    id: req.id,
    task: req.task,
    agent: req.agent ?? "agent",
    startedAt: Date.now(),
    usage: emptyUsage(),
    sessionPath: req.sessionPath,
    abort: (reason) => controller.abort(reason),
    async steer(message) {
      if (signal.aborted) return "cancelled";
      if (!session) return "still starting; retry shortly";
      if (!session.isStreaming) return "already finished";
      try {
        await session.sendUserMessage(message, { deliverAs: "steer", expandPromptTemplates: false });
        run.activity = head(`↪ ${message}`);
        return undefined;
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    done: execute().then((out) => {
      run.finishedAt = Date.now();
      run.error = out.error;
      return out;
    }),
  };

  return run;
}
