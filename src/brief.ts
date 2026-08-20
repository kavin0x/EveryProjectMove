import type { EvidencePack, GitHubSnapshot } from "./types.ts";

const SNIPPET = 100;
const README_LATEST = 360;
const README_FIRST = 180;
const ISSUE_CAP = 20;
const PR_CAP = 12;
const DISCUSSION_CAP = 8;
const TODO_CAP = 20;
const COMMIT_CAP = 8;

export type BriefItem = {
  id: string;
  title: string;
  state?: string;
  labels?: string[];
  createdAt?: string | null;
  closedAt?: string | null;
  mergedAt?: string | null;
  commentCount: number;
  snippet: string;
};

export type GithubBrief = {
  name: string;
  description: string | null;
  isArchived: boolean;
  isDisabled: boolean;
  createdAt: string;
  pushedAt: string | null;
  truncated: GitHubSnapshot["truncated"];
  counts: {
    issues: number;
    pullRequests: number;
    discussions: number;
    releases: number;
  };
  issues: BriefItem[];
  pullRequests: BriefItem[];
  discussions: BriefItem[];
  releases: { tagName: string; name: string | null; createdAt: string | null; snippet: string }[];
  mentionableUsers: { login: string; name: string | null }[];
};

export type EvidenceBrief = {
  source: EvidencePack["source"];
  computed: {
    completenessPercent: number;
    formula: string;
    counts: EvidencePack["score"]["counts"];
    architectureFrom: string;
    architectureTo: string;
    transitionNote?: string;
    stopHypotheses: EvidencePack["score"]["stopHypotheses"];
    missingFeatureCandidates: EvidencePack["score"]["missingFeatureCandidates"];
  };
  local: {
    lastCommitAt: string | null;
    stallDays: number | null;
    cadenceDays: number | null;
    defaultBranch: string;
    recentCommits: { hash: string; authoredAt: string; subject: string }[];
    rewriteSubjects: string[];
    lifeLanguage: string[];
    unmergedBranches: { name: string; aheadCount: number; lastSubject: string | null }[];
    readme: { firstTitle: string | null; firstExcerpt: string; latestTitle: string | null; latestExcerpt: string };
    deps: { added: string[]; removed: string[] };
    todos: { id: string; path: string; line: number; kind: string; text: string }[];
    abandoned: { id: string; path: string; reason: string }[];
    identities: { name: string; logins: string[]; commitCount: number }[];
    tags: string[];
    trackedFileCount: number;
  };
  github: GithubBrief | null;
  githubWarning: string | null;
  urls: string[];
  evolution: {
    timeline: {
      id: string;
      at: string;
      year: number;
      kind: string;
      label: string;
      summary: string;
      evidenceIds: string[];
      source: string;
    }[];
    roadmap: {
      name: string;
      status: string;
      sources: string[];
      evidenceIds: string[];
      firstSeenAt?: string;
      lastSignalAt?: string;
    }[];
  };
};

export function clip(text: string | null | undefined, max: number): string {
  const compact = (text ?? "").replace(/\s+/g, " ").trim();
  if (compact.length <= max) return compact;
  return `${compact.slice(0, max)}…`;
}

function collectUrls(pack: EvidencePack): string[] {
  const blobs = [
    pack.local.readmeVersions.at(-1)?.excerpt ?? "",
    pack.github?.description ?? "",
    ...(pack.github?.releases ?? []).map((r) => `${r.name ?? ""} ${r.description ?? ""}`),
  ];
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const text of blobs) {
    for (const match of text.matchAll(/https?:\/\/[^\s)\]>'"]+/g)) {
      const url = match[0].replace(/[.,;]+$/, "");
      if (seen.has(url)) continue;
      seen.add(url);
      urls.push(url);
    }
  }
  return urls;
}

function condenseGithub(github: GitHubSnapshot): GithubBrief {
  return {
    name: github.name,
    description: github.description,
    isArchived: github.isArchived,
    isDisabled: github.isDisabled,
    createdAt: github.createdAt,
    pushedAt: github.pushedAt,
    truncated: github.truncated,
    counts: {
      issues: github.issues.length,
      pullRequests: github.pullRequests.length,
      discussions: github.discussions.length,
      releases: github.releases.length,
    },
    issues: github.issues.slice(0, ISSUE_CAP).map((i) => ({
      id: `issue:${i.number}`,
      title: i.title,
      state: i.state,
      labels: i.labels,
      createdAt: i.createdAt,
      closedAt: i.closedAt,
      commentCount: i.comments.length,
      snippet: clip(i.body, SNIPPET),
    })),
    pullRequests: github.pullRequests.slice(0, PR_CAP).map((p) => ({
      id: `pr:${p.number}`,
      title: p.title,
      state: p.state,
      labels: p.labels,
      createdAt: p.createdAt,
      closedAt: p.closedAt,
      mergedAt: p.mergedAt,
      commentCount: p.comments.length,
      snippet: clip(p.body, SNIPPET),
    })),
    discussions: github.discussions.slice(0, DISCUSSION_CAP).map((d, idx) => ({
      id: `discussion:${idx + 1}`,
      title: d.title,
      createdAt: d.createdAt,
      commentCount: d.comments.length,
      snippet: clip(d.body, SNIPPET),
    })),
    releases: github.releases.map((r) => ({
      tagName: r.tagName,
      name: r.name,
      createdAt: r.createdAt,
      snippet: clip(r.description, SNIPPET),
    })),
    mentionableUsers: github.mentionableUsers,
  };
}

