export type GitHubRepoRef = {
  owner: string;
  repo: string;
  url: string;
  cloneUrl: string;
};

const GITHUB_RE =
  /^(?:https?:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+)\/([^/#?]+?)(?:\.git)?\/?$/i;

export function parseGitHubUrl(input: string): GitHubRepoRef {
  const trimmed = input.trim();
  const match = trimmed.match(GITHUB_RE);
  if (!match) {
    throw new Error(
      `Not a GitHub repo URL: ${input}\nExpected: https://github.com/<owner>/<repo>`,
    );
  }
  const owner = match[1];
  const repo = match[2].replace(/\.git$/i, "");
  return {
    owner,
    repo,
    url: `https://github.com/${owner}/${repo}`,
    cloneUrl: `https://github.com/${owner}/${repo}.git`,
  };
}
