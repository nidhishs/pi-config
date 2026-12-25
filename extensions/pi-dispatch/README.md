# Pi Dispatch

`pi-dispatch` lets Pi delegate work to isolated child agents when you ask for it. Pi will not spawn subagents proactively—mention `dispatch`, ask to delegate, or name an agent:

- *"Have explorer map out the auth flow."*
- *"Spin off two workers in parallel: one to fix tests, one to update docs."*
- *"Use explorer to inspect auth, then ask oracle to recommend a fix."*

Standalone and parallel requests run in the background in the TUI so you can keep working and results arrive automatically; chained or in-turn workflows wait inline via `codemode`. Child sessions inherit the project context, cannot spawn nested dispatches, and count their token/cost usage toward session totals.

## Named Subagents

Named agents are optional Markdown files under `~/.pi/agent/dispatch/agents/*.md` (filename without `.md` is the agent name):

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

- `description`: shown to the parent model in the available agent list.
- `model`: optional `provider/model-id`; defaults to the current model.
- `tools`: optional tool list. If omitted, the child uses Pi's default tools rather than the parent's active selection. Include `codemode` to reach MCP servers (or `mcp__<server>__*` for a single server); `tools: []` creates a tool-free agent.
- `thinking`: `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, or `max`.

The Markdown body is appended to the child's system prompt. Unreadable files and invalid frontmatter are skipped.

## Live Progress, Controls & Files

Active runs show in a widget above the editor (ID, elapsed time, agent, task, live usage, and a truncated activity preview—previews may contain sensitive data). Click a dispatch call row to expand the prompt sent to the child, click a completion card to expand its report, or press `Ctrl+O` to toggle all.

| Command | Effect |
| --- | --- |
| `/dispatch:steer <id\|*> <message>` | Steer one active run (`d1`, `d2`, …) or `*` for all. |
| `/dispatch:cancel <id\|*>` | Cancel one active run or `*` for all, returning the partial transcript so far. |

Both commands tab-complete active run IDs and `*`.

Per-session transcripts and full text outputs are saved under `~/.pi/agent/dispatch/sessions/<session>/` (`<id>-<agent>.jsonl` and `.result.txt`). Truncated display outputs link to `.result.txt`.
