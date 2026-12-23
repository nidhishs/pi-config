import type { AgentBeforeSettleEvent, ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Key, matchesKey } from "@earendil-works/pi-tui";
import { evaluateGoal, goalTurn, type Goal, type Verdict } from "./model.ts";
import { goalCard, goalStatus, goalWidget, renderGoal } from "./ui.ts";

type Result = Verdict | { status: "error"; summary: string };
const immediate = (result: Result) => result.status === "continue" && !result.waitSeconds;

type State =
  | { state: "queued"; goal?: never; request: AbortController }
  | { state: "running"; goal: Goal; detach(): void; request?: AbortController; proposal?: Result }
  | { state: "waiting"; goal: Goal; timer: NodeJS.Timeout; wakeAt: number }
  | { state: "paused"; goal: Goal; pausedAt: number };

export default function (pi: ExtensionAPI) {
  let current: State | undefined;
  let offKey: (() => void) | undefined;
  let interactive = false;

  function transition(ctx: ExtensionContext, next?: State) {
    if (current?.state === "running") current.detach();
    if (current?.state === "waiting") clearTimeout(current.timer);
    if (current && "request" in current) current.request?.abort();
    if (!next) {
      offKey?.();
      offKey = undefined;
    }
    if (current || next) ctx.ui.setWidget("goal", next && goalWidget(next));
    current = next;
  }

  const pause = (ctx: ExtensionContext, goal: Goal) => transition(ctx, { state: "paused", goal, pausedAt: Date.now() });

  function unset(ctx: ExtensionContext) {
    if (current?.goal) pi.appendEntry("goal-card", goalCard(current.goal, "unset"));
    transition(ctx);
  }

  pi.on("session_tree", (_, ctx) => transition(ctx));
  pi.on("session_shutdown", (_, ctx) => transition(ctx));
  pi.registerEntryRenderer("goal-card", renderGoal);
  pi.registerCommand("goal", {
    description: "Show the active goal and latest progress.",
    handler: async (_, ctx) => ctx.ui.notify(goalStatus(current)),
  });
  pi.registerCommand("goal:unset", {
    description: "Stop and clear the active goal.",
    async handler(_, ctx) {
      if (!current) return ctx.ui.notify("goal • none");
      if (current.state === "running") ctx.abort();
      unset(ctx);
    },
  });
  pi.registerCommand("goal:set", {
    description: "Start or replace a goal (/goal:set <objective>).",
    async handler(args, ctx) {
      const objective = args.trim();
      if (ctx.mode !== "tui" || !ctx.model) return ctx.ui.notify("Select a model in the interactive TUI.", "warning");
      if (!objective) return ctx.ui.notify("Usage: /goal:set <objective>", "warning");
      unset(ctx);
      offKey = ctx.ui.onTerminalInput(data => {
        if (!matchesKey(data, Key.escape)) return undefined;
        if (current?.state === "queued") transition(ctx);
        else if (current?.state === "waiting") pause(ctx, current.goal);
        else if (current?.state === "running") {
          current.proposal = undefined;
          current.request?.abort();
        }
        return undefined;
      });
      if (!ctx.isIdle()) {
        const request = new AbortController();
        transition(ctx, { state: "queued", request });
        while (!ctx.isIdle()) {
          await ctx.waitForIdle();
          if (request.signal.aborted) return;
        }
      }
      const goal = { objective, startedAt: Date.now(), summary: "" };
      pi.appendEntry("goal-card", goalCard(goal, "start"));
      pi.sendMessage(start(ctx, goal, []), { triggerTurn: true });
    },
  });

  // Only input carries source; wait for delivery because extensions can handle it.
  pi.on("input", ({ source, streamingBehavior }, ctx) => {
    interactive = !streamingBehavior && source === "interactive";
    if (current?.state !== "running" || !current.request) return;
    const { request } = current;
    // Pi enqueues steering only after input hooks return. Don't cancel for handled input.
    setImmediate(() => {
      if (current?.state === "running" && current.request === request && ctx.hasPendingMessages()) request.abort();
    });
  });
  pi.on("before_agent_start", ({ messageType }, ctx) => {
    if (!interactive || messageType !== "user") return;
    interactive = false;
    if (current?.state === "waiting" || current?.state === "paused") return { message: start(ctx, current.goal) };
  });

  function start(ctx: ExtensionContext, goal: Goal, messages = ctx.sessionManager.buildSessionProjection().messages) {
    // Pi builds context previews just for having this hook installed.
    const detach = pi.on("agent_before_settle", check);
    transition(ctx, { state: "running", goal, detach });
    return goalTurn(goal, messages);
  }

  async function check(event: AgentBeforeSettleEvent, ctx: ExtensionContext) {
    if (current?.state !== "running" || event.outcome !== "completed") return;
    if (event.continue || event.context.pendingMessages.length) return;
    current.request = new AbortController();
    const { goal, request } = current;
    const messages = event.context.contextMessages;
    const result = await evaluateGoal(pi, ctx, goal, messages, request.signal).catch(error => ({
      status: "error" as const, summary: `Goal check failed: ${error instanceof Error ? error.message : error}`,
    }));
    if (current?.state !== "running" || current.request !== request) return;
    current.request = undefined;
    if (request.signal.aborted || ctx.hasPendingMessages()) return;
    current.proposal = result;
    if (!immediate(result)) return;
    const turn = goalTurn({ ...goal, summary: result.summary }, messages);
    return { entries: [...event.entries, { type: "custom_message" as const, ...turn }], continue: true };
  }

  // Another handler can replace our draft, or Pi can save it without running it.
  pi.on("agent_start", (_, { sessionManager }) => {
    if (current?.state !== "running") return;
    const { proposal } = current;
    current.proposal = undefined;
    if (!proposal || !immediate(proposal)) return;
    let entry = sessionManager.getLeafEntry();
    while (entry && entry.type !== "message") {
      if (entry.type === "custom_message" && entry.customType === "goal-turn") {
        current.goal.summary = proposal.summary;
        return;
      }
      entry = entry.parentId ? sessionManager.getEntry(entry.parentId) : undefined;
    }
  });
  pi.on("agent_settled", ({ aborted }, ctx) => {
    if (current?.state !== "running") return;
    const { goal, proposal } = current;
    const result: Result = !proposal || aborted || immediate(proposal) ? { status: "error", summary: "Interrupted" } : proposal;
    if (result.status !== "error") goal.summary = result.summary;
    if (result.status === "continue" && result.waitSeconds) {
      const ms = result.waitSeconds * 1000;
      const timer = setTimeout(() => {
        if (!ctx.isIdle() || ctx.hasPendingMessages()) return pause(ctx, goal);
        pi.sendMessage(start(ctx, goal), { triggerTurn: true });
      }, ms);
      return transition(ctx, { state: "waiting", goal, timer, wakeAt: Date.now() + ms });
    }
    const done = result.status === "done";
    pi.appendEntry("goal-card", goalCard(goal, done ? "done" : "paused", result.summary));
    done ? transition(ctx) : pause(ctx, goal);
  });
}
