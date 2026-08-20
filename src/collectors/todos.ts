import { git } from "../git.ts";
import type { TodoHit } from "../types.ts";

const PATTERN = String.raw`TODO|FIXME|\bXXX\b|throw new NotImplementedError|raise NotImplementedError|throw new Error\(['\"]TODO`;

function classify(text: string): TodoHit["kind"] {
  if (/throw new NotImplementedError|raise NotImplementedError/i.test(text)) return "NotImplemented";
  if (/throw new Error\(['"]TODO/i.test(text)) return "TODO_ERROR";
  if (/\bFIXME\b/.test(text)) return "FIXME";
  if (/\bXXX\b/.test(text)) return "XXX";
  return "TODO";
}

export async function collectTodos(repoPath: string): Promise<TodoHit[]> {
  const { stdout, code } = await git(
    repoPath,
    ["grep", "-nI", "-E", PATTERN, "--", "."],
    { allowFail: true },
  );
  const lines = code === 0 || code === 1 ? stdout.split("\n").filter(Boolean) : [];
  const hits: TodoHit[] = [];
  let i = 0;
  for (const line of lines) {
    const match = line.match(/^([^:]+):(\d+):(.*)$/);
    if (!match) continue;
    const path = match[1];
    if (path.startsWith(".git/") || path.includes("node_modules/")) continue;
    const lineNo = Number.parseInt(match[2], 10);
    const text = match[3].trim();
    i += 1;
    hits.push({
      id: `todo:${path}:${lineNo}`,
      path,
      line: lineNo,
      text,
      kind: classify(text),
    });
    void i;
  }
  return hits;
}
