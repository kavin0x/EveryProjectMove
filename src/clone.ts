import { dirname, basename, resolve } from "node:path";
import { git } from "./git.ts";

export async function cloneRepo(
  cloneUrl: string,
  dest: string,
): Promise<void> {
  const abs = resolve(dest);
  await Bun.$`mkdir -p ${dirname(abs)}`.quiet();
  const { code, stderr } = await git(dirname(abs), ["clone", "--", cloneUrl, basename(abs)], {
    allowFail: true,
  });
  if (code !== 0) {
    throw new Error(`git clone failed: ${stderr.trim() || cloneUrl}`);
  }
}

export function workdirClonePath(workdir: string, owner: string, repo: string): string {
  return `${workdir.replace(/\/+$/, "")}/${owner}-${repo}`;
}
