import { gitLines, gitText } from "../git.ts";
import type { CommitHistory, CommitRecord } from "../types.ts";

const REWRITE_RE =
  /\b(rewrite|rewriting|migrate|migrat(?:ed|ing)|switch(?:ed|ing)? to|replace(?:d|ment)? with|port(?:ed|ing)? to|move(?:d)? from)\b/i;
const LIFE_RE =
  /\b(new job|pausing|stepping away|don't have time|do not have time|archived|abandon|burnout|taking a break|looking for a maintainer|unmaintained)\b/i;

function parseLogLine(line: string): CommitRecord | null {
  const parts = line.split("\t");
  if (parts.length < 5) return null;
  const [hash, authoredAt, authorName, authorEmail, ...subjectParts] = parts;
  return {
    hash,
    authoredAt,
    authorName,
    authorEmail,
    subject: subjectParts.join("\t"),
  };
}

export async function collectCommits(repoPath: string, now = new Date()): Promise<CommitHistory> {
  const lines = await gitLines(repoPath, [
    "log",
    "--all",
    "--date=iso-strict",
    "--format=%H%x09%aI%x09%an%x09%ae%x09%s",
  ]);
  const commits = lines.map(parseLogLine).filter((c): c is CommitRecord => c !== null);
  const last = commits[0] ?? null;
  let stallDays: number | null = null;
  if (last) {
    const lastMs = Date.parse(last.authoredAt);
    if (!Number.isNaN(lastMs)) {
      stallDays = Math.max(0, Math.floor((now.getTime() - lastMs) / 86_400_000));
    }
  }
  let cadenceDays: number | null = null;
  if (commits.length >= 2) {
    const times = commits
      .map((c) => Date.parse(c.authoredAt))
      .filter((t) => !Number.isNaN(t))
      .sort((a, b) => a - b);
    if (times.length >= 2) {
      const span = times[times.length - 1] - times[0];
      cadenceDays = span / (times.length - 1) / 86_400_000;
    }
  }
  return {
    commits,
    lastCommitAt: last?.authoredAt ?? null,
    stallDays,
    cadenceDays,
    rewriteSubjects: commits.filter((c) => REWRITE_RE.test(c.subject)),
    lifeLanguage: commits.filter((c) => LIFE_RE.test(c.subject)),
  };
}

export async function defaultBranchName(repoPath: string): Promise<string> {
  const symbolic = await gitText(repoPath, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const head = symbolic.trim();
  if (head && head !== "HEAD") return head;
  return "main";
}

export { REWRITE_RE, LIFE_RE };
