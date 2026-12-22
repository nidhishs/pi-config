import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir, parseFrontmatter, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type, type Static } from "typebox";
import { Check } from "typebox/value";

const nonBlank = Type.String({ pattern: "\\S" });
const frontmatter = Type.Object({
  description: Type.Optional(Type.String()),
  model: Type.Optional(nonBlank),
  tools: Type.Optional(Type.Array(nonBlank)),
  thinking: Type.Optional(Type.Enum(["off", "minimal", "low", "medium", "high", "xhigh", "max"])),
});

function loadAgents(dir: string) {
  const agents = new Map<string, Static<typeof frontmatter> & { systemPrompt: string }>();
  let files: string[];
  try { files = readdirSync(dir); } catch { return agents; }

  for (const file of files) {
    if (!file.endsWith(".md")) continue;
    try {
      const { frontmatter: meta, body } = parseFrontmatter(readFileSync(join(dir, file), "utf8"));
      if (Check(frontmatter, meta)) agents.set(file.slice(0, -3), { ...meta, systemPrompt: body.trim() });
    } catch { /* skip unreadable agents */ }
  }
  return agents;
}

const agents = loadAgents(join(getAgentDir(), "dispatch", "agents"));
export const AGENT_NAMES = [...agents.keys()];
export const AGENT_LIST = [...agents].map(([id, def]) => `${id} (${def.description ?? id})`).join(", ") || "none";

export type AgentSpec = ReturnType<typeof resolveAgent>;

export function resolveAgent(id: string | undefined, ctx: ExtensionContext) {
  const def = id === undefined ? undefined : agents.get(id);
  if (id !== undefined && !def) throw new Error(`unknown agent "${id}"; available: ${AGENT_LIST}`);
  const model = def?.model
    ? ctx.modelRegistry.getAvailable().find((m) => `${m.provider}/${m.id}` === def.model)
    : ctx.model;
  if (def?.model && !model) throw new Error(`agent "${id}": model "${def.model}" not available.`);
  if (!model) throw new Error("dispatch: no active model to inherit for subagents.");
  return { model, thinkingLevel: def?.thinking, tools: def?.tools, systemPrompt: def?.systemPrompt };
}
