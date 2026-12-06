// Pi adapter: wires dispatch tool, foreground/background delivery, .result.txt, and slash commands.

import { StringEnum } from "@earendil-works/pi-ai";
import { getAgentDir, type AgentToolResult, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Type } from "typebox";
import { createPromptLoader } from "pi-shared-utils/prompting";
import { formatToolResultText } from "pi-shared-utils/tool-results";
import { AGENT_LIST, AGENT_NAMES } from "./agents.ts";
import { snapshot, startRun, type Run, type RunOutcome, type RunSummary } from "./runner.ts";
import { DispatchWidget, renderDispatchCall, renderDispatchCompletion, renderDispatchResult } from "./ui.ts";

const prompts = createPromptLoader(import.meta.url);
const PROMPT_GUIDELINES = prompts.renderList("tool-prompt-guidelines", { agents: AGENT_LIST });
const SESSIONS_ROOT = join(getAgentDir(), "dispatch", "sessions");
const DISPATCH_RESULT = "dispatch_result";
const USER_CANCEL = "Cancelled by the user via /dispatch:cancel.";

const agentSchema = AGENT_NAMES.length > 0
  ? StringEnum(AGENT_NAMES, { description: "Optional named agent. Omit to inherit the parent model and tools." })
  : Type.String({ description: "Optional named agent (none configured). Omit to inherit the parent model and tools." });

async function persistOutcome(out: RunOutcome, sessionPath: string): Promise<{ text: string; resultPath?: string }> {
  if (out.error) return { text: out.error };
  const raw = out.output ?? "";
  const resultPath = sessionPath.replace(/\.jsonl$/, ".result.txt");
  try {
    await mkdir(dirname(resultPath), { recursive: true });
    await writeFile(resultPath, raw, "utf8");
    return { text: formatToolResultText(raw, "success", resultPath), resultPath };
  } catch {
    return { text: formatToolResultText(raw, "success") };
  }
}

