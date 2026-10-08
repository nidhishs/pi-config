// wires the dispatch tool + /dispatch:cancel: prompt loading, interactive-vs-blocking delivery

import type { AgentToolResult, ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { randomUUID } from "node:crypto";
import { Type } from "typebox";
import { AGENT_LIST } from "./agents.ts";
import { createPromptLoader } from "pi-shared-utils/prompting";
import { formatToolResultText } from "pi-shared-utils/tool-results";
import { dispatchDir, runDispatchCode, snapshot, type Dispatches } from "./runtime.ts";
import { DispatchWidget, renderDispatchCall, renderDispatchCompletion, renderDispatchResult } from "./ui.ts";
import type { Dispatch, DispatchResult } from "./types.ts";

const prompts = createPromptLoader(import.meta.url);
const promptVars = { agents: AGENT_LIST };

const TOOL_DESCRIPTION = prompts.render("tool-description", promptVars);
const PROMPT_SNIPPET = prompts.render("tool-prompt-snippet", promptVars);
const PROMPT_GUIDELINES = prompts.renderList("tool-prompt-guidelines", promptVars);
const TASK_PARAM = prompts.render("tool-param-task-description", promptVars);
const CODE_PARAM = prompts.render("tool-param-code-description", promptVars);

const DISPATCH_RESULT = "dispatch_result"; // customType for the background completion message
const USER_CANCEL = "Cancelled by the user via /dispatch:cancel.";

export default function (pi: ExtensionAPI) {
  const dispatches: Dispatches = new Map();
  const widget = new DispatchWidget(dispatches);

  pi.registerMessageRenderer(DISPATCH_RESULT, renderDispatchCompletion);
  pi.on("session_shutdown", () => {
    widget.dispose();
    for (const d of dispatches.values()) d.controller.abort();
  });

  // interactive: background once a child starts, deliver via steer message; non-interactive: block and return inline
  async function dispatch(
    ctx: ExtensionContext, task: string, code: string, signal: AbortSignal | undefined,
  ): Promise<AgentToolResult<DispatchResult>> {
    const dispatchId = randomUUID();
    const id = dispatchId.slice(0, 8);
    const interactive = ctx.mode === "tui";
    const d: Dispatch = { dispatchId, task, code, startedAt: Date.now(), subagents: [], controller: new AbortController() };
    // the turn's abort signal applies until the dispatch goes to the background
    const onTurnAbort = () => d.controller.abort();
    signal?.addEventListener("abort", onTurnAbort, { once: true });
    if (signal?.aborted) onTurnAbort();
    dispatches.set(dispatchId, d);

    let childStarted!: () => void;
    const firstChild = new Promise<void>((resolve) => { childStarted = resolve; });
    const done = runDispatchCode(d, ctx, childStarted)
      .catch((err) => { d.error = formatToolResultText(err, "error"); return d.error; })
      .finally(() => {
        signal?.removeEventListener("abort", onTurnAbort);
        d.finishedAt = Date.now();
        dispatches.delete(dispatchId);
      });

    const result = (text: string): AgentToolResult<DispatchResult> =>
      ({ content: [{ type: "text" as const, text }], details: snapshot(d), isError: !!d.error });
    const dispatchResult = (content: string) => prompts.render("event-dispatch-result", { id, content });

    if (!interactive) return result(dispatchResult(await done));
    // anything that ends before a child starts (syntax error, unknown agent, no dp.run) returns inline
    const early = await Promise.race([done, firstChild]);
    if (typeof early === "string") return result(dispatchResult(early));

    signal?.removeEventListener("abort", onTurnAbort); // background dispatches outlive the turn
    widget.mount(ctx.ui);
    void done.then((text) => pi.sendMessage(
      { customType: DISPATCH_RESULT, content: dispatchResult(text), display: true, details: snapshot(d) },
      { deliverAs: "steer", triggerTurn: true },
    )).catch(() => {/* dispatch outlived the runtime (reload/shutdown): sendMessage throws, nothing to deliver to */});
    return result(prompts.render("event-dispatch-started", { id, task, transcriptDir: dispatchDir(dispatchId) }));
  }

  pi.registerTool({
    name: "dispatch",
    label: "dispatch",
    description: TOOL_DESCRIPTION,
    promptSnippet: PROMPT_SNIPPET,
    promptGuidelines: PROMPT_GUIDELINES,
    exposure: "model-only", // orchestrates children; codemode scripts must not start dispatches
    parameters: Type.Object({
      task: Type.String({ description: TASK_PARAM }),
      code: Type.String({ description: CODE_PARAM }),
    }),
    renderCall: renderDispatchCall,
    renderResult: renderDispatchResult,
    execute: (_toolCallId, { task, code }, signal, _onUpdate, ctx) => dispatch(ctx, task, code, signal),
  });

  pi.registerCommand("dispatch:cancel", {
    description: "Cancel specific background dispatches or subagents (/dispatch:cancel [id]).",
    handler: async (args: string, ctx) => {
      const target = args.trim();
      let cancelled = 0;
      for (const d of dispatches.values()) {
        if (!target || d.dispatchId.startsWith(target)) { d.controller.abort(USER_CANCEL); cancelled++; continue; }
        for (const s of d.subagents)
          if (!s.finishedAt && s.id.startsWith(target)) { s.controller.abort(USER_CANCEL); cancelled++; }
      }
      ctx.ui.notify(`dispatch: cancelled ${cancelled} dispatch(es)/subagent(s)`, target && !cancelled ? "warning" : "info");
    },
  });
}
