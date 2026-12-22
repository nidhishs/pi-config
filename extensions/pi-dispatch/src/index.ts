import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type, type Static } from "typebox";
import { createPromptLoader } from "pi-shared-utils/prompting";
import { formatToolResultText } from "pi-shared-utils/tool-results";
import { AGENT_LIST, AGENT_NAMES, resolveAgent, type AgentSpec } from "./agents.ts";
import { createRun, execute, steer, type Run } from "./runner.ts";
import { dispatchWidget, renderDispatchCall, renderDispatchCompletion, renderDispatchResult } from "./ui.ts";

const prompts = createPromptLoader(import.meta.url);
const DISPATCH_RESULT = "dispatch_result";

const parameters = Type.Object({
  task: Type.String({ description: prompts.render("tool#task") }),
  prompt: Type.String({ description: prompts.render("tool#prompt") }),
  agent: Type.Optional(Type.String({
    description: prompts.render("tool#agent"),
    ...(AGENT_NAMES.length ? { enum: AGENT_NAMES } : {}),
  })),
});

const tool = {
  name: "dispatch",
  label: "dispatch",
  description: prompts.render("tool#description"),
  promptSnippet: prompts.render("tool#snippet"),
  promptGuidelines: prompts.renderList("tool#guidelines", { agents: AGENT_LIST }),
  exposure: "direct",
  parameters,
  outputSchema: Type.Object({
    id: Type.String(),
    status: Type.Enum(["completed", "failed", "running"], { type: "string" }),
    output: Type.Optional(Type.String()),
    error: Type.Optional(Type.String()),
    sessionPath: Type.String(),
    resultPath: Type.Optional(Type.String()),
  }),
  renderCall: renderDispatchCall,
  renderResult: renderDispatchResult,
} as const;

type Session = { pi: ExtensionAPI; runs: Map<string, Run>; dir: string; nextId: number; closed: boolean };

export default function (pi: ExtensionAPI) {
  // A foreground codemode script holds a worker while its children may need workers too.
  process.env.PI_CODEMODE_MAX_WORKERS ||= "8";
  const dir = join(getAgentDir(), "dispatch", "sessions", randomUUID().slice(0, 8));
  const runs = new Map<string, Run>();
  const nestedCalls = new Set<string>();
  const session = { pi, runs, dir, nextId: 1, closed: false };

  pi.on("tool_execution_start", ({ toolName, toolCallId, parentToolCallId }) => {
    if (toolName === "dispatch" && parentToolCallId) nestedCalls.add(toolCallId);
  });
  pi.on("tool_execution_end", ({ toolCallId }) => {
    nestedCalls.delete(toolCallId);
  });
  pi.on("session_shutdown", (_, ctx) => {
    session.closed = true;
    nestedCalls.clear();
    if (ctx.mode === "tui" && runs.size) ctx.ui.setWidget("dispatch", undefined);
    for (const run of runs.values()) run.abort();
  });
  registerControls(pi, runs);
  pi.registerMessageRenderer(DISPATCH_RESULT, renderDispatchCompletion);
  pi.registerTool({
    ...tool,
    execute: (toolCallId, params, signal, _update, ctx) =>
      dispatch(session, ctx, params, nestedCalls.delete(toolCallId), signal),
  });
}

async function dispatch(
  session: Session, ctx: ExtensionContext, params: Static<typeof parameters>, nested: boolean, signal?: AbortSignal,
) {
  const id = `d${session.nextId++}`;
  const { task, agent = "agent" } = params;
  const sessionPath = join(session.dir, `${id}-${agent}.jsonl`);
  const background = ctx.mode === "tui" && !nested;
  const info = { id, task, agent, sessionPath, startedAt: Date.now() };
  const run = createRun(info, background && !signal?.aborted ? undefined : signal);

  let spec: AgentSpec;
  try {
    run.signal.throwIfAborted();
    spec = resolveAgent(params.agent, ctx);
  } catch (error) {
    return finish(run, { error: formatToolResultText(error, "error") });
  }

  const result = trackRun(session, ctx, run, params.prompt, spec);
  if (!background) return result;
  void deliverBackground(session, run, result).catch(error => {
    if (!session.closed) ctx.ui.notify(`dispatch: ${id}: ${error}`, "error");
  });
  return started(info);
}

function started(info: Run["info"]) {
  const { id, sessionPath, task } = info;
  const text = prompts.render("event-dispatch-started", { id, task });
  return {
    content: [{ type: "text" as const, text }],
    details: { ...info, status: "running" as const },
    structuredContent: { id, sessionPath, status: "running" },
  };
}

async function trackRun(session: Session, ctx: ExtensionContext, run: Run, prompt: string, spec: AgentSpec) {
  const { runs } = session;
  const { id } = run.info;
  runs.set(id, run);
  try {
    if (ctx.mode === "tui" && runs.size === 1) ctx.ui.setWidget("dispatch", dispatchWidget(runs));
    const answer = await execute(run, ctx.cwd, prompt, spec);
    return finish(run, answer);
  } catch (error) {
    return finish(run, { error: formatToolResultText(error, "error") });
  } finally {
    runs.delete(id);
    if (!session.closed && !runs.size && ctx.mode === "tui") ctx.ui.setWidget("dispatch", undefined);
  }
}

