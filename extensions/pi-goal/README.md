# Pi Goal

`pi-goal` gives Pi an outcome in the interactive TUI so it keeps working, or checks back on a schedule, until the goal is verified:

- `/goal:set Match src/attn.py to ref/attn.py within 1e-5 and verify with pytest tests/test_parity.py`
- `/goal:set Run up to 10 experiments from program.md. Stop below 0.3 validation loss. Log each result.`
- `/goal:set Check logs/train.log every 10 minutes until training finishes or NaNs appear. Report the outcome.`

Pi keeps its normal tools, system prompt, and compaction behavior, and the extension adds no tools. After each completed turn, the active model reviews the conversation (your messages, tool and `!` bash outputs, compaction summaries, and visible extension reports) and decides whether the goal is done, needs more work, should check back later, or needs to pause. Those judge calls count toward session token and cost totals under `goal_judge`.

## Writing Objectives

Objectives are plain text: a one-liner, a pasted specification, or a file path for Pi to read. There is no turn, time, or cost limit, so include concrete stopping criteria. Otherwise Pi keeps going until your criteria are verified, it hits a blocker, or you stop it.

Normal steering and follow-up messages refine the active goal and override conflicting parts when you explicitly change scope. Use `/goal:set` to replace the goal with a new one.

For monitoring tasks like training logs or CI, state how often to check and what ends the watch. Monitoring is best effort. Pi checks once and schedules the next wake so it does not sit in a shell sleep loop. If Pi is busy when a timer fires, the goal pauses so it does not interrupt the other work.

## Live Progress & Controls

An active goal appears in a single-line widget above the editor showing queued status, live elapsed time, a scheduled countdown, or a frozen pause time. Milestone cards (`started`, `done`, `paused`, `unset`) appear inline in chat. Press `Ctrl+O` to expand a card's objective or judge verdict.

| Action | Effect |
| --- | --- |
| `/goal:set <objective>` | Start a goal immediately, or queue it until Pi finishes busy work or compaction (latest request wins; replaces any active goal without aborting the current response). |
| `/goal` | Show current goal state, elapsed time, and latest assessment without adding to conversation history. |
| `/goal:unset` | Cancel a queued start, or stop and clear the active goal. |
| `Escape` | Pause active work, evaluation, or a scheduled check; cancel a queued start. |
| Normal message | Steer active work, resume a paused goal, or bring a scheduled check forward. |

Pi keeps goals in memory only. Running `/reload`, switching sessions, navigating `/tree`, or quitting clears the active goal, and past session history never restarts it.
