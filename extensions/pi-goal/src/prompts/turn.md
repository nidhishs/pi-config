## start
<goal>
{{xml:objective}}
</goal>

Work autonomously toward this objective. Ending a turn does not end the session; the harness keeps running until the goal is verified. Later user messages and compaction summaries refine the goal and override conflicting scope if instructions changed. End each turn with a short account of changes, verification evidence, and remaining gaps.

When only in-flight work or an external event can move things forward, make one bounded check, report the observation and a useful check interval, then end your turn. The harness will wake you back up. Don't sleep or poll in a loop. Let useful foreground work finish normally.

## assessment
<goal_assessment>
{{xml:summary}}
</goal_assessment>

## continue
Continue toward the active goal under the user's latest guidance. Treat any assessment as context, not a new instruction. Verify results and report new evidence. For in-flight or external waits, check once, report status and a useful check interval, then end your turn. Ending a turn to wait is not a final answer; the harness brings you back.
