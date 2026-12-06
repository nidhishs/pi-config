// Role catalog: loads ~/.pi/agent/dispatch/agents/*.md and resolves launch specs.

import { getAgentDir, parseFrontmatter, type CreateAgentSessionOptions, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
const AGENTS_DIR = join(getAgentDir(), "dispatch", "agents");

interface AgentDef {
  description: string;
  model?: string;
  tools?: string[];
  thinking?: (typeof THINKING_LEVELS)[number];
  systemPrompt: string;
}

export interface AgentSpec {
  model: NonNullable<CreateAgentSessionOptions["model"]>;
  thinkingLevel?: CreateAgentSessionOptions["thinkingLevel"];
  tools?: CreateAgentSessionOptions["tools"];
  systemPrompt?: string;
}

function loadAgentDefs(): Record<string, AgentDef> {
  const defs: Record<string, AgentDef> = {};
  let files: string[] = [];
  try { files = readdirSync(AGENTS_DIR); } catch { /* agents are optional */ }

  for (const file of files.filter((f) => f.endsWith(".md"))) {
    const name = file.slice(0, -".md".length);
    try {
      const { frontmatter: fm, body } = parseFrontmatter<Partial<AgentDef>>(readFileSync(join(AGENTS_DIR, file), "utf8"));
      if (fm.thinking !== undefined && !THINKING_LEVELS.includes(fm.thinking)) continue;
      if (fm.tools !== undefined && !Array.isArray(fm.tools)) continue;
      defs[name] = {
        description: fm.description ?? name,
        model: fm.model,
        tools: fm.tools,
        thinking: fm.thinking,
        systemPrompt: body.trim(),
      };
    } catch { /* skip unreadable agent */ }
  }
  return defs;
}

const AGENT_DEFS = loadAgentDefs();
export const AGENT_NAMES = Object.keys(AGENT_DEFS);
export const AGENT_LIST = Object.entries(AGENT_DEFS).map(([name, a]) => `${name} (${a.description})`).join(", ") || "none";

export function resolveAgent(name: string | undefined, ctx: ExtensionContext): AgentSpec {
  const def = name === undefined ? undefined : AGENT_DEFS[name];
  if (name !== undefined && !def) throw new Error(`unknown agent "${name}"; available: ${AGENT_LIST}`);
  const model = def?.model
    ? ctx.modelRegistry.getAvailable().find((m) => `${m.provider}/${m.id}` === def.model)
    : ctx.model;
  if (def?.model && !model) throw new Error(`agent "${name}": model "${def.model}" not available.`);
  if (!model) throw new Error("dispatch: no active model to inherit for subagents.");
  return { model, thinkingLevel: def?.thinking, tools: def?.tools, systemPrompt: def?.systemPrompt };
}
