Async JavaScript body, run in a sandbox without Node, filesystem, or network access. Only `dp` is in scope.

```ts
dp.run(prompt: string, agent?: string): Promise<string>
dp.join(id: string): Promise<{ id: string; output?: string; error?: string }>
dp.cancel(id: string): Promise<void>
```

- Await every `dp` call. `await dp.run` starts a child and returns its ID without waiting for completion; `await dp.join(id)` waits for its result. A failed child resolves with `error`.
- `await dp.cancel(id)` requests cancellation of just that child; it is a no-op if already finished. Join afterwards if you need to wait for cleanup. Children still running when the code exits are cancelled automatically.
- Each child starts with its own context window and no parent conversation history. Include all task-specific context in its prompt: goal, relevant facts, constraints, and expected output.
- Write each `dp.run(...)` prompt as a valid JavaScript string expression. In template literals, escape literal backslashes, backticks, and `${` sequences; interpolate only intentionally.

Example:

```js
const ids = await Promise.all([
  dp.run("Inspect auth implementation. Return file:line findings."),
  dp.run("Inspect auth tests. Return file:line findings."),
]);
const results = await Promise.all(ids.map((id) => dp.join(id)));
if (results.some((r) => r.error)) return results;

const finalId = await dp.run(`Summarize into one recommendation:\n${JSON.stringify(results)}`);
const final = await dp.join(finalId);
return final.error ?? final.output ?? "";
```

Return a string or JSON-serializable value for the parent. Without an explicit return, child outputs are concatenated in start order.