export default function (pi: ExtensionAPI) {
  // Foreground codemode workflows hold a worker while awaiting subagents that also use codemode.
  if (!process.env.PI_CODEMODE_MAX_WORKERS) process.env.PI_CODEMODE_MAX_WORKERS = "8";

  const sessionDir = join(SESSIONS_ROOT, randomUUID().slice(0, 8));
  const runs = new Map<string, Run>();
  const widget = new DispatchWidget(runs);
  let nextSeq = 1;
  let disposed = false;

  pi.registerMessageRenderer(DISPATCH_RESULT, renderDispatchCompletion);
  pi.on("session_shutdown", () => {
    disposed = true;
    widget.dispose();
    for (const r of runs.values()) r.abort();
  });

  async function dispatch(
    params: { task: string; prompt: string; agent?: string; background?: boolean },
    signal: AbortSignal | undefined,
    ctx: ExtensionContext,
  ): Promise<AgentToolResult<RunSummary>> {
    const background = Boolean(params.background) && ctx.mode === "tui";
    const id = `d${nextSeq}`;
    const agent = params.agent ?? "agent";
    const sessionPath = join(sessionDir, `${id}-${agent}.jsonl`);

    const run = startRun({
      id, task: params.task, prompt: params.prompt, agent: params.agent, sessionPath,
      signal: background ? undefined : signal,
      ctx,
    });
    nextSeq++;
    runs.set(id, run);
    if (ctx.mode === "tui") widget.mount(ctx.ui);

    const settled = run.done.then((out) => { runs.delete(id); return out; });
    const wrapResult = (content: string) => prompts.render("event-dispatch-result", { id, content });

    if (background) {
      void settled.then(async (out) => {
        const { text } = await persistOutcome(out, sessionPath);
        if (disposed) return;
        pi.sendMessage(
          { customType: DISPATCH_RESULT, content: wrapResult(text), display: true, details: snapshot(run) },
          { deliverAs: "steer", triggerTurn: true },
        );
      }).catch(() => {});

      return {
        content: [{ type: "text", text: prompts.render("event-dispatch-started", { id, task: params.task, sessionPath }) }],
        details: snapshot(run),
        structuredContent: { id, status: "running", sessionPath },
      };
    }

    const out = await settled;
    const { text, resultPath } = await persistOutcome(out, sessionPath);
    const hasUsage = run.usage.totalTokens > 0 || run.usage.cost.total > 0;
    return {
      content: [{ type: "text", text: wrapResult(text) }],
      details: snapshot(run),
      structuredContent: {
        id, status: out.error ? "failed" : "completed", sessionPath,
        ...(resultPath !== undefined ? { resultPath } : {}),
        ...(out.output !== undefined ? { output: out.output } : {}),
        ...(out.error !== undefined ? { error: out.error } : {}),
      },
      ...(hasUsage ? { usage: run.usage } : {}),
      ...(out.error ? { isError: true } : {}),
    };
  }

  pi.registerTool({
    name: "dispatch",
    label: "dispatch",
    description: "Delegate a self-contained task to an isolated child agent.",
    promptSnippet: "Delegate a task to an isolated child agent.",
    promptGuidelines: PROMPT_GUIDELINES,
    exposure: "direct",
    parameters: Type.Object({
      task: Type.String({ description: "3-6 word label for the task, shown in the UI and logs." }),
      prompt: Type.String({ description: "Self-contained instructions for the child agent (fresh context, no parent history): include goal, facts, constraints, and expected output." }),
      agent: Type.Optional(agentSchema),
      background: Type.Optional(Type.Boolean({ description: "Run in the background in interactive TUI and deliver the result automatically when done. Default: false." })),
    }),
    outputSchema: Type.Object({
      id: Type.String(),
      status: StringEnum(["completed", "failed", "running"] as const),
      output: Type.Optional(Type.String()),
      error: Type.Optional(Type.String()),
      sessionPath: Type.String(),
      resultPath: Type.Optional(Type.String()),
    }),
    renderCall: renderDispatchCall,
    renderResult: renderDispatchResult,
    execute: (_toolCallId, params, signal, _onUpdate, ctx) => dispatch(params, signal, ctx),
  });

  pi.registerCommand("dispatch:steer", {
    description: "Steer a running subagent (/dispatch:steer [id] <message>).",
    handler: async (args: string, ctx) => {
      const trimmed = args.trim();
      if (!runs.size) return ctx.ui.notify("dispatch: no active runs to steer", "warning");
      if (!trimmed) return ctx.ui.notify("Usage: /dispatch:steer [id] <message>", "warning");

      const split = trimmed.search(/\s/);
      const first = (split === -1 ? trimmed : trimmed.slice(0, split)).toLowerCase();
      const rest = split === -1 ? "" : trimmed.slice(split).trim();

      const matched = runs.get(first);
      const target = matched ?? (runs.size === 1 ? [...runs.values()][0] : undefined);
      const message = matched ? rest : trimmed;
      if (!target) {
        const list = [...runs.values()].map((r) => `${r.id} (${r.agent})`).join(", ");
        return ctx.ui.notify(`dispatch: specify run id (${list})`, "warning");
      }
      if (!message) return ctx.ui.notify("Usage: /dispatch:steer [id] <message>", "warning");

      const err = await target.steer(message);
      ctx.ui.notify(err ? `dispatch: ${target.id}: ${err}` : `dispatch: steered ${target.id} (${target.agent})`, err ? "warning" : "info");
    },
  });

  pi.registerCommand("dispatch:cancel", {
    description: "Cancel active dispatches (/dispatch:cancel [id]).",
    handler: async (args: string, ctx) => {
      const id = args.trim().toLowerCase();
      const targets = id ? [runs.get(id)].filter((r): r is Run => Boolean(r)) : [...runs.values()];
      for (const r of targets) r.abort(USER_CANCEL);
      ctx.ui.notify(`dispatch: cancelled ${targets.length} run(s)`, id && !targets.length ? "warning" : "info");
    },
  });
}
