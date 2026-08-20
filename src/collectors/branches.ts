import { git, gitLines, gitOk, gitText } from "../git.ts";
import type { BranchRecord } from "../types.ts";
import { defaultBranchName } from "./commits.ts";

function shortName(ref: string): string {
  return ref
    .replace(/^\*?\s+/, "")
    .replace(/^remotes\/origin\//, "")
    .replace(/^origin\//, "")
    .trim();
}

export async function collectBranches(repoPath: string): Promise<{
  branches: BranchRecord[];
  defaultBranch: string;
}> {
  const defaultBranch = await defaultBranchName(repoPath);
  const raw = await gitLines(repoPath, ["branch", "-a", "--format=%(refname:short)"]);
  const seen = new Set<string>();
  const branches: BranchRecord[] = [];

  for (const ref of raw) {
    const name = ref.trim();
    if (!name || name.includes("HEAD")) continue;
    const short = shortName(name);
    if (!short || seen.has(short)) continue;
    seen.add(short);
    const isDefault = short === defaultBranch;
    const mergeBase = await gitOk(repoPath, ["merge-base", defaultBranch, name]);
    const tip = await gitOk(repoPath, ["rev-parse", name]);
    const isMerged =
      isDefault ||
      (mergeBase !== null && tip !== null && mergeBase.trim() === tip.trim());
    let aheadCount = 0;
    if (!isMerged) {
      const countOut = await gitOk(repoPath, [
        "rev-list",
        "--count",
        `${defaultBranch}..${name}`,
      ]);
      aheadCount = countOut ? Number.parseInt(countOut.trim(), 10) || 0 : 0;
    }
    const lastSubject = await gitOk(repoPath, ["log", "-1", "--format=%s", name]);
    const tipAuthoredAt = await gitOk(repoPath, ["log", "-1", "--format=%aI", name]);
    branches.push({
      name,
      shortName: short,
      isDefault,
      isMerged,
      aheadCount,
      lastSubject: lastSubject?.trim() || null,
      tipAuthoredAt: tipAuthoredAt?.trim() || null,
    });
  }

  branches.sort((a, b) => a.shortName.localeCompare(b.shortName));
  return { branches, defaultBranch };
}

export async function unmergedFeatureBranches(
  repoPath: string,
  branches: BranchRecord[],
): Promise<BranchRecord[]> {
  void repoPath;
  return branches.filter((b) => !b.isDefault && !b.isMerged && b.aheadCount > 0);
}

export async function showFileAt(repoPath: string, rev: string, path: string): Promise<string | null> {
  const { stdout, code } = await git(repoPath, ["show", `${rev}:${path}`], { allowFail: true });
  return code === 0 ? stdout : null;
}

export async function firstCommitHash(repoPath: string): Promise<string | null> {
  const out = await gitOk(repoPath, ["rev-list", "--max-parents=0", "HEAD"]);
  if (!out) return null;
  return out.trim().split("\n")[0] || null;
}

export async function headHash(repoPath: string): Promise<string> {
  return (await gitText(repoPath, ["rev-parse", "HEAD"])).trim();
}
