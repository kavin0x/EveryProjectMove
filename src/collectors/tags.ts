import { git, gitOk } from "../git.ts";
import type { TagRecord } from "../types.ts";

export async function collectTags(repoPath: string): Promise<TagRecord[]> {
  const { stdout } = await git(
    repoPath,
    ["tag", "-l", "--format=%(refname:short)%09%(objectname:short)%09%(creatordate:iso-strict)%09%(subject)"],
    { allowFail: true },
  );
  const lines = stdout.split("\n").filter(Boolean);
  const tags: TagRecord[] = [];
  for (const line of lines) {
    const [name, hash, taggedAt, ...rest] = line.split("\t");
    let at = taggedAt && taggedAt !== "" ? taggedAt : null;
    if (!at && hash) {
      const fallback = await gitOk(repoPath, ["log", "-1", "--format=%aI", hash]);
      at = fallback?.trim() || null;
    }
    tags.push({
      name,
      hash: hash || "",
      subject: rest.join("\t") || null,
      taggedAt: at,
    });
  }
  return tags;
}
