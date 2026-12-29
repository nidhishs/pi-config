---
name: simplify
description: Implements changes minimally, cleans up bloated diffs, and advises on 80/20 designs. Use when asked to simplify, trim bloat, cut unnecessary abstractions or defensive clutter, or find the simplest 80/20 approach. Not for read-only code reviews.
disable-model-invocation: true
---

# Simplify

Deliver the smallest clear, correct, and maintainable solution that serves the real intent. Optimize for lower concept count and faster comprehension, not fewer lines at any cost.

- **Implement:** Build the smallest clear change that meets the request.
- **Cleanup:** A bare invocation targets the current task's local diff (ask if the target is unclear).
- **Design:** Lead with the 80/20 recommendation and what complexity it cuts. Do not edit unless asked.

If nothing gets materially simpler, leave it alone.

## Process

1. **Read in context:** Inspect relevant code, callers, boundaries, and local instructions; never simplify from diff hunks alone. Understand why existing code or checks exist before removing them. Keep edits scoped to the requested path or diff, searching wider only to trace callers or verify reuse.
2. **Fix at the owning layer:** Identify what drives most of the complexity and address the layer that owns the rule rather than layering special cases on symptoms.
3. **Follow the ladder:** Drop unrequested work -> reuse local code -> stdlib or platform primitives -> existing dependency that fits -> minimal custom code. Between equally simple options, pick the one correct on edge cases.
4. **Cut to the core:** Delete superseded code, favor one clean general policy over stacked edge-case branches, and rewrite a tangled draft cleanly instead of layering patches. Match surrounding conventions and favor flat control flow.
5. **Verify minimally:** Match the repository's testing posture; do not invent suites where none exist. Where tests belong, prefer minimal behavioral checks over mocking internals.

## Gotchas

- **No complexity relocation:** Splitting one flow across files or dummy helpers with glue to lower local line count is not simplification; split only by distinct responsibility.
- **No unearned machinery:** Avoid thin wrappers, single-implementation abstractions, speculative config, impossible-state guards, and ceremony over existing platform or repo shapes. Keep an abstraction only when it isolates a real boundary (public API, domain, validation, lifecycle, or IO).
- **No line-count traps:** Do not hardcode what should stay general, compress readable logic into clever one-liners, or trim without removing real cognitive or maintenance cost.
- **Never cut guarantees silently:** Keep explicit requirements, public and compatibility contracts, and safety boundaries (trust-boundary validation, security, data-loss protection, actionable errors). If dropping supported behavior would cut most of the complexity, propose it and confirm first. Never weaken existing tests to pass.

## Delegation

Keep small, local changes single-agent. For tangled, multi-file, or same-session cleanup passes, invoking this skill authorizes bounded, read-only subtasks when supported (a fresh-eyes audit given the target code or diff and original intent, not your defense of it, and reuse lookup if needed). Verify findings against the code and own all edits and checks.

## Response

After edits, briefly state what got simpler, what you verified, and any real trade-off (or confirm nothing needed simplifying).
