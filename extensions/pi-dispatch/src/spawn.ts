// in-process subagent runner; shares the project's tools/extensions/skills (dispatch excluded)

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
  type InlineExtension,
} from "@earendil-works/pi-coding-agent";
import { formatToolResultText } from "pi-shared-utils/tool-results";
import { emptyUsage, type SubagentLaunch, type SubagentOutcome, type SubagentUpdate } from "./types.ts";

const AGENT_ROOT = getAgentDir();
const ACTIVITY_PREVIEW_CHARS = 80;

// SDK sessions don't load Pi's built-in extensions; mirror the CLI so children get MCP via codemode.
// `builtin: true` keeps `-builtin:<name>` in settings authoritative, as it is for the parent.
const BUILTIN_EXTENSIONS: InlineExtension[] = [
  { name: "codemode", factory: createCodemodeExtension(), replaceable: true, builtin: true },
  { name: "tool-search", factory: createToolSearchExtension(), replaceable: true, builtin: true },
  { name: "mcp", factory: createMcpExtension(), replaceable: true, builtin: true },
];

// one spawn: what to run + the task + where + session plumbing
interface SpawnRequest extends SubagentLaunch {
  prompt: string;
  cwd: string;
  sessionPath: string; // on-disk transcript destination
  signal: AbortSignal; // a string reason becomes the child's error
  onUpdate: (u: SubagentUpdate) => void;
}

function trackUsage(session: AgentSession, onUpdate: SpawnRequest["onUpdate"]): void {
  const usage = emptyUsage();
  const head = (s: string) => s.trim().slice(0, ACTIVITY_PREVIEW_CHARS);
  session.subscribe((ev: AgentSessionEvent) => {
    if (ev.type === "tool_execution_start")
      return onUpdate({ activity: head(`${ev.toolName}(${JSON.stringify(ev.args) ?? ""})`) });
    if (ev.type === "message_update" && ev.message.role === "assistant") {
      const text = ev.message.content.map((content) => content.type === "text" ? content.text : "").join("");
      if (text) onUpdate({ activity: head(text) });
      return;
    }
    if (ev.type !== "message_end" || ev.message.role !== "assistant") return;
    usage.inputTokens += ev.message.usage.input;
    usage.outputTokens += ev.message.usage.output;
    usage.cost += ev.message.usage.cost.total;
    onUpdate({ usage: { ...usage } });
  });
}

async function buildSession(req: SpawnRequest): Promise<AgentSession> {
  const loader = new DefaultResourceLoader({
    cwd: req.cwd, agentDir: AGENT_ROOT,
    appendSystemPrompt: req.systemPrompt ? [req.systemPrompt] : [],
    // `tools: []` disables every tool, MCP included -- skip connecting servers nobody can call.
    extensionFactories: req.tools?.length === 0 ? [] : BUILTIN_EXTENSIONS,
  });
  await loader.reload(); // custom loader isn't auto-reloaded.

  const { session } = await createAgentSession({
    cwd: req.cwd, agentDir: AGENT_ROOT,
    model: req.model, thinkingLevel: req.thinkingLevel,
    tools: req.tools,
    excludeTools: ["dispatch"], // anti-recursion
    resourceLoader: loader,
    sessionManager: SessionManager.open(req.sessionPath, undefined, req.cwd), // creates the file if missing
  });
  return session;
}

async function shutdownSession(session: AgentSession): Promise<void> {
  try {
    await session.extensionRunner.emit({ type: "session_shutdown", reason: "quit" });
  } finally {
    session.dispose();
  }
}

export async function spawnSubagent(req: SpawnRequest): Promise<SubagentOutcome> {
  const { signal } = req;
  const cancelled = () => ({ error: formatToolResultText(typeof signal.reason === "string" ? signal.reason : "Cancelled.", "error") });
  let session: AgentSession | undefined;
  let extensionsBound = false;
  const onAbort = () => session?.abort(); // aborts during setup are caught by the check below
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    session = await buildSession(req);
    await session.bindExtensions({ mode: "print" });
    extensionsBound = true;
    if (signal.aborted) return cancelled();

    trackUsage(session, req.onUpdate);
    await session.prompt(req.prompt);

    if (signal.aborted) return cancelled();
    return { output: session.getLastAssistantText() || undefined };
  } catch (err) {
    return signal.aborted ? cancelled() : { error: formatToolResultText(err, "error") };
  } finally {
    signal.removeEventListener("abort", onAbort);
    if (session) {
      if (extensionsBound) await shutdownSession(session);
      else session.dispose();
    }
  }
}
