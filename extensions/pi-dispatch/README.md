# Pi Dispatch

`pi-dispatch` adds a `dispatch` tool to Pi for delegating self-contained work to child agents. It is useful when work can be parallelized, isolated, or would otherwise flood the parent agent's context.

## What It Provides

- A `dispatch` tool that runs model-authored JavaScript orchestration code in a QuickJS sandbox ([`@earendil-works/pi-codemode`](https://www.npmjs.com/package/@earendil-works/pi-codemode)).
- An async `dp` API for starting, joining, and cancelling subagents.
- In-process child `AgentSession`s that inherit the current project context.
- Per-subagent transcript files grouped by dispatch id.
- TUI background execution with live progress and a completion message.
- Blocking execution outside the TUI.
- Optional named subagent roles loaded from disk.
- `/dispatch:cancel` for cancelling active dispatches.

## Runtime Behavior

In TUI mode, `dispatch` returns with a dispatch id and transcript directory as soon as the first subagent starts. The dispatch body continues in the background. When it finishes, Pi injects a completion message and can trigger the next turn. Code that ends before starting a subagent (a syntax error, an unknown agent, or no `dp.run` call) returns its result inline instead.

Outside TUI mode, `dispatch` blocks until the orchestration code finishes and returns the result inline.

Subagents cannot use `dispatch` themselves, which prevents recursive fan-out.

## `dp` API

The orchestration code receives a single `dp` object:

```ts
dp.run(prompt: string, agent?: string): Promise<string>
dp.join(id: string): Promise<{ id: string; output?: string; error?: string }>
dp.cancel(id: string): Promise<void>
```

Await every `dp` call:

- `run` starts a child and returns its ID without waiting for completion.
- `join` waits for that child's result. Failed children resolve with `error`; repeated joins return the same result.
- `cancel` requests cancellation of just that child, without stopping the script or its other children. It is a no-op for finished children; join afterwards to wait for cleanup.

Unknown agents or IDs reject the call. Subagents still running when the code exits are cancelled, and the dispatch waits for their cleanup. Without an explicit return, subagent outputs are concatenated in start order.

## Examples

Fan out and converge:

```js
const ids = await Promise.all(
  ["inspect runtime", "inspect UI", "inspect prompts"].map((prompt) => dp.run(prompt)),
);
const results = await Promise.all(ids.map((id) => dp.join(id)));
if (results.some((r) => r.error)) return results;

const finalId = await dp.run(`Explain how the runtime, UI, and prompts fit together:\n${JSON.stringify(results)}`);
const final = await dp.join(finalId);
return final.error ?? final.output ?? "";
```

Sequential handoff:

```js
const first = await dp.run("Find the relevant files for the bug");
const findings = await dp.join(first);
if (findings.error) return findings.error;

const second = await dp.run(`Use these findings to propose a fix:\n${findings.output ?? ""}`);
return await dp.join(second);
```

Race several approaches, cancel the losers, then continue the pipeline:

```js
const ids = await Promise.all(["A", "B", "C"].map((approach) => dp.run(`Try approach ${approach}`)));
let winner;
try {
  winner = await Promise.any(ids.map(async (id) => {
    const result = await dp.join(id);
    if (result.error) throw new Error(result.error);
    return result;
  }));
} finally {
  await Promise.all(ids.filter((id) => id !== winner?.id).map((id) => dp.cancel(id)));
}

const next = await dp.run(`Continue using the winning findings:\n${winner.output ?? ""}`);
return await dp.join(next);
```

## Named Subagents

Named agents are optional. Define them as Markdown files under:

```text
~/.pi/agent/dispatch/agents/*.md
```

The filename without `.md` is the agent name passed to `dp.run(prompt, agent)`.

Example:

```md
---
description: Read-only code search with file:line findings
model: anthropic/claude-sonnet-4-0
tools:
  - read
  - bash
thinking: low
---
You are a read-only explorer. Search the codebase and report concise findings with file:line references. Do not modify files.
```

Supported frontmatter fields:

- `description`: shown to the parent model in the available agent list.
- `model`: optional `provider/model-id`; omitted agents inherit the parent model.
- `tools`: optional tool allowlist; omitted agents inherit all tools except `dispatch`. Children load Pi's built-in `codemode`, `tool_search`, and MCP extensions (unless `tools: []`), so list `codemode` to let an agent reach MCP servers; an entry like `mcp__keenable__*` limits it to one server.
- `thinking`: one of `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`.

The Markdown body is appended to the child agent's system prompt.

## Transcripts

Each dispatch gets a session directory under Pi's agent dir:

```text
~/.pi/agent/dispatch/sessions/<dispatchId>/
```

Each subagent writes a transcript file in this directory. A successful dispatch’s complete result is written to `result.txt` when possible. If a saved result is truncated for display, the notice includes the path to the complete file.

## Cancellation

Cancel all active dispatches:

```text
/dispatch:cancel
```

Cancel one dispatch or one subagent by id (a prefix is enough); a cancelled subagent's `dp.join` resolves with `error`:

```text
/dispatch:cancel <dispatchId | subagentId>
```