async function finish(run: Run, answer: { output?: string; error?: string }) {
  const { output, error } = answer;
  const { info, usage } = run;
  const { id, sessionPath } = info;
  const status = error ? "failed" : "completed";
  const displayStatus = error && run.signal.aborted ? "cancelled" : status;
  const finishedAt = Date.now();
  const resultPath = output && await saveReport(sessionPath, output);
  const report = [error, output && formatToolResultText(output, "success", resultPath)].filter(Boolean).join("\n\n");
  const text = prompts.render("event-dispatch-result", { id, status: displayStatus, content: report });
  const structuredContent: Static<typeof tool.outputSchema> = { id, sessionPath, status, ...answer };
  if (resultPath) structuredContent.resultPath = resultPath;

  return {
    content: [{ type: "text" as const, text }],
    details: { ...info, status: displayStatus, usage, finishedAt } as const,
    structuredContent,
    isError: status === "failed",
    usage: usage.totalTokens || usage.cost.total ? usage : undefined,
  };
}

async function deliverBackground(session: Session, run: Run, result: ReturnType<typeof trackRun>) {
  const { content, details, usage } = await result;
  if (session.closed) return;

  const { pi } = session;
  try {
    pi.sendMessage(
      { customType: DISPATCH_RESULT, content: content[0].text, display: true, details },
      { deliverAs: "steer", triggerTurn: true },
    );
  } finally {
    if (usage && run.lastAssistant && "appendUsage" in pi && typeof pi.appendUsage === "function") {
      const { provider, model } = run.lastAssistant;
      pi.appendUsage({ kind: "subagent", provider, model, usage, note: details.agent });
    }
  }
}

async function saveReport(sessionPath: string, output: string) {
  const path = sessionPath.replace(/\.jsonl$/, ".result.txt");
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, output, "utf8");
    return path;
  } catch {
    // Still return the answer if we couldn't save a copy.
    return undefined;
  }
}

function parseTarget(input: string) {
  const match = input.trim().match(/^(\S+)(?:\s+([\s\S]+))?$/);
  return { target: match?.[1].toLowerCase() ?? "", rest: match?.[2]?.trim() ?? "" };
}

function usageHint(usage: string, runs: ReadonlyMap<string, Run>) {
  const active = [...runs.values()].map(({ info }) => `${info.id} (${info.agent})`).join(", ");
  return active ? `Usage: ${usage} (active: ${active})` : `Usage: ${usage}`;
}

function resolveTargets(target: string, runs: ReadonlyMap<string, Run>, usage: string): { error: string } | { targets: Run[] } {
  if (!target) return { error: usageHint(usage, runs) };
  if (!runs.size) return { error: "dispatch: no active runs" };
  if (target === "*") return { targets: [...runs.values()] };
  const run = runs.get(target);
  return run ? { targets: [run] } : { error: `dispatch: no active run ${target}` };
}

function completeTarget(runs: ReadonlyMap<string, Run>, trail = "") {
  return (prefix: string) => {
    if (!runs.size || /\s/.test(prefix)) return null;
    const query = prefix.toLowerCase();
    const items = [
      ...[...runs.values()].map(({ info }) => ({
        value: `${info.id}${trail}`,
        label: info.id,
        description: `${info.agent} • ${info.task}`,
      })),
      { value: `*${trail}`, label: "*", description: runs.size === 1 ? "all active runs" : `all ${runs.size} active runs` },
    ].filter(({ label }) => label.startsWith(query));
    return items.length ? items : null;
  };
}

export function registerControls(pi: ExtensionAPI, runs: ReadonlyMap<string, Run>) {
  pi.registerCommand("dispatch:steer", {
    description: "Steer an active run by id, or * for all (/dispatch:steer <id|*> <message>).",
    getArgumentCompletions: completeTarget(runs, " "),
    handler: async (args, { ui }) => {
      const usage = "/dispatch:steer <id|*> <message>";
      const { target, rest: message } = parseTarget(args);
      if (!target || !message) return ui.notify(usageHint(usage, runs), "warning");
      const resolved = resolveTargets(target, runs, usage);
      if ("error" in resolved) return ui.notify(resolved.error, "warning");

      const steered: string[] = [];
      for (const run of resolved.targets) {
        const error = await steer(run, message);
        if (error) ui.notify(`dispatch: ${run.info.id}: ${error}`, "warning");
        else steered.push(`${run.info.id} (${run.info.agent})`);
      }
      if (steered.length) ui.notify(`dispatch: steered ${steered.join(", ")}`, "info");
    },
  });

  pi.registerCommand("dispatch:cancel", {
    description: "Cancel an active run by id, or * for all (/dispatch:cancel <id|*>).",
    getArgumentCompletions: completeTarget(runs),
    handler: async (args, { ui }) => {
      const usage = "/dispatch:cancel <id|*>";
      const { target, rest } = parseTarget(args);
      if (rest) return ui.notify(usageHint(usage, runs), "warning");
      const resolved = resolveTargets(target, runs, usage);
      if ("error" in resolved) return ui.notify(resolved.error, "warning");
      for (const run of resolved.targets) run.abort("Cancelled by the user via /dispatch:cancel.");
      ui.notify(`dispatch: cancelled ${resolved.targets.map(({ info }) => info.id).join(", ")}`, "info");
    },
  });
}
