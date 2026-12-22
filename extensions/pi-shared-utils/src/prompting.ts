import { readFileSync } from "node:fs";

const INTERPOLATION = /\{\{(?:(\w+):)?([\w.-]+)\}\}/g;
const XML_ESCAPE: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

type PromptVars = Record<string, string>;

function interpolate(template: string, vars: PromptVars = {}): string {
  return template.replace(INTERPOLATION, (_match, mode: string | undefined, key: string) => {
    if (!Object.hasOwn(vars, key)) {
      throw new Error(`Missing prompt variable: ${key}`);
    }

    switch (mode ?? "plain") {
      case "plain":
        return vars[key];
      case "xml": // preserve XML prompt envelopes around dynamic values.
        return vars[key].replace(/[&<>"']/g, (char) => XML_ESCAPE[char]);
      default:
        throw new Error(`Unknown prompt interpolation mode: ${mode}`);
    }
  });
}

function extractSection(text: string, section: string): string {
  for (const block of text.split(/^##[ \t]+/m).slice(1)) {
    const nl = block.indexOf("\n");
    const heading = (nl === -1 ? block : block.slice(0, nl)).trim();
    if (heading === section) return (nl === -1 ? "" : block.slice(nl + 1)).trim();
  }
  throw new Error(`Missing prompt section: ${section}`);
}

// render a prompt template file (or its #section heading when file is a URL with a hash).
export function renderPromptFile(file: string | URL, vars: PromptVars = {}): string {
  const raw = readFileSync(file, "utf8").trim();
  const template = file instanceof URL && file.hash
    ? extractSection(raw, decodeURIComponent(file.hash.slice(1)))
    : raw;
  return interpolate(template, vars);
}

interface PromptLoaderOptions {
  dir?: string; // default: "prompts"
  ext?: string; // default: "md"
}

interface PromptLoader {
  resolve(name: string): URL;
  render(name: string, vars?: PromptVars): string;
  renderList(name: string, vars?: PromptVars): string[];
}

// bound to the caller's module via import.meta.url;
// prompts resolve against that module's own prompt directory
export function createPromptLoader(
  baseImportMetaUrl: string | URL,
  options: PromptLoaderOptions = {},
): PromptLoader {
  const dir = options.dir ?? "prompts";
  const ext = options.ext ?? "md";
  const resolve = (name: string): URL => {
    const hash = name.indexOf("#");
    const file = hash === -1 ? name : name.slice(0, hash);
    const section = hash === -1 ? undefined : name.slice(hash + 1);
    if (section === "") throw new Error("Missing prompt section");
    const suffix = section === undefined ? "" : `#${encodeURIComponent(section)}`;
    return new URL(`./${dir}/${file}.${ext}${suffix}`, baseImportMetaUrl);
  };
  const render = (name: string, vars?: PromptVars): string => renderPromptFile(resolve(name), vars);
  const renderList = (name: string, vars?: PromptVars): string[] => render(name, vars)
    .split(/^[-*+][ \t]+/m)
    .map((item) => item.trim())
    .filter(Boolean);

  return { resolve, render, renderList };
}
