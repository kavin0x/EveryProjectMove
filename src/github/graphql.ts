import type { Progress } from "../progress.ts";
import type { GitHubSnapshot, GraphQLDiscussion, GraphQLIssue, GraphQLPullRequest } from "../types.ts";

export const DEFAULT_CAPS = {
  issues: 200,
  pullRequests: 100,
  discussions: 50,
} as const;

const QUERY = `query Reconstruct($owner: String!, $name: String!, $afterIssues: String, $afterPrs: String, $afterDiscussions: String) {
  repository(owner: $owner, name: $name) {
    name
    description
    isArchived
    isDisabled
    createdAt
    pushedAt
    issues(first: 50, after: $afterIssues, states: [OPEN, CLOSED]) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title body state createdAt closedAt
        labels(first: 10) { nodes { name } }
        comments(first: 10) { nodes { body author { login } } }
      }
    }
    pullRequests(first: 50, after: $afterPrs, states: [OPEN, MERGED, CLOSED]) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title body state createdAt closedAt mergedAt
        labels(first: 10) { nodes { name } }
        comments(first: 10) { nodes { body author { login } } }
      }
    }
    discussions(first: 20, after: $afterDiscussions) {
      pageInfo { hasNextPage endCursor }
      nodes { title body createdAt comments(first: 10) { nodes { body } } }
    }
    releases(first: 20) {
      nodes { name tagName description createdAt }
    }
    mentionableUsers(first: 20) {
      nodes { login name }
    }
  }
}`;

type PageInfo = { hasNextPage: boolean; endCursor: string | null };

type GqlIssueNode = {
  number: number;
  title: string;
  body: string | null;
  state: string;
  createdAt: string;
  closedAt: string | null;
  labels?: { nodes?: { name: string }[] | null } | null;
  comments?: { nodes?: { body: string; author?: { login: string } | null }[] | null } | null;
};

type GqlPrNode = GqlIssueNode & { mergedAt: string | null };

type GqlDiscussionNode = {
  title: string;
  body: string | null;
  createdAt: string;
  comments?: { nodes?: { body: string }[] | null } | null;
};

type RepoPayload = {
  name: string;
  description: string | null;
  isArchived: boolean;
  isDisabled: boolean;
  createdAt: string;
  pushedAt: string | null;
  issues: { pageInfo: PageInfo; nodes: GqlIssueNode[] | null };
  pullRequests: { pageInfo: PageInfo; nodes: GqlPrNode[] | null };
  discussions?: { pageInfo: PageInfo; nodes: GqlDiscussionNode[] | null } | null;
  releases?: { nodes?: { name: string | null; tagName: string; description: string | null; createdAt: string | null }[] | null } | null;
  mentionableUsers?: { nodes?: { login: string; name: string | null }[] | null } | null;
};

type GraphQLResponse = {
  data?: { repository: RepoPayload | null };
  errors?: { message: string }[];
};

export type GraphqlFetch = typeof fetch;

function mapIssue(node: GqlIssueNode): GraphQLIssue {
  return {
    number: node.number,
    title: node.title,
    body: node.body,
    state: node.state,
    createdAt: node.createdAt,
    closedAt: node.closedAt,
    labels: node.labels?.nodes?.map((n) => n.name) ?? [],
    comments:
      node.comments?.nodes?.map((c) => ({
        body: c.body,
        author: c.author?.login ?? null,
      })) ?? [],
  };
}

function mapPr(node: GqlPrNode): GraphQLPullRequest {
  return {
    ...mapIssue(node),
    mergedAt: node.mergedAt,
  };
}

function mapDiscussion(node: GqlDiscussionNode): GraphQLDiscussion {
  return {
    title: node.title,
    body: node.body,
    createdAt: node.createdAt,
    comments: node.comments?.nodes?.map((c) => ({ body: c.body })) ?? [],
  };
}

