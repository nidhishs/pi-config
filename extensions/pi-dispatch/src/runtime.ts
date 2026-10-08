// Runs model-authored orchestration code in Pi's QuickJS sandbox with async run/join/cancel primitives.

import { CodemodeSandbox, type CodemodeError } from "@earendil-works/pi-codemode";
import { getAgentDir, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { formatToolResultText, formatToolResultValue } from "pi-shared-utils/tool-results";
import { resolveSubagent } from "./agents.ts";
import { spawnSubagent } from "./spawn.ts";
import { emptyUsage, type Dispatch, type DispatchResult, type Subagent, type SubagentOutcome } from "./types.ts";

const DISPATCH_ROOT = join(getAgentDir(), "dispatch", "sessions");
export const dispatchDir = (dispatchId: string) => join(DISPATCH_ROOT, dispatchId);

export type Dispatches = Map<string, Dispatch>; // session-global registry of in-flight dispatches

const SYNTAX_HINT =
  "Hint: Check JavaScript syntax and string escaping; in template literals, escape literal backslashes, backticks, and `${` sequences.";

// serializable snapshot: control handles, promises, and raw child output never enter persisted metadata
export const snapshot = ({ controller: _c, subagents, ...d }: Dispatch): DispatchResult => ({
  ...d, subagents: subagents.map(({ controller: _sc, done: _d, activity: _a, output: _o, ...rest }) => rest),
});

export async function runDispatchCode(d: Dispatch, ctx: ExtensionContext, onChildStart: () => void): Promise<string> {
  function run(prompt: string, agent: string | undefined): string {
    const launch = resolveSubagent(agent, ctx); // invalid agents fail before starting or registering a child
    const id = randomUUID();
    const sessionPath = join(dispatchDir(d.dispatchId), `${agent ?? "agent"}-${id.slice(0, 8)}.jsonl`);
    const controller = new AbortController();
    let sub: Subagent;
    const done = spawnSubagent({
      ...launch, prompt, cwd: ctx.cwd, sessionPath,
      // a child belongs to the dispatch, not the short-lived sandbox call that returns its ID
      signal: AbortSignal.any([d.controller.signal, controller.signal]),
      onUpdate: (u) => { Object.assign(sub, u); },
    })
      .catch((err): SubagentOutcome => ({ error: formatToolResultText(err, "error") }))
      .then((out) => { Object.assign(sub, out, { finishedAt: Date.now() }); return out; });
    sub = { id, startedAt: Date.now(), usage: emptyUsage(), sessionPath, controller, done };
    d.subagents.push(sub);
    onChildStart();
    return id;
  }

  function requireSubagent(id: unknown): Subagent {
    const sub = d.subagents.find((s) => s.id === id);
    if (!sub) throw new Error(`unknown subagent id in this dispatch: ${String(id)}`);
    return sub;
  }

  const sandbox = new CodemodeSandbox({
    timeoutMs: Infinity, // dispatches run for minutes; /dispatch:cancel stops runaway scripts
    memoryLimitBytes: 256 * 1024 * 1024, // same VM limit as Pi's codemode tool
    globals: [
      {
        name: "dp.run", spread: true,
        execute: (args) => {
          const [prompt, agent] = args as unknown[];
          return run(String(prompt), agent == null ? undefined : String(agent));
        },
      },
      {
        name: "dp.join",
        execute: async (id) => {
          const sub = requireSubagent(id);
          return { id: sub.id, ...await sub.done };
        },
      },
      {
        name: "dp.cancel",
        execute: (id) => {
          const sub = requireSubagent(id);
          if (!sub.finishedAt) sub.controller.abort("Cancelled by the dispatch script.");
        },
      },
    ],
  });
  // each execute() runs in its own worker, terminated when the script settles -- nothing to close afterwards
  const result = await sandbox.execute(d.code, { signal: d.controller.signal });
  // the dispatch owns its children: cancel any the script left running and wait for their cleanup
  for (const sub of d.subagents) if (!sub.finishedAt) sub.controller.abort();
  await Promise.allSettled(d.subagents.map((sub) => sub.done));

  if (!result.ok) {
    d.error = formatToolResultText(describeError(result.error), "error");
    return d.error;
  }
  const printed = result.output.flatMap((item) => item.type === "text" ? [item.text] : []);
  const value = result.value === undefined
    ? d.subagents.map((s) => s.output).filter(Boolean).join("\n---\n") // no return: child outputs in start order
    : formatToolResultValue(result.value);
  const text = [...printed, value].filter(Boolean).join("\n\n");

  const resultPath = join(dispatchDir(d.dispatchId), "result.txt");
  try {
    await mkdir(dispatchDir(d.dispatchId), { recursive: true });
    await writeFile(resultPath, text, "utf8");
  } catch {
    return formatToolResultText(text, "success");
  }
  return formatToolResultText(text, "success", resultPath);
}

function describeError(error: CodemodeError): string {
  if (error.kind === "aborted") return "Dispatch cancelled.";
  const text = error.stack ?? error.message; // stack is "Name: message\n    at codemode.js:line:col"
  return error.name === "SyntaxError" ? `${text}\n\n${SYNTAX_HINT}` : text;
}
