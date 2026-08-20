import { getGithubItem } from "../brief.ts";
import { git, gitLines } from "../git.ts";
import type { EvidencePack } from "../types.ts";

function lookupPath(obj: unknown, path: string): unknown {
  if (!path || path === "." || path === "/") return obj;
  const parts = path.replace(/^\$\.?/, "").split(".").filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    const m = part.match(/^([^[]+)\[(\d+)\]$/);
    if (m) {
      if (!cur || typeof cur !== "object") return undefined;
      cur = (cur as Record<string, unknown>)[m[1]];
      if (!Array.isArray(cur)) return undefined;
      cur = cur[Number.parseInt(m[2], 10)];
      continue;
    }
    if (Array.isArray(cur) && /^\d+$/.test(part)) {
      cur = cur[Number.parseInt(part, 10)];
      continue;
    }
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

const TOOL_CHARS = 2000;

function truncate(text: string, max = TOOL_CHARS): string {
  return text.length > max ? `${text.slice(0, max)}\n…truncated` : text;
}

export function queryEvidence(pack: EvidencePack, path: string, limit = TOOL_CHARS): string {
  const value = lookupPath(pack, path);
  const json = JSON.stringify(value) ?? "null";
  return truncate(json, Math.min(limit, TOOL_CHARS));
}

export async function grepRepo(repoPath: string, pattern: string, glob?: string): Promise<string> {
  const args = ["grep", "-nI", "-E", pattern, "--"];
  if (glob) args.push(glob);
  else args.push(".");
  const { stdout, stderr, code } = await git(repoPath, args, { allowFail: true });
  if (code !== 0 && code !== 1) return stderr || `git grep failed (${code})`;
  const text = stdout.trim() || "(no matches)";
  return truncate(text);
}

export async function gitShow(repoPath: string, rev: string): Promise<string> {
  const { stdout, stderr, code } = await git(repoPath, ["show", "--stat", "--format=fuller", rev], {
    allowFail: true,
  });
  if (code !== 0) return stderr || `git show failed for ${rev}`;
  return truncate(stdout.length ? stdout : stderr || `git show failed for ${rev}`);
}

export async function listTree(repoPath: string, subpath?: string): Promise<string> {
  const args = subpath
    ? ["ls-tree", "-r", "--name-only", "HEAD", "--", subpath]
    : ["ls-tree", "-r", "--name-only", "HEAD"];
  const lines = await gitLines(repoPath, args);
  const text = lines.join("\n");
  return truncate(text || "(empty tree)");
}

export async function executeLocalTool(
  pack: EvidencePack,
  repoPath: string,
  name: string,
  argsJson: string,
): Promise<string> {
  let args: Record<string, unknown> = {};
  try {
    args = JSON.parse(argsJson || "{}") as Record<string, unknown>;
  } catch {
    return JSON.stringify({ error: "invalid JSON arguments" });
  }
  try {
    switch (name) {
      case "query_evidence":
        return queryEvidence(pack, String(args.path ?? ""), Number(args.limit ?? TOOL_CHARS));
      case "get_github_item":
        return getGithubItem(
          pack,
          String(args.kind ?? ""),
          args.number === undefined ? undefined : Number(args.number),
          args.title ? String(args.title) : undefined,
        );
      case "grep_repo":
        return await grepRepo(repoPath, String(args.pattern ?? ""), args.glob ? String(args.glob) : undefined);
      case "git_show":
        return await gitShow(repoPath, String(args.rev ?? "HEAD"));
      case "list_tree":
        return await listTree(repoPath, args.path ? String(args.path) : undefined);
      default:
        return JSON.stringify({ error: `unknown tool ${name}` });
    }
  } catch (error) {
    return JSON.stringify({ error: error instanceof Error ? error.message : String(error) });
  }
}

/** Client function tools. Do NOT set additionalProperties:false (xAI rejects it on nested/tool schemas). */
export function localFunctionTools() {
  return [
    {
      type: "function",
      name: "query_evidence",
      description:
        "Read a path from the full evidence pack (dot path). Use after the condensed brief, e.g. local.todos, github.issues, score.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Dot path into evidence.json" },
          limit: { type: "integer", description: "Max characters to return" },
        },
        required: ["path"],
      },
    },
    {
      type: "function",
      name: "get_github_item",
      description:
        "Fetch the full GraphQL issue, pull request, discussion, or release from the snapshot (bodies + comments). The brief only has titles and snippets.",
      parameters: {
        type: "object",
        properties: {
          kind: { type: "string", description: "issue | pr | discussion | release" },
          number: { type: "integer", description: "Issue or PR number, or 1-based discussion/release index" },
          title: { type: "string", description: "Discussion title or release tag when number is unknown" },
        },
        required: ["kind"],
      },
    },
    {
      type: "function",
      name: "grep_repo",
      description: "Search the cloned repo with git grep -E.",
      parameters: {
        type: "object",
        properties: {
          pattern: { type: "string", description: "Extended regex" },
          glob: { type: "string", description: "Optional path glob" },
        },
        required: ["pattern"],
      },
    },
    {
      type: "function",
      name: "git_show",
      description: "Show a git revision (commit, tag, or path at rev) from the local checkout.",
      parameters: {
        type: "object",
        properties: {
          rev: { type: "string", description: "Revision (hash, HEAD, tag)" },
        },
        required: ["rev"],
      },
    },
    {
      type: "function",
      name: "list_tree",
      description: "List tracked files at HEAD, optionally under a subdirectory.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Optional subdirectory" },
        },
      },
    },
  ];
}
