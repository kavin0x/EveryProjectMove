import { gitLines, gitOk } from "../git.ts";
import type { ReadmeVersion } from "../types.ts";

function titleOf(markdown: string): string | null {
  const line = markdown.split("\n").find((l) => l.trim().startsWith("#"));
  if (!line) return null;
  return line.replace(/^#+\s*/, "").trim() || null;
}

function excerptOf(markdown: string, max = 800): string {
  const trimmed = markdown.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}

export async function collectReadmeVersions(repoPath: string): Promise<ReadmeVersion[]> {
  const files = ["README.md", "README", "readme.md", "Readme.md"];
  const existing: string[] = [];
  for (const path of files) {
    const found = await gitOk(repoPath, ["ls-files", "--", path]);
    if (found?.trim()) existing.push(path);
  }
  if (existing.length === 0) {
    const listed = await gitLines(repoPath, ["ls-files"]);
    for (const path of listed) {
      if (/^readme/i.test(path.split("/").pop() ?? "")) existing.push(path);
    }
  }

  const versions: ReadmeVersion[] = [];
  const seen = new Set<string>();
  for (const path of existing) {
    const log = await gitLines(repoPath, [
      "log",
      "--follow",
      "--date=iso-strict",
      "--format=%H%x09%aI%x09%s",
      "--",
      path,
    ]);
    for (const line of log) {
      const [hash, authoredAt, ...subjectParts] = line.split("\t");
      const key = `${hash}:${path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const blob = await gitOk(repoPath, ["show", `${hash}:${path}`]);
      const body = blob ?? "";
      versions.push({
        hash,
        authoredAt,
        subject: subjectParts.join("\t"),
        path,
        excerpt: excerptOf(body),
        title: titleOf(body),
      });
    }
  }
  versions.sort((a, b) => Date.parse(a.authoredAt) - Date.parse(b.authoredAt));
  return versions;
}