export function snapshotFromRepository(repo: RepoPayload, truncated = {
  issues: false,
  pullRequests: false,
  discussions: false,
}): GitHubSnapshot {
  return {
    name: repo.name,
    description: repo.description,
    isArchived: repo.isArchived,
    isDisabled: repo.isDisabled,
    createdAt: repo.createdAt,
    pushedAt: repo.pushedAt,
    issues: (repo.issues.nodes ?? []).map(mapIssue),
    pullRequests: (repo.pullRequests.nodes ?? []).map(mapPr),
    discussions: (repo.discussions?.nodes ?? []).map(mapDiscussion),
    releases:
      repo.releases?.nodes?.map((r) => ({
        name: r.name,
        tagName: r.tagName,
        description: r.description,
        createdAt: r.createdAt,
      })) ?? [],
    mentionableUsers: repo.mentionableUsers?.nodes ?? [],
    truncated,
  };
}

export async function fetchGithubSnapshot(
  owner: string,
  name: string,
  token: string,
  options: {
    fetchImpl?: GraphqlFetch;
    caps?: Partial<typeof DEFAULT_CAPS>;
    endpoint?: string;
    progress?: Progress;
  } = {},
): Promise<GitHubSnapshot> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const caps = { ...DEFAULT_CAPS, ...options.caps };
  const endpoint = options.endpoint ?? "https://api.github.com/graphql";

  let afterIssues: string | null = null;
  let afterPrs: string | null = null;
  let afterDiscussions: string | null = null;
  let merged: GitHubSnapshot | null = null;
  const truncated = { issues: false, pullRequests: false, discussions: false };

  for (let page = 0; page < 20; page++) {
    const body = JSON.stringify({
      query: QUERY,
      variables: { owner, name, afterIssues, afterPrs, afterDiscussions },
    });
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "everyprojectmove",
      },
      body,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`GitHub GraphQL HTTP ${res.status}: ${text.slice(0, 400)}`);
    }
    const json = (await res.json()) as GraphQLResponse;
    if (json.errors?.length && !json.data?.repository) {
      throw new Error(`GitHub GraphQL: ${json.errors.map((e) => e.message).join("; ")}`);
    }
    const repo = json.data?.repository;
    if (!repo) throw new Error(`GitHub GraphQL: repository ${owner}/${name} not found`);

    const pageSnap = snapshotFromRepository(repo);
    if (!merged) {
      merged = pageSnap;
    } else {
      merged.issues.push(...pageSnap.issues);
      merged.pullRequests.push(...pageSnap.pullRequests);
      merged.discussions.push(...pageSnap.discussions);
    }

    const moreIssues = repo.issues.pageInfo.hasNextPage && merged.issues.length < caps.issues;
    const morePrs = repo.pullRequests.pageInfo.hasNextPage && merged.pullRequests.length < caps.pullRequests;
    const moreDisc =
      Boolean(repo.discussions?.pageInfo.hasNextPage) && merged.discussions.length < caps.discussions;

    if (repo.issues.pageInfo.hasNextPage && merged.issues.length >= caps.issues) truncated.issues = true;
    if (repo.pullRequests.pageInfo.hasNextPage && merged.pullRequests.length >= caps.pullRequests) {
      truncated.pullRequests = true;
    }
    if (repo.discussions?.pageInfo.hasNextPage && merged.discussions.length >= caps.discussions) {
      truncated.discussions = true;
    }

    afterIssues = moreIssues ? repo.issues.pageInfo.endCursor : null;
    afterPrs = morePrs ? repo.pullRequests.pageInfo.endCursor : null;
    afterDiscussions = moreDisc ? repo.discussions?.pageInfo.endCursor ?? null : null;

    options.progress?.info(
      `GraphQL page ${page + 1}: issues=${merged.issues.length} PRs=${merged.pullRequests.length} discussions=${merged.discussions.length}`,
    );

    if (!moreIssues && !morePrs && !moreDisc) break;
  }

  if (!merged) throw new Error("GitHub GraphQL: empty response");
  merged.issues = merged.issues.slice(0, caps.issues);
  merged.pullRequests = merged.pullRequests.slice(0, caps.pullRequests);
  merged.discussions = merged.discussions.slice(0, caps.discussions);
  merged.truncated = truncated;
  return merged;
}
