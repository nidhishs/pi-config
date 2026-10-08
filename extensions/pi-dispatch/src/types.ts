// Shared contracts. *Result = serializable data; live records add control handles and are never serialized.

import type { CreateAgentSessionOptions } from "@earendil-works/pi-coding-agent";

export interface SubagentUsage {
  inputTokens: number;
  outputTokens: number;
  cost: number;
}

export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

export const emptyUsage = (): SubagentUsage => ({ inputTokens: 0, outputTokens: 0, cost: 0 });

// one agent def from ~/.pi/agent/dispatch/agents/*.md
export interface SubagentDef {
  description: string;    // shown to the parent model; falls back to the agent name
  model?: string;         // provider/model-id (e.g. anthropic/claude-opus-4-8); omit -> inherit parent
  tools?: string[];       // allowlist; omit -> inherit all (dispatch is always excluded)
  thinking?: (typeof THINKING_LEVELS)[number];
  systemPrompt: string;   // the parent model never sees it; passed directly to child
}

// mirrors SubagentDef but post-resolution: model is a resolved object, not the "provider/id" string.
export interface SubagentLaunch {
  model: NonNullable<CreateAgentSessionOptions["model"]>; // always resolved at the edge
  thinkingLevel?: CreateAgentSessionOptions["thinkingLevel"];
  tools?: CreateAgentSessionOptions["tools"]; // allowlist; absent = all tools
  systemPrompt?: string; // agent body, appended to the child's system prompt
}

// what a child run resolves to; `dp.join` adds its ID for the script
export interface SubagentOutcome {
  output?: string; // neither output nor error set = clean run with no text
  error?: string;
}

// one launched subagent; status is derived: !finishedAt = running, error = failed, else completed
export interface SubagentResult extends SubagentOutcome {
  id: string;
  startedAt: number;
  finishedAt?: number;
  usage: SubagentUsage;
  sessionPath: string;
}

export type SubagentUpdate = Partial<Pick<Subagent, "usage" | "activity">>;

export interface Subagent extends SubagentResult {
  activity?: string; // latest tool call / assistant text
  controller: AbortController; // cancels just this child
  done: Promise<SubagentOutcome>; // reusable by joins and dispatch cleanup
}

// one dispatch -- the tool-result details read by renderers
export interface DispatchResult {
  dispatchId: string;
  task: string;
  code: string;
  startedAt: number;
  finishedAt?: number;
  error?: string; // script/sandbox failure, independent of individual child outcomes
  subagents: SubagentResult[];
}

export interface Dispatch extends Omit<DispatchResult, "subagents"> {
  subagents: Subagent[];
  controller: AbortController; // cancels the script and, through it, every child
}