/** Strip GraphQL/git extras. Feed this to xAI; tools pull full bodies on demand. */
export function condenseEvidence(pack: EvidencePack): EvidenceBrief {
  const first = pack.local.readmeVersions[0];
  const latest = pack.local.readmeVersions.at(-1);
  return {
    source: pack.source,
    computed: {
      completenessPercent: pack.score.percent,
      formula: pack.score.formula,
      counts: pack.score.counts,
      architectureFrom: pack.score.architectureFrom,
      architectureTo: pack.score.architectureTo,
      transitionNote: pack.score.transitionNote,
      stopHypotheses: pack.score.stopHypotheses,
      missingFeatureCandidates: pack.score.missingFeatureCandidates,
    },
    local: {
      lastCommitAt: pack.local.commits.lastCommitAt,
      stallDays: pack.local.commits.stallDays,
      cadenceDays: pack.local.commits.cadenceDays,
      defaultBranch: pack.local.defaultBranch,
      recentCommits: pack.local.commits.commits.slice(0, COMMIT_CAP).map((c) => ({
        hash: c.hash,
        authoredAt: c.authoredAt,
        subject: c.subject,
      })),
      rewriteSubjects: pack.local.commits.rewriteSubjects.map((c) => c.subject),
      lifeLanguage: pack.local.commits.lifeLanguage.map((c) => c.subject),
      unmergedBranches: pack.local.branches
        .filter((b) => !b.isMerged && !b.isDefault)
        .map((b) => ({ name: b.shortName, aheadCount: b.aheadCount, lastSubject: b.lastSubject })),
      readme: {
        firstTitle: first?.title ?? null,
        firstExcerpt: clip(first?.excerpt, README_FIRST),
        latestTitle: latest?.title ?? null,
        latestExcerpt: clip(latest?.excerpt, README_LATEST),
      },
      deps: {
        added: pack.local.dependencies.added,
        removed: pack.local.dependencies.removed,
      },
      todos: pack.local.todos.slice(0, TODO_CAP).map((t) => ({
        id: t.id,
        path: t.path,
        line: t.line,
        kind: t.kind,
        text: clip(t.text, SNIPPET),
      })),
      abandoned: pack.local.abandoned.slice(0, TODO_CAP).map((a) => ({
        id: a.id,
        path: a.path,
        reason: a.reason,
      })),
      identities: pack.local.identities.map((i) => ({
        name: i.name,
        logins: i.logins,
        commitCount: i.commitCount,
      })),
      tags: pack.local.tags.map((t) => t.name),
      trackedFileCount: pack.local.trackedFiles.length,
    },
    github: pack.github ? condenseGithub(pack.github) : null,
    githubWarning: pack.githubWarning,
    urls: collectUrls(pack),
    evolution: {
      timeline: pack.evolution.timeline.slice(0, 12).map((e) => ({
        id: e.id,
        at: e.at,
        year: e.year,
        kind: e.kind,
        label: e.label,
        summary: e.summary,
        evidenceIds: e.evidenceIds,
        source: e.source,
      })),
      roadmap: pack.evolution.roadmap.slice(0, 10).map((r) => ({
        name: r.name,
        status: r.status,
        sources: r.sources,
        evidenceIds: r.evidenceIds,
        firstSeenAt: r.firstSeenAt,
        lastSignalAt: r.lastSignalAt,
      })),
    },
  };
}

const TOOL_BODY = 400;
const TOOL_COMMENT = 240;

function clipGithubItem(item: object): object {
  const out: Record<string, unknown> = { ...item };
  if (typeof out.body === "string") out.body = clip(out.body, TOOL_BODY);
  if (typeof out.description === "string") out.description = clip(out.description, TOOL_BODY);
  if (Array.isArray(out.comments)) {
    out.comments = out.comments.slice(0, 8).map((c) => {
      if (!c || typeof c !== "object") return c;
      const comment = c as { body?: string };
      return { ...comment, body: clip(comment.body, TOOL_COMMENT) };
    });
  }
  return out;
}

export function getGithubItem(
  pack: EvidencePack,
  kind: string,
  number?: number,
  title?: string,
): string {
  if (!pack.github) return JSON.stringify({ error: "no GitHub snapshot" });
  const k = kind.toLowerCase();
  if (k === "issue" || k === "issues") {
    const item = pack.github.issues.find((i) => i.number === number);
    return item ? JSON.stringify(clipGithubItem(item)) : JSON.stringify({ error: `issue ${number} not in snapshot` });
  }
  if (k === "pr" || k === "pull" || k === "pullrequest" || k === "pulls") {
    const item = pack.github.pullRequests.find((i) => i.number === number);
    return item ? JSON.stringify(clipGithubItem(item)) : JSON.stringify({ error: `pr ${number} not in snapshot` });
  }
  if (k === "discussion" || k === "discussions") {
    const item = pack.github.discussions.find((d, idx) =>
      (title && d.title.toLowerCase() === title.toLowerCase()) || number === idx + 1,
    );
    return item ? JSON.stringify(clipGithubItem(item)) : JSON.stringify({ error: "discussion not in snapshot" });
  }
  if (k === "release" || k === "releases") {
    const item = pack.github.releases.find((r, idx) =>
      (title && (r.tagName === title || r.name === title)) || number === idx + 1,
    );
    return item ? JSON.stringify(clipGithubItem(item)) : JSON.stringify({ error: "release not in snapshot" });
  }
  return JSON.stringify({ error: `unknown kind ${kind}` });
}
