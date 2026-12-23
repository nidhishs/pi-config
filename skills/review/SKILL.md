---
name: review
description: Reviews code changes, commits, branches, or pull requests for intent fidelity, correctness, silent failures, simplicity, and test honesty. Use when reviewing a diff, PR, or agent-written code, or auditing changes before merge. Not for implementing fixes or refactoring.
disable-model-invocation: true
---

# Code Review

Review changes to protect correctness, simplicity, and intent density: every line should reflect a deliberate decision; cut model defaults and speculative bloat. Judge the code against its intended behavior and project constraints, even if you would have written it differently.

Keep reviews read-only by default. Never edit files, switch branches, mutate git state, or post PR comments unless explicitly asked.

## Understand Before Judging

If no target is specified, review the working tree (including untracked files), or the current branch against its merge-base if the tree is clean.

Never review from diff hunks alone. Read the full modified files, trace affected callers, trust boundaries, and nearby reusable helpers, and run or inspect available tests and checks when safe without mutating state. Before judging the code, summarize what the change does in one sentence; if the intent is ambiguous, state your assumption. Call out oversized or tangled diffs upfront before reviewing line by line.

## What to Look For

Prioritize deletions and correctness over polish. Use these tables to spot failure modes that linters miss and coding agents often introduce; never invent findings just to fill rows.

### Intent and Contract

| Failure Mode | Signal | Do Not Flag When |
|---|---|---|
| Default Substitution | Swaps a generic default onto the line that carries the core requirement or deliberate user choice. | The default matches the request and local conventions. |
| Silent Contract Shift | A refactor or narrow fix alters exported signatures, return shapes, defaults, status codes, or error behavior. | The change is internal with all callers updated, or requested in the spec. |
| Scope Creep and Drive-By Tidying | Unrequested features, extra flags, unrelated renames, formatting churn, or structural refactors mixed into behavioral changes. | A small, safe cleanup directly shrinks or clarifies the requested change. |

### Correctness and Boundaries

| Failure Mode | Signal | Do Not Flag When |
|---|---|---|
| Silent Failures and Unjustified Fallbacks | Suppressed errors (empty or broad handlers, unchecked error returns, null-propagating chains hiding broken invariants), silent fallback values, or mock/stub paths left in production code. | Absence or fallback is an explicit domain contract that is documented or tested. |
| Happy-Path and Async Edge Bugs | Unhandled boundary states (empty, null, extremes, off-by-ones), unawaited or unjoined async work, race conditions, non-idempotent retries, or partial-failure state corruption. | Callers, schemas, or types provably exclude the state. |
| Trust-Boundary Gaps | Untrusted input reaching sensitive sinks (such as queries, commands, paths, rendering, or deserialization) without boundary validation; missing auth or tenant isolation; exposed secrets; error paths failing open. | Validation or authorization is already enforced upstream at the real entry boundary. |
| API or Caller Mismatch | Non-existent library methods or options, misused APIs, ignored caches or lifecycle hooks, or broken callers outside the diff. | Verified against installed types, library source, or callers. |

### Simplicity and Intent Density

| Failure Mode | Signal | Do Not Flag When |
|---|---|---|
| Shallow Abstractions | Pass-through wrappers, one-implementation interfaces or factories, speculative config, or indirection costing as much to read as the code it hides. | The boundary isolates a real public API, IO seam, validation layer, or lifecycle concern. |
| Reinvented Helpers | Reimplementing a helper, client, or parallel type hierarchy that already exists nearby or in the standard library. | Reusing the existing helper would couple unrelated domains or distort its contract. |
| Impossible-State Defensive Clutter | Redundant null, type, or error guards for internal states already guaranteed by types or construction. | The guard sits at a real trust, serialization, FFI, or untyped boundary. |
| Dead Code and Greenfield Compat Shims | Unused new helpers or types, orphaned files, zero-caller deprecation wrappers in new code, commented-out old code, or unfinished stubs in finished paths. | A public library contract requires backward compatibility. |
| Complexity Relocation | Refactors that move code without lowering concept count, feature-specific branches bolted onto shared modules, or one simple flow scattered across tiny files. | Splitting separates genuinely distinct responsibilities with simpler boundaries. |
| Stale or Restating Comments | Comments narrating obvious code instead of non-obvious invariants, or docstrings left out of sync with edited behavior. | The comment captures a real constraint, trade-off, or external spec reference. |

### Test Honesty

| Failure Mode | Signal | Do Not Flag When |
|---|---|---|
| Test Theater and Weakened Checks | Existing tests weakened, deleted, or rewritten to pass; skipped or disabled tests; zero-assertion tests; timed sleeps masking async flakiness; missing failure-path coverage (check whether inverting a core new condition breaks a test). | Existing tests update for an intentional, spec-backed behavior change, or trivial plumbing with no logic is left untested. |
| Implementation-Coupled Tests | Tests asserting how the code is built instead of observable behavior: mocking internal collaborators or the unit under test, asserting private call counts or internal state, or breaking on harmless refactors. | The interaction itself is the contract, such as an external IO boundary, audit or telemetry emission, or retry policy. |

## Verify and Cut Noise

Treat every candidate finding as a hypothesis and try to disprove it against the source, callers, types, guards, and tests before reporting.

- Verify every claim against actual code, callers, or library definitions instead of inferring behavior. Cite `file:line`, the realistic trigger, and the concrete impact; put unresolvable ambiguities under `Open Questions`.
- Check your own suggested fix or deletion before proposing it, making sure it preserves callers, public exports, and required guarantees.
- Collapse overlapping findings and repeated symptoms into one finding at the shared root cause.
- Report an issue only if a careful engineer who knew about it would fix or delete it. Reserve `Blockers` for wrong behavior, silent failures, security or data-loss risks, broken contracts, or dishonest tests, and put complexity or bloat under `Design and Simplifications`. Zero findings is a valid verdict.
- Stay scoped to the diff: ignore pre-existing issues in untouched code unless the diff exposes or worsens a severe defect (label it pre-existing), and skip formatting or style handled by linters.

## Delegation

Keep small, focused diffs single-agent. For non-trivial, multi-file, or high-stakes reviews, invoking this skill authorizes delegating bounded, read-only subtasks when the harness supports subagents. Only the main agent verifies final evidence, deduplicates, and writes the report. Match subtasks to the closest available subagent profile:

- **Recon:** Trace callers, search for duplicated repo helpers, or verify library contracts in parallel, returning concise references so raw searches stay out of main context.
- **Independent Review:** Run 1 to 2 fresh-context passes in parallel, passing only the diff, intent summary, and relevant code context (never the main agent's findings, to avoid anchoring). Split two passes across risk-relevant angles from the four lenses, or use a second independent full read on small, high-stakes diffs. Do not split by file or spawn one pass per failure mode. Synthesize results directly without debate.
- **Disproof:** On high-stakes or ambiguous blockers, run a fresh reasoning pass tasked strictly with trying to refute each candidate against the cited source and callers.

## Response

Keep the tone direct and matter-of-fact, with no praise or filler. Lead with the verdict (`Approve`, `Approve with Suggestions`, or `Request Changes`) and note which checks ran or were skipped. On non-trivial diffs, add one sentence summarizing what the diff does, plus any non-obvious decisions that warrant a closer look. Group findings under `Blockers`, `Design and Simplifications` (always paired with a concrete deletion or smaller alternative), and `Open Questions`, omitting empty sections.
