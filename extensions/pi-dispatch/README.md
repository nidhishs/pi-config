# Pi Dispatch

`pi-dispatch` adds a `dispatch` tool to Pi for delegating self-contained work to isolated child agents. Independent tasks can run in the background (`background: true`) while you keep working; multi-step workflows compose foreground inside Pi's built-in `codemode` tool.

## What It Provides

- A single `dispatch` tool (`exposure: "direct"`) callable directly and from Pi's built-in `codemode` scripts.
- Background execution in the TUI (`background: true`) with a live progress widget and automatic steer-message delivery on completion.
- Foreground execution (`background: false`, default) returning structured output and rolling child token/cost usage into Pi's session totals.
- In-process child `AgentSession`s that inherit the current project context.
- Per-session transcript and plain-text result files under `~/.pi/agent/dispatch/sessions/<session>/`.
- Optional named subagent roles loaded from disk (exposed as a typed enum).
- `/dispatch:steer` and `/dispatch:cancel` for steering and cancelling active runs (`d1`, `d2`, …).

## Tool Parameters & Output

```ts
dispatch({
  task: string,          // 3-6 word label shown in UI and logs
  prompt: string,        // self-contained instructions for the child
  agent?: string,        // optional named agent enum; omit to inherit parent
  background?: boolean,  // TUI only: detach and deliver result when done (default: false)
})
```

When called from `codemode`, `await tools.dispatch(...)` resolves to structured output (including on child failures, so `Promise.all` across parallel runs does not abort siblings):

```ts
{
  id: string,
  status: "completed" | "failed" | "running",
  output?: string,
  error?: string,
  sessionPath: string,
  resultPath?: string,
}
```

Subagents cannot use `dispatch` themselves (`excludeTools: ["dispatch"]`), which prevents recursive fan-out.

## Workflows via `codemode`

Independent tasks call `dispatch` directly with `background: true` (parallel tool calls for `A | B`). For dependent workflows (`A -> B`, `A + B -> C`, branching, or mixing `read`/`bash`/MCP/`models` with subagents), compose `tools.dispatch` inside Pi's built-in `codemode` tool (`background` defaults to `false`):

```js
const [impl, tests] = await Promise.all([
  tools.dispatch({ task: "inspect auth", agent: "explorer", prompt: "Inspect auth implementation. Return file:line findings." }),
  tools.dispatch({ task: "inspect auth tests", agent: "explorer", prompt: "Inspect auth tests. Return file:line findings." }),
]);
if (impl.error || tests.error) return { impl, tests };

const rec = await tools.dispatch({
  task: "recommend auth fix",
  agent: "oracle",
  prompt: `Recommend a fix:\n\nImpl:\n${impl.output}\n\nTests:\n${tests.output}`,
});
return rec.error ?? rec.output ?? "";
```

Because foreground `codemode` workflows hold a QuickJS worker while awaiting subagents that may also call `codemode`, `pi-dispatch` defaults `PI_CODEMODE_MAX_WORKERS` to `8` when unset.

## Named Subagents

Named agents are optional. Define them as Markdown files under:

```text
~/.pi/agent/dispatch/agents/*.md
```

The filename without `.md` is the agent name passed to `dispatch`.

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

## Transcripts & Results

Each session writes transcripts and plain-text outputs under Pi's agent dir:

```text
~/.pi/agent/dispatch/sessions/<session>/<id>-<agent>.jsonl
~/.pi/agent/dispatch/sessions/<session>/<id>-<agent>.result.txt
```

A completed run's full output is written as plain text to `.result.txt`; if display output is truncated, the notice links directly to it.

## Steering & Cancellation

Steer a running subagent mid-flight (`id` can be omitted when only one run is active):

```text
/dispatch:steer [id] <message>
```

Cancel all active runs, or one by id (`d1`, `d2`, …):

```text
/dispatch:cancel [id]
```
