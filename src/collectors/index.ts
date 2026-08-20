import { gitLines } from "../git.ts";
import type { LocalEvidence } from "../types.ts";
import { collectAbandoned } from "./abandoned.ts";
import { collectActivity } from "./activity.ts";
import { collectBranches } from "./branches.ts";
import { collectCommits } from "./commits.ts";
import { collectDeleted } from "./deleted.ts";
import { collectDependencies } from "./deps.ts";
import { collectIdentities } from "./identities.ts";
import { collectReadmeVersions } from "./readme.ts";
import { collectTags } from "./tags.ts";
import { collectTodos } from "./todos.ts";

export async function collectLocal(
  repoPath: string,
  now = new Date(),
): Promise<LocalEvidence> {
  const commits = await collectCommits(repoPath, now);
  const [branchInfo, readmeVersions, dependencies, todos, abandoned, tags, trackedFiles, deleted] =
    await Promise.all([
      collectBranches(repoPath),
      collectReadmeVersions(repoPath),
      collectDependencies(repoPath, commits.rewriteSubjects),
      collectTodos(repoPath),
      collectAbandoned(repoPath),
      collectTags(repoPath),
      gitLines(repoPath, ["ls-files"]),
      collectDeleted(repoPath),
    ]);

  return {
    commits,
    branches: branchInfo.branches,
    defaultBranch: branchInfo.defaultBranch,
    readmeVersions,
    dependencies,
    todos,
    abandoned,
    identities: collectIdentities(commits.commits),
    tags,
    trackedFiles,
    deleted,
    activity: collectActivity(commits.commits),
  };
}

export {
  collectAbandoned,
  collectActivity,
  collectBranches,
  collectCommits,
  collectDeleted,
  collectDependencies,
  collectIdentities,
  collectReadmeVersions,
  collectTags,
  collectTodos,
};
