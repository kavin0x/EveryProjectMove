import { gitText } from "../git.ts";
import type { DeletedFile } from "../types.ts";

const COMMIT_LINE = /^([0-9a-f]{7,40})\t(\S+)\t(.*)$/i;

export async function collectDeleted(repoPath: string): Promise<DeletedFile[]> {
  const stdout = await gitText(repoPath, [
    "log",
    "--all",
    "--diff-filter=D",
    "--name-only",
    "--pretty=format:%H%x09%aI%x09%s",
  ]);
  const hits: DeletedFile[] = [];
  let current: { hash: string; authoredAt: string; subject: string } | null = null;
  for (const line of stdout.split("\n")) {
    if (!line) {
      current = null;
      continue;
    }
    const header = line.match(COMMIT_LINE);
    if (header) {
      current = { hash: header[1], authoredAt: header[2], subject: header[3] };
      continue;
    }
    if (current) {
      hits.push({
        id: `deleted:${current.hash}:${line}`,
        path: line,
        hash: current.hash,
        authoredAt: current.authoredAt,
        subject: current.subject,
      });
    }
  }
  return hits;
}
