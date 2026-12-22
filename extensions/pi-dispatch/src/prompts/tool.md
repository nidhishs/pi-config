## description
Delegate a task to a separate child agent session. Runs in the background and delivers the result when done, or waits and returns it directly inside `codemode` (check `status` before using `output`).

## snippet
Delegate work to another agent

## guidelines
- Invoke `dispatch` only when the user asks to delegate work or use an agent; never invoke it proactively.
- Available `dispatch` agents: {{agents}}. Honor a named request; otherwise choose a listed agent if one fits.
- Call `dispatch` directly for standalone or parallel independent tasks (`A`, `A | B`); use `codemode` (`await tools.dispatch(...)`) when you need the result in the same turn or for dependent workflows (`A -> B`, `A + B -> C`).

## task
Short label for this run (3-6 words), not instructions.

## prompt
The child doesn't see this chat. Include the goal, relevant context, constraints, and what to return.

## agent
Named agent. Omit to use the current model; describe any custom role in `prompt`.
